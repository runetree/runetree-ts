// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {spawnSync} from "node:child_process";
import {existsSync} from "node:fs";
import {homedir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {runNodeTargets} from "./run-node.mjs";
import {runBrowserTargets} from "./run-browsers.mjs";
import {writeSmokeReport} from "./report.mjs";

const rootDir = fileURLToPath(new URL("../../", import.meta.url));
const smokeDir = fileURLToPath(new URL("./", import.meta.url));

function resolveCliBinary(cmd, fallbackPaths = []) {
  const probe = spawnSync(cmd, ["--version"], {encoding: "utf8", timeout: 10000});
  if (!probe.error && probe.status === 0) {
    return {binary: cmd, version: (probe.stdout || "").trim().split("\n")[0]};
  }
  for (const candidate of fallbackPaths) {
    if (existsSync(candidate)) {
      const alt = spawnSync(candidate, ["--version"], {encoding: "utf8", timeout: 10000});
      if (!alt.error && alt.status === 0) {
        return {binary: candidate, version: (alt.stdout || "").trim().split("\n")[0]};
      }
      return {binary: candidate, error: alt.error ? alt.error.message : (alt.stderr || "").trim()};
    }
  }
  return {binary: null, error: probe.error ? probe.error.message : (probe.stderr || "").trim()};
}

function runExternalCli(cmd, args, label, installHint, fallbackPaths = []) {
  const resolved = resolveCliBinary(cmd, fallbackPaths);
  if (!resolved.binary) {
    return [{
      target: label,
      status: "skipped",
      reason: `${cmd} CLI not installed locally (${installHint})`,
    }];
  }
  if (resolved.error) {
    return [{
      target: label,
      status: "skipped",
      reason: `${cmd} probe failed at ${resolved.binary}: ${resolved.error}`,
    }];
  }

  const run = spawnSync(resolved.binary, args, {cwd: rootDir, encoding: "utf8", timeout: 30000});
  if (run.error || run.status !== 0) {
    return [{
      target: label,
      ok: false,
      passed: 0,
      failed: 1,
      total: 1,
      checks: [{name: "cli-run", ok: false, error: (run.stderr || run.stdout || String(run.error)).trim()}],
    }];
  }
  return JSON.parse(run.stdout.trim());
}

const allResults = [];

// 1. Node ESM, require(esm), Bundled ESM, and Web-only VM isolate
allResults.push(...await runNodeTargets());

// 2. Real browsers via Playwright (Chrome/Chromium, Edge, Firefox, WebKit)
allResults.push(...await runBrowserTargets());

// 3. Auto-detected external runtimes (Bun, Deno, Cloudflare Wrangler)
const home = homedir();
const ext = process.platform === "win32" ? ".exe" : "";

allResults.push(...runExternalCli(
  "bun",
  ["run", join(smokeDir, "run-bun.mjs")],
  "bun",
  "run in CI or install Bun: bun run test/runtime-smoke/run-bun.mjs",
  [join(home, ".bun", "bin", `bun${ext}`)],
));

allResults.push(...runExternalCli(
  "deno",
  ["run", "--allow-read", join(smokeDir, "run-deno.mjs")],
  "deno",
  "run in CI or install Deno: deno run --allow-read test/runtime-smoke/run-deno.mjs",
  [join(home, ".deno", "bin", `deno${ext}`)],
));

// Check wrangler availability for worker-entry.mjs
const wranglerProbe = spawnSync("wrangler", ["--version"], {encoding: "utf8", timeout: 10000});
if (wranglerProbe.error || wranglerProbe.status !== 0) {
  allResults.push({
    target: "cloudflare-workers (workerd)",
    status: "skipped",
    reason: "wrangler CLI not installed locally (test with: npx wrangler dev test/runtime-smoke/worker-entry.mjs --local)",
  });
} else {
  allResults.push({
    target: "cloudflare-workers (workerd)",
    status: "skipped",
    reason: `wrangler detected (${wranglerProbe.stdout.trim()}); run interactively or in CI against test/runtime-smoke/worker-entry.mjs`,
  });
}

const {report, reportPath} = writeSmokeReport(allResults);

console.log("\n| Target | Status | Checks | Notes |");
console.log("| --- | --- | --- | --- |");
for (const r of allResults) {
  if (r.status === "skipped") {
    console.log(`| ${r.target} | SKIPPED | — | ${r.reason} |`);
  } else {
    const failedNames = (r.checks || []).filter((c) => !c.ok).map((c) => `${c.name}: ${c.error}`).join("; ");
    console.log(`| ${r.target} | ${r.ok ? "PASS" : "FAIL"} | ${r.passed}/${r.total} | ${failedNames || "OK"} |`);
  }
}
console.log(`\nReport written to: ${reportPath}`);

if (report.summary.failedTargets > 0) {
  process.exit(1);
}
