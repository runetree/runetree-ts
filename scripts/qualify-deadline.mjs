import {spawn} from "node:child_process";

// Independent supervisor: synchronous preparation and test hangs share one budget.
export function runWithDeadline(executable, args, {cwd, env = process.env, timeoutMs = 90000} = {}) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 90000) throw Error("Deadline must be 1–90000 ms");
  const started = performance.now();
  return new Promise(resolve => {
    const child = spawn(executable, args, {cwd, env, windowsHide: true, detached: process.platform !== "win32", stdio: ["ignore", "pipe", "pipe"]});
    let stdout = "", stderr = "", timedOut = false, error = null;
    child.stdout.on("data", data => {stdout = (stdout + data).slice(-1048576);});
    child.stderr.on("data", data => {stderr = (stderr + data).slice(-1048576);});
    const timer = setTimeout(() => {
      timedOut = true;
      if (process.platform === "win32") {
        const killer = spawn("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {windowsHide: true, stdio: "ignore"});
        killer.on("error", failure => {error = failure.message; child.kill("SIGKILL");});
        killer.on("close", code => {if (code) {error = `Process-tree termination failed (${code})`; child.kill("SIGKILL");}});
      } else {
        try {process.kill(-child.pid, "SIGKILL");} catch (failure) {if (failure.code !== "ESRCH") error = failure.message;}
      }
    }, timeoutMs);
    child.on("error", failure => {error = failure.message;});
    child.on("close", code => {
      clearTimeout(timer);
      resolve({code, timedOut, error, stdout, stderr, durationMs: Math.round(performance.now() - started)});
    });
  });
}
