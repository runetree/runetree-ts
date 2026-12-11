// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {spawnSync} from "node:child_process";
import {mkdirSync, writeFileSync} from "node:fs";
import os from "node:os";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {buildWorkloadById} from "./generators.mjs";
import {buildAdversarialCases} from "./adversarial.mjs";

const rootDir = fileURLToPath(new URL("../../", import.meta.url));
const selfPath = fileURLToPath(import.meta.url);

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
  return sorted[idx];
}

function summarize(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    p50Ms: Number(percentile(sorted, 0.5).toFixed(4)),
    p95Ms: Number(percentile(sorted, 0.95).toFixed(4)),
    p99Ms: Number(percentile(sorted, 0.99).toFixed(4)),
  };
}

function runTimedLoop(warmup, iterations, fn) {
  for (let i = 0; i < warmup; i++) fn(i);
  const times = [];
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    fn(i);
    times.push(performance.now() - t0);
  }
  return summarize(times);
}

// Worker subprocess mode for isolated cold & warm measurements
const modeIdx = process.argv.indexOf("--mode");
if (modeIdx !== -1) {
  const mode = process.argv[modeIdx + 1];
  const targetId = process.argv[modeIdx + 2];
  const api = await import("../../dist/index.js");

  if (mode === "cold") {
    const w = buildWorkloadById(api, targetId);

    global.gc?.();
    const t0 = performance.now();
    const rawLoaded = api.tryParsePortableRuneTree(w.bytes);
    const parseRawMs = performance.now() - t0;
    if (!rawLoaded.ok) throw rawLoaded.error;

    global.gc?.();
    const heapBefore = process.memoryUsage().heapUsed;
    const t1 = performance.now();
    const expectLoaded = api.tryParsePortableRuneTree(w.bytes, {expect: w.expectedRuneSetJD});
    const parseExpectMs = performance.now() - t1;
    if (!expectLoaded.ok) throw expectLoaded.error;
    const heapAfter = process.memoryUsage().heapUsed;

    const tree = expectLoaded.value;
    const t2 = performance.now();
    const exportedJson = JSON.stringify(tree.toRTJ());
    const exportMs = performance.now() - t2;

    process.stdout.write(JSON.stringify({
      id: w.id,
      name: w.name,
      records: w.records,
      depth: w.depth,
      utf8Bytes: w.utf8Bytes,
      exportedBytes: Buffer.byteLength(exportedJson, "utf8"),
      parseRawMs: Number(parseRawMs.toFixed(3)),
      parseExpectMs: Number(parseExpectMs.toFixed(3)),
      exportMs: Number(exportMs.toFixed(3)),
      heapDeltaMiB: Number(((heapAfter - heapBefore) / (1024 * 1024)).toFixed(2)),
    }));
    process.exit(0);
  }

  if (mode === "warm") {
    const w = buildWorkloadById(api, targetId);
    const loaded = api.tryParsePortableRuneTree(w.bytes, {expect: w.expectedRuneSetJD});
    if (!loaded.ok) throw loaded.error;
    const tree = loaded.value;

    const iters = w.records >= 2000 ? 250 : 500;
    const warmup = 50;

    const getBranch = runTimedLoop(warmup, iters, () => {
      const r = tree.getBranch(w.editTargetPath);
      if (!r.ok) throw r.error;
    });

    const node = tree.getBranch(w.editTargetPath).unwrap();
    const setKeyValid = runTimedLoop(warmup, iters, (i) => {
      const val = w.validEditValues[i % w.validEditValues.length];
      const r = node.setKey(w.editField, val);
      if (!r.ok) throw r.error;
    });

    const setKeyRejected = runTimedLoop(warmup, iters, () => {
      const r = node.setKey(w.editField, w.invalidEditValue);
      if (r.ok) throw new Error("Expected invalid edit rejection");
    });

    const addAndDelete = runTimedLoop(20, Math.min(200, iters), (i) => {
      const payload = w.addPayload(i);
      const added = tree.addBranch(w.parentPath, payload);
      if (!added.ok) throw added.error;
      const deleted = tree.deleteBranch(`${w.parentPath}/${payload.stave}`);
      if (!deleted.ok) throw deleted.error;
    });

    // Move branch to sibling container (timed) and move back (untimed reset)
    const moveIters = w.records >= 2000 ? 3 : 10;
    const moveWarmup = 1;
    const moveSamples = [];
    for (let i = -moveWarmup; i < moveIters; i++) {
      if (w.id === "T1" || w.id === "T2") {
        const destChildrenBefore = tree.getBranch(w.moveDestPath).unwrap().branches.length;
        const t0 = performance.now();
        const m1 = tree.moveBranch(w.moveSourcePath, w.moveDestPath);
        const elapsed = performance.now() - t0;
        if (!m1.ok) throw m1.error;
        if (i >= 0) moveSamples.push(elapsed);
        const m2 = tree.moveBranch(`${w.moveDestPath}/${destChildrenBefore}`, w.parentPath, 0);
        if (!m2.ok) throw m2.error;
      } else {
        const movedStave = w.moveSourcePath.split("/").at(-1);
        const t0 = performance.now();
        const m1 = tree.moveBranch(w.moveSourcePath, w.moveDestPath);
        const elapsed = performance.now() - t0;
        if (!m1.ok) throw m1.error;
        if (i >= 0) moveSamples.push(elapsed);
        const m2 = tree.moveBranch(`${w.moveDestPath}/${movedStave}`, w.parentPath);
        if (!m2.ok) throw m2.error;
      }
    }
    const moveBranch = summarize(moveSamples);

    const manageIters = w.records >= 2000 ? 40 : 150;
    const manageWarmup = w.records >= 2000 ? 5 : 20;
    const manageCommit = runTimedLoop(manageWarmup, manageIters, (i) => {
      const r = tree.manage((draft) => w.draftSteps(draft, i));
      if (!r.ok) throw r.error;
    });

    const manageRollback = runTimedLoop(manageWarmup, manageIters, () => {
      const r = tree.manage((draft) => w.badDraftSteps(draft));
      if (r.ok) throw new Error("Expected manage rollback");
    });

    process.stdout.write(JSON.stringify({
      id: w.id,
      iterations: iters,
      ops: {getBranch, setKeyValid, setKeyRejected, addAndDelete, moveBranch, manageCommit, manageRollback},
    }));
    process.exit(0);
  }

  if (mode === "adversarial") {
    const cases = buildAdversarialCases(api);
    const results = [];
    for (const c of cases) {
      const iters = c.bytes.byteLength > 20_000 ? 40 : 200;
      const stats = runTimedLoop(10, iters, () => {
        const res = c.run();
        if (res.ok || res.error.code !== c.expectedCode) {
          throw new Error(`Case ${c.id} expected error '${c.expectedCode}', got ${res.ok ? "ok" : res.error.code}`);
        }
      });
      results.push({
        id: c.id,
        name: c.name,
        inputBytes: c.bytes.byteLength,
        expectedCode: c.expectedCode,
        ...stats,
      });
    }
    process.stdout.write(JSON.stringify(results));
    process.exit(0);
  }

  throw new Error(`Unknown mode: ${mode}`);
}

// Coordinator mode
function spawnCase(mode, targetId = "") {
  const args = ["--expose-gc", "--max-old-space-size=512", selfPath, "--mode", mode];
  if (targetId) args.push(targetId);
  const run = spawnSync(process.execPath, args, {
    cwd: rootDir,
    encoding: "utf8",
    timeout: 60000,
    maxBuffer: 4 * 1024 * 1024,
  });
  if (run.error || run.status !== 0) {
    throw new Error(`Subprocess (${mode} ${targetId}) failed: ${run.stderr || run.error}`);
  }
  return JSON.parse(run.stdout);
}

const COLD_SAMPLES = 3;
const tierIds = ["T1", "T2", "T3", "T4"];
const tiers = [];

for (const id of tierIds) {
  const coldSamples = [];
  for (let i = 0; i < COLD_SAMPLES; i++) {
    coldSamples.push(spawnCase("cold", id));
  }
  const med = (key) => {
    const vals = coldSamples.map((s) => s[key]).sort((a, b) => a - b);
    return vals[Math.floor(vals.length / 2)];
  };
  const warm = spawnCase("warm", id);
  tiers.push({
    id,
    name: coldSamples[0].name,
    records: coldSamples[0].records,
    depth: coldSamples[0].depth,
    utf8Bytes: coldSamples[0].utf8Bytes,
    coldMedian: {
      parseRawMs: med("parseRawMs"),
      parseExpectMs: med("parseExpectMs"),
      exportMs: med("exportMs"),
      heapDeltaMiB: med("heapDeltaMiB"),
    },
    coldSamples,
    warm: warm.ops,
  });
}

const adversarial = spawnCase("adversarial");
const apiMeta = await import("../../dist/index.js");

const reportPath = join(rootDir, "tmp/workload/node-report.json");
mkdirSync(dirname(reportPath), {recursive: true});

const report = {
  generatedAt: new Date().toISOString(),
  packageVersion: apiMeta.VERSION,
  runtime: `node ${process.version}`,
  platform: `${process.platform}-${process.arch}`,
  cpu: os.cpus()[0]?.model ?? "unknown",
  coldSamplesPerTier: COLD_SAMPLES,
  notes: `Cold load/export run in isolated child processes (median of ${COLD_SAMPLES}). Warm edit latencies measured after warmup (p50/p95/p99). Heap delta is a process diagnostic including transient allocations, not retained document size.`,
  tiers,
  adversarial,
};

writeFileSync(reportPath, JSON.stringify(report, null, 2));

const fmtKB = (b) => `${(b / 1000).toFixed(1)} KB`;
const fmtMs = (n) => (n < 1 ? `${(n * 1000).toFixed(0)} µs` : `${n.toFixed(2)} ms`);

console.log(`\nRuneTree ${apiMeta.VERSION} — Typical Workload Profile (Node ${process.version}, ${report.cpu})\n`);
console.log("| Workload | Records | RTJ Size | Cold Parse+Validate (`expect`) | `setKey` p95 | `manage()` Commit p95 | Cold Export (`toRTJ`+JSON) | Heap Delta* |");
console.log("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
for (const t of tiers) {
  console.log(
    `| ${t.name} | ${t.records.toLocaleString("en-US")} | ${fmtKB(t.utf8Bytes)} | ${fmtMs(t.coldMedian.parseExpectMs)} | ${fmtMs(t.warm.setKeyValid.p95Ms)} | ${fmtMs(t.warm.manageCommit.p95Ms)} | ${fmtMs(t.coldMedian.exportMs)} | ${t.coldMedian.heapDeltaMiB.toFixed(2)} MiB |`,
  );
}

console.log("\n### Adversarial / Untrusted-Input Rejection (warm p50 / p95)\n");
console.log("| Case | Input Size | Error Code | p50 | p95 |");
console.log("| --- | ---: | --- | ---: | ---: |");
for (const a of adversarial) {
  console.log(`| ${a.name} | ${fmtKB(a.inputBytes)} | \`${a.expectedCode}\` | ${fmtMs(a.p50Ms)} | ${fmtMs(a.p95Ms)} |`);
}

console.log(`\nReport written to: ${reportPath}`);
