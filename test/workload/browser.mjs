// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import * as api from "../../dist/runetree.esm.js";
import {buildAllWorkloads} from "./generators.mjs";
import {buildAdversarialCases} from "./adversarial.mjs";

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
}

function runLoop(warmup, iters, fn) {
  for (let i = 0; i < warmup; i++) fn(i);
  const samples = [];
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now();
    fn(i);
    samples.push(performance.now() - t0);
  }
  samples.sort((a, b) => a - b);
  return {
    p50Ms: Number(percentile(samples, 0.5).toFixed(4)),
    p95Ms: Number(percentile(samples, 0.95).toFixed(4)),
    p99Ms: Number(percentile(samples, 0.99).toFixed(4)),
  };
}

const button = document.querySelector("button");
const output = document.querySelector("pre");
const link = document.querySelector("a");

button.addEventListener("click", async () => {
  button.disabled = true;
  const tiers = [];
  const workloads = buildAllWorkloads(api);

  for (const w of workloads) {
    await new Promise((resolve) => setTimeout(resolve, 40));
    const t0 = performance.now();
    const loaded = api.tryParsePortableRuneTree(w.bytes, {expect: w.expectedRuneSetJD});
    const parseExpectMs = performance.now() - t0;
    if (!loaded.ok) throw loaded.error;
    const tree = loaded.value;

    const node = tree.getBranch(w.editTargetPath).unwrap();
    const iters = w.records >= 2000 ? 150 : 300;
    const setKeyValid = runLoop(30, iters, (i) => {
      const r = node.setKey(w.editField, w.validEditValues[i % w.validEditValues.length]);
      if (!r.ok) throw r.error;
    });
    const manageCommit = runLoop(20, Math.min(150, iters), (i) => {
      const r = tree.manage((draft) => w.draftSteps(draft, i));
      if (!r.ok) throw r.error;
    });

    const t1 = performance.now();
    JSON.stringify(tree.toRTJ());
    const exportMs = performance.now() - t1;

    tiers.push({
      id: w.id,
      name: w.name,
      records: w.records,
      utf8Bytes: w.utf8Bytes,
      parseExpectMs: Number(parseExpectMs.toFixed(3)),
      setKeyValid,
      manageCommit,
      exportMs: Number(exportMs.toFixed(3)),
    });
    output.textContent = JSON.stringify({version: api.VERSION, userAgent: navigator.userAgent, tiers}, null, 2);
  }

  await new Promise((resolve) => setTimeout(resolve, 40));
  const adversarial = buildAdversarialCases(api).map((c) => {
    const stats = runLoop(5, c.bytes.byteLength > 20_000 ? 20 : 100, () => {
      const r = c.run();
      if (r.ok || r.error.code !== c.expectedCode) throw new Error(`Unexpected result for ${c.id}`);
    });
    return {id: c.id, name: c.name, expectedCode: c.expectedCode, inputBytes: c.bytes.byteLength, ...stats};
  });

  const payload = JSON.stringify({
    generatedAt: new Date().toISOString(),
    version: api.VERSION,
    userAgent: navigator.userAgent,
    tiers,
    adversarial,
  }, null, 2);
  output.textContent = payload;

  if (link.dataset.url) URL.revokeObjectURL(link.dataset.url);
  link.href = URL.createObjectURL(new Blob([payload], {type: "application/json"}));
  link.dataset.url = link.href;
  link.hidden = false;
  button.disabled = false;
});
