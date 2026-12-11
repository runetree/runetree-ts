// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Operator convenience for the exhaustive matrix run: plans a workspace if needed, runs every pending batch
// once through the single-batch controller (qualify-matrix.mjs), and aggregates. It never retries: a batch that
// failed, timed out or was interrupted is recorded for review and skipped. Re-running continues where it stopped.
import assert from "node:assert/strict";
import {appendFileSync, existsSync, readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {performance} from "node:perf_hooks";

const root = fileURLToPath(new URL("../", import.meta.url));
const INIT_KEYS = ["rtj-root", "artifact", "sha256", "fixtures-manifest", "fixtures-sha256", "batch-size"];
const HELP = `Run the whole matrix through the single-batch controller (no retries).
  First run:  node scripts/qualify-matrix-all.mjs --workspace NEW --artifact FILE --sha256 SHA --fixtures-sha256 SHA
                [--rtj-root DIR] [--fixtures-manifest FILE] [--batch-size 1..50] [--out NEW_REPORT]
  Continue:   node scripts/qualify-matrix-all.mjs --workspace DIR [--out NEW_REPORT]
Passed batches are skipped; failed, timed-out or interrupted batches are listed in WORKSPACE/failed.txt and are not
retried (inspect them, then use "qualify-matrix.mjs run --retry" deliberately). Ctrl+C stops after the current batch
is cancelled. --out writes the aggregate report (a new file); the aggregate always prints.`;

export function parseArgs(argv) {
  if (!argv.length || argv.includes("--help")) return {help: true};
  const options = {};
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index], value = argv[index + 1], key = flag?.slice(2);
    assert.ok(flag?.startsWith("--") && ["workspace", "out", ...INIT_KEYS].includes(key), `Unknown option: ${flag}`);
    assert.ok(!Object.hasOwn(options, key), `Duplicate option: ${flag}`);
    assert.ok(value && !value.startsWith("--"), `${flag} requires a value`);
    options[key] = value;
  }
  assert.ok(options.workspace, "Supply --workspace");
  return options;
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
  const workspace = path.resolve(options.workspace), planned = existsSync(path.join(workspace, "plan.json"));
  const initOptions = INIT_KEYS.filter(key => Object.hasOwn(options, key));
  if (planned) {
    assert.equal(initOptions.length, 0, "Workspace is already planned; omit the init options to continue it");
  } else {
    // Same planning step as "qualify-matrix.mjs init"; it refuses an existing non-empty workspace.
    controller.parseCli(["init", "--workspace", workspace, ...initOptions.flatMap(key => [`--${key}`, options[key]])]);
    console.log(JSON.stringify(await controller.initialize({workspace, ...Object.fromEntries(initOptions.map(key => [key, options[key]]))}), null, 2));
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
  await controller.main(["aggregate", "--workspace", workspace, ...(options.out ? ["--out", path.resolve(options.out)] : [])]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
