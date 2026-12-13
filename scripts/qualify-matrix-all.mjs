// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Operator convenience for the exhaustive matrix run: plans a workspace if needed, runs every pending batch
// once through the single-batch controller (qualify-matrix.mjs), and aggregates. It never retries: a batch that
// failed, timed out or was interrupted is recorded for review and skipped. Re-running continues where it stopped.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {appendFileSync, existsSync, readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {performance} from "node:perf_hooks";

const root = fileURLToPath(new URL("../", import.meta.url));
const INIT_KEYS = ["rtj-root", "artifact", "sha256", "fixtures-manifest", "fixtures-sha256", "batch-size"];
const HELP = `Run the exhaustive fixture matrix against one release archive, one batch at a time, with no retries.

Start (from runetree-ts):
  npm run qualify:matrix:all -- --artifact ..\\_release\\runetree-0.9.6\\package.tgz
Continue after a stop (Ctrl+C, reboot, closed terminal), same folder:
  npm run qualify:matrix:all

Defaults (any can be given explicitly):
  --workspace        ../_release/matrix-<package.json version>, next to the runetree-ts folder
  --sha256           from identity.json beside the archive (the CI download); otherwise the archive's own SHA-256
  --rtj-root         ../public-schemas
  --fixtures-sha256  SHA-256 of the fixtures manifest (<rtj-root>/conformance/fixtures/rtj/v1/manifest.json)
  --out              <workspace>/report-<UTC time>.json (always a new file)
  --batch-size       the controller maximum (50)

Passed batches are skipped on a re-run. Failed, timed-out or interrupted batches are listed in <workspace>/failed.txt
and are never retried here; inspect them, then use "node scripts/qualify-matrix.mjs run --retry" deliberately.
The run is qualified only when every batch passed; the final report says so.`;

export function parseArgs(argv) {
  if (argv.includes("--help") || argv.includes("-h")) return {help: true};
  const options = {};
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index], value = argv[index + 1], key = flag?.slice(2);
    assert.ok(flag?.startsWith("--") && ["workspace", "out", ...INIT_KEYS].includes(key), `Unknown option: ${flag}`);
    assert.ok(!Object.hasOwn(options, key), `Duplicate option: ${flag}`);
    assert.ok(value && !value.startsWith("--"), `${flag} requires a value`);
    options[key] = value;
  }
  return options;
}

const sha256File = file => createHash("sha256").update(readFileSync(file)).digest("hex");

/**
 * Fill in defaults. Explicit paths resolve against the current folder; defaults resolve against the repository.
 * Returns {workspace, planned, out, init?, notes}; init holds the planning options when the workspace is new.
 */
export function resolveOptions(options, {repoRoot = root, version, defaultRtjRoot, defaultFixturesManifest,
  exists = existsSync, hashFile = sha256File, readJson = file => JSON.parse(readFileSync(file, "utf8")),
  now = new Date()} = {}) {
  const notes = [];
  const workspace = options.workspace ? path.resolve(options.workspace)
    : path.resolve(repoRoot, "..", "_release", `matrix-${version}`);
  const planned = exists(path.join(workspace, "plan.json"));
  const out = options.out ? path.resolve(options.out)
    : path.join(workspace, `report-${now.toISOString().replace(/[:.]/g, "-")}.json`);
  const given = INIT_KEYS.filter(key => Object.hasOwn(options, key));
  if (planned) {
    assert.equal(given.length, 0, `Workspace ${workspace} is already planned; to continue it, run again without --artifact and the other start options`);
    return {workspace, planned, out, notes};
  }
  assert.ok(options.artifact, `No planned workspace at ${workspace}. To start, give the archive: --artifact ..\\_release\\runetree-${version}\\package.tgz`);
  const artifact = path.resolve(options.artifact);
  assert.ok(exists(artifact), `Archive not found: ${artifact}`);
  let sha256 = options.sha256;
  if (!sha256) {
    const identityFile = path.join(path.dirname(artifact), "identity.json");
    if (exists(identityFile)) {
      const identity = readJson(identityFile);
      assert.equal(identity.version, version, `identity.json is for ${identity.name}@${identity.version}, but this checkout is ${version}`);
      sha256 = identity.sha256;
      notes.push(`--sha256 from ${identityFile}`);
    } else {
      sha256 = hashFile(artifact);
      notes.push("--sha256 computed from the archive (no identity.json beside it)");
    }
  }
  const rtjRoot = options["rtj-root"] ? path.resolve(options["rtj-root"]) : defaultRtjRoot();
  const manifest = options["fixtures-manifest"] ? path.resolve(options["fixtures-manifest"]) : defaultFixturesManifest(rtjRoot);
  let fixturesSha256 = options["fixtures-sha256"];
  if (!fixturesSha256) {
    assert.ok(exists(manifest), `Fixtures manifest not found: ${manifest} (give --rtj-root if public-schemas is elsewhere)`);
    fixturesSha256 = hashFile(manifest);
    notes.push(`--fixtures-sha256 computed from ${manifest}`);
  }
  const init = {artifact, sha256, "fixtures-sha256": fixturesSha256, "rtj-root": rtjRoot, "fixtures-manifest": manifest};
  if (options["batch-size"]) init["batch-size"] = options["batch-size"];
  return {workspace, planned, out, init, notes};
}

/** Planned batch IDs in plan order. */
export function batchIds(workspace) {
  return JSON.parse(readFileSync(path.join(workspace, "plan.json"), "utf8")).batches.map(batch => batch.id);
}

/**
 * Run each batch once, in order. runBatch skips verified passed batches itself and refuses (throws) to rerun a batch
 * whose saved attempt did not pass unless retry is requested, which this driver never does.
 */
export async function runAll({workspace, ids, runBatch, signal, log = console.log, record = () => {}}) {
  const tally = {passed: 0, skipped: 0, failed: 0, needsReview: 0, notRun: 0}, failed = [];
  for (const [index, id] of ids.entries()) {
    if (signal?.aborted) {
      tally.notRun = ids.length - index;
      break;
    }
    const started = performance.now(), label = `[${index + 1}/${ids.length}] ${id}`;
    try {
      const result = await runBatch(workspace, id, {retry: false, signal});
      if (result.state === "passed") {
        if (result.skipped) tally.skipped++;
        else tally.passed++;
        log(`${label} ${result.skipped ? "already passed" : "passed"} (${Math.round(performance.now() - started)} ms)`);
      } else {
        tally.failed++; failed.push(id); record(id, result.state);
        log(`${label} ${result.state.toUpperCase()} - kept for review; not retried`);
      }
    } catch (error) {
      // A previous non-passing attempt, invalid evidence or a held lock: never retried automatically.
      tally.needsReview++; failed.push(id); record(id, "needs-review");
      log(`${label} NEEDS REVIEW - ${String(error?.message ?? error).split("\n")[0]}`);
    }
  }
  return {tally, failed};
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help) {
    console.log(HELP);
    return;
  }
  const controller = await import(pathToFileURL(path.join(root, "scripts/qualify-matrix.mjs")).href);
  const {version} = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  const {workspace, planned, out, init, notes} = resolveOptions(options, {version,
    defaultRtjRoot: controller.defaultRtjRoot, defaultFixturesManifest: controller.defaultFixturesManifest});
  console.log(JSON.stringify({workspace, mode: planned ? "continue" : "start", out, ...(init ?? {}), notes}, null, 2));
  if (!planned) {
    // Same planning step as "qualify-matrix.mjs init"; it refuses an existing non-empty workspace.
    const keys = Object.keys(init);
    controller.parseCli(["init", "--workspace", workspace, ...keys.flatMap(key => [`--${key}`, init[key]])]);
    console.log(JSON.stringify(await controller.initialize({workspace, ...init}), null, 2));
  }
  const ids = batchIds(workspace), abort = new AbortController(), stop = () => abort.abort();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  const failedFile = path.join(workspace, "failed.txt"), started = performance.now();
  let outcome;
  try {
    outcome = await runAll({workspace, ids, runBatch: controller.runBatch, signal: abort.signal,
      record: (id, state) => appendFileSync(failedFile, `${new Date().toISOString()} ${id} ${state}\n`)});
  } finally {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
  }
  const minutes = Math.round((performance.now() - started) / 60000);
  console.log(JSON.stringify({batches: ids.length, ...outcome.tally, minutes,
    failedList: outcome.failed.length ? failedFile : null}, null, 2));
  if (abort.signal.aborted) {
    console.log("Stopped by request. Run the same command again to continue.");
    process.exitCode = 1;
    return;
  }
  // The controller's aggregate re-verifies every receipt; qualified only when all batches passed.
  await controller.main(["aggregate", "--workspace", workspace, "--out", out]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
