// Independent supervisor: a crashed controller cannot leave an unbounded test process behind.
import {readFileSync, writeFileSync} from "node:fs";
import {spawn, spawnSync} from "node:child_process";
import assert from "node:assert/strict";
import {LIMIT_MS} from "./qualify-matrix-core.mjs";

const job = JSON.parse(readFileSync(process.env.RTJ_BATCH_JOB, "utf8"));
assert.ok(Number.isInteger(job.controllerPid) && job.controllerPid > 0);
const remaining = Math.min(LIMIT_MS, Number((BigInt(job.deadlineNs) - process.hrtime.bigint()) / 1000000n));
if (process.platform !== "win32") {
  const group = spawnSync("ps", ["-o", "pgid=", "-p", String(process.pid)], {encoding: "utf8", timeout: 2000});
  assert.equal(Number(group.stdout?.trim()), process.pid, "Supervisor must own its process group");
}
let stopped = false, child, timer, ownerTimer;
const report = (code, reason, extra = {}) => writeFileSync(job.watchdogPath, JSON.stringify({
  planId: job.planId, batchId: job.batchId, controllerPid: job.controllerPid, code, reason,
  timedOut: reason === "deadline", cancelled: ["controller_gone", "signal"].includes(reason), ...extra}, null, 2) + "\n");
function stop(reason) {
  if (stopped) return; stopped = true; clearTimeout(timer); clearInterval(ownerTimer);
  report(null, reason);
  if (process.platform === "win32") {
    if (!child?.pid || child.exitCode !== null) {process.exitCode = 124; return;}
    const killer = spawn("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {windowsHide: true, stdio: "ignore"});
    killer.on("error", error => {report(null, reason, {termination: "taskkill_error", error: error.message}); child.kill("SIGKILL");});
    killer.on("close", code => {
      report(null, reason, {termination: "taskkill_finished", killExitCode: code});
      if (code) child.kill("SIGKILL");
      process.exit(124);
    });
  } else {
    // The controller launches this supervisor detached; all test descendants inherit this owned group.
    process.kill(-process.pid, "SIGKILL");
  }
}
process.once("SIGINT", () => stop("signal")); process.once("SIGTERM", () => stop("signal"));
if (remaining <= 0) {report(null, "deadline"); process.exitCode = 124;}
else {
  child = spawn(process.execPath, job.workerArgs, {cwd: job.stage, env: process.env, windowsHide: true, stdio: "inherit"});
  writeFileSync(job.supervisorPath, JSON.stringify({pid: process.pid, childPid: child.pid ?? null, controllerPid: job.controllerPid}));
  timer = setTimeout(() => stop("deadline"), remaining);
  ownerTimer = setInterval(() => {
    try {process.kill(job.controllerPid, 0);} catch (error) {if (error.code !== "EPERM") stop("controller_gone");}
  }, 250);
  child.on("error", error => {
    if (!stopped) {stopped = true; clearTimeout(timer); clearInterval(ownerTimer); report(null, "spawn_error", {error: error.message}); process.exitCode = 1;}
  });
  child.on("close", code => {
    if (!stopped) {stopped = true; clearTimeout(timer); clearInterval(ownerTimer); report(code, "finished"); process.exitCode = code ?? 1;}
  });
}
