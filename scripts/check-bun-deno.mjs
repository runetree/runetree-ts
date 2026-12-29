// SPDX-FileCopyrightText: 2026 Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Synthetic smoke tests only: no builds, dependency installs, external fixtures, or publication.
// Checks any identified archive; check-bun-deno-096.mjs stays pinned to the published 0.9.6 bytes.
// node scripts/check-bun-deno.mjs --artifact ARCHIVE --version VERSION --sha256 DIGEST --bun BUN_EXE --deno DENO_EXE --out NEW_DIRECTORY
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {copyFile, mkdir, mkdtemp, readFile, readdir, writeFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";

const execute = promisify(execFile), root = fileURLToPath(new URL("../", import.meta.url));
const args = process.argv.slice(2), options = {}, pathOptions = ["--artifact", "--bun", "--deno", "--out"],
  names = [...pathOptions, "--version", "--sha256"];
for (let i = 0; i < args.length; i += 2) {
  assert.ok(names.includes(args[i]) && args[i + 1], "Expected named options");
  assert.ok(!Object.hasOwn(options, args[i]), "Duplicate option");
  options[args[i]] = pathOptions.includes(args[i]) ? path.resolve(args[i + 1]) : args[i + 1];
}
for (const key of names) assert.ok(options[key], `Missing ${key}`);
assert.match(options["--sha256"], /^[a-f0-9]{64}$/, "Expected a lowercase SHA-256 digest");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const bytes = await readFile(options["--artifact"]);
const artifact = {
  name: "runetree", version: options["--version"],
  sha256: hash(bytes),
  integrity: "sha512-" + createHash("sha512").update(bytes).digest("base64"),
  source: path.relative(root, options["--artifact"]).replaceAll("\\", "/")
};
assert.equal(artifact.sha256, options["--sha256"], "Archive digest mismatch");
await mkdir(options["--out"]); // Refuse to replace any previous evidence directory.
await mkdir(path.join(root, "tmp"), {recursive: true});
const stage = await mkdtemp(path.join(root, "tmp", "bun-deno-"));
await execute("tar", ["-xf", options["--artifact"], "-C", stage], {timeout: 30_000, windowsHide: true});
const packageRoot = path.join(stage, "package");
const manifest = JSON.parse(await readFile(path.join(packageRoot, "package.json"), "utf8"));
assert.equal(manifest.name, artifact.name);
assert.equal(manifest.version, artifact.version);
const harnessPaths = ["scripts/check-bun-deno.mjs", "test/runtime-smoke/suite.mjs",
  "test/runtime-smoke/run-bun.mjs", "test/runtime-smoke/run-deno.mjs"];
const harness = await Promise.all(harnessPaths.map(async file => ({file, sha256: hash(await readFile(path.join(root, file)))})));
await mkdir(path.join(packageRoot, "test", "runtime-smoke"), {recursive: true});
for (const file of harnessPaths.slice(1)) await copyFile(path.join(root, file), path.join(packageRoot, file));
async function distHashes(dir, prefix = "dist") {
  const entries = await readdir(dir, {withFileTypes: true}), files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const file = path.join(dir, entry.name), relative = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) files.push(...await distHashes(file, relative));
    else files.push({file: relative, sha256: hash(await readFile(file))});
  }
  return files;
}
const distribution = await distHashes(path.join(packageRoot, "dist"));
const writeJson = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + "\n", {flag: "wx"});
const reports = await Promise.all(["bun", "deno"].map(async runtime => {
  const executable = options[`--${runtime}`];
  const command = runtime === "bun" ? ["run", "test/runtime-smoke/run-bun.mjs"]
    : ["run", "--no-config", "--no-lock", "--allow-read", "test/runtime-smoke/run-deno.mjs"];
  const startedAt = new Date().toISOString(), start = performance.now();
  let versionOutput = "", stdout = "", stderr = "", results = [], exitCode = null, failure;
  try {
    versionOutput = (await execute(executable, ["--version"], {timeout: 10_000, windowsHide: true})).stdout.trim();
    const outcome = await execute(executable, command, {cwd: packageRoot, timeout: 30_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024});
    stdout = outcome.stdout; stderr = outcome.stderr; exitCode = 0;
  } catch (error) {
    stdout = error.stdout ?? ""; stderr = error.stderr ?? ""; exitCode = error.code ?? null;
    failure = {message: error.message, killed: error.killed ?? false, signal: error.signal ?? null};
  }
  try { results = JSON.parse(stdout); } catch { /* Raw output and execution failure remain in the report. */ }
  const passed = results.filter(result => result.ok && result.version === artifact.version).length;
  const ok = exitCode === 0 && results.length === 2 && passed === 2;
  const report = {
    kind: "exact-archive-runtime-smoke", startedAt, completedAt: new Date().toISOString(),
    status: ok ? "passed" : "failed", runtime, runtimeVersionOutput: versionOutput,
    platform: `${process.platform}-${process.arch}`, hostNode: process.version,
    artifact, harness, distribution, command: [path.basename(executable), ...command],
    durationMs: Math.round(performance.now() - start), exitCode, failure,
    summary: {expectedTargets: 2, passedTargets: passed, failedTargets: results.filter(result => !result.ok).length,
      unexecutedTargets: Math.max(0, 2 - results.length), passedChecks: results.reduce((n, result) => n + result.passed, 0),
      failedChecks: results.reduce((n, result) => n + result.failed, 0)},
    results, stdout, stderr,
    scope: "Synthetic core public-API smoke checks of archive module and bundled ESM entries. No external fixtures, utilities, or other runtime/platform versions assessed."
  };
  await writeJson(path.join(options["--out"], `${runtime}.json`), report);
  return report;
}));
assert.deepEqual(await distHashes(path.join(packageRoot, "dist")), distribution, "Archive distribution changed during tests");
await writeJson(path.join(options["--out"], "summary.json"), {
  generatedAt: new Date().toISOString(), artifact,
  status: reports.every(report => report.status === "passed") ? "passed" : "failed",
  reports: await Promise.all(reports.map(async report => ({runtime: report.runtime, file: `${report.runtime}.json`,
    sha256: hash(await readFile(path.join(options["--out"], `${report.runtime}.json`))), status: report.status, summary: report.summary})))
});
console.log(JSON.stringify(reports.map(({runtime, runtimeVersionOutput, status, summary}) => ({runtime, runtimeVersionOutput, status, summary})), null, 2));
if (reports.some(report => report.status !== "passed")) process.exitCode = 1;
