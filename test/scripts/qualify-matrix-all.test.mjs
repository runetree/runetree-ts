// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
// Driver logic only: a fake controller; no fixtures, archive or worker processes.
import {expect, test} from "vitest";
import {parseArgs, runAll} from "../../scripts/qualify-matrix-all.mjs";

test("arguments: workspace required, init options passed through, unknown and duplicate options rejected", () => {
  expect(parseArgs([])).toEqual({help: true});
  expect(parseArgs(["--workspace", "w", "--out", "r.json"])).toEqual({workspace: "w", out: "r.json"});
  expect(parseArgs(["--workspace", "w", "--artifact", "a.tgz", "--batch-size", "10"])).toEqual({workspace: "w", artifact: "a.tgz", "batch-size": "10"});
  expect(parseArgs(["--workspace", "w", "--fixtures-sha256", "f", "--rtj-root", "r"])).toEqual({workspace: "w", "fixtures-sha256": "f", "rtj-root": "r"});
  expect(() => parseArgs(["--workspace", "w", "--corpus-sha256", "f"])).toThrow("Unknown option");
  expect(() => parseArgs(["--out", "r.json"])).toThrow("Supply --workspace");
  expect(() => parseArgs(["--workspace", "w", "--retry", "x"])).toThrow("Unknown option");
  expect(() => parseArgs(["--workspace", "w", "--workspace", "v"])).toThrow("Duplicate option");
  expect(() => parseArgs(["--workspace", "--out"])).toThrow("requires a value");
});

test("runs each batch once in order, never retries, and records every batch that did not pass", async () => {
  const calls = [], recorded = [];
  const outcomes = {a: {state: "passed"}, b: {state: "passed", skipped: true}, c: {state: "timed_out"}, e: {state: "failed"}};
  const runBatch = async (workspace, id, options) => {
    calls.push([workspace, id, options.retry]);
    if (id === "d") throw new Error("Use --retry explicitly for a failed, timed-out or interrupted batch\nstack");
    return outcomes[id];
  };
  const result = await runAll({workspace: "ws", ids: ["a", "b", "c", "d", "e"], runBatch, log: () => {},
    record: (id, state) => recorded.push([id, state])});
  expect(calls).toEqual([["ws", "a", false], ["ws", "b", false], ["ws", "c", false], ["ws", "d", false], ["ws", "e", false]]);
  expect(result.tally).toEqual({passed: 1, skipped: 1, failed: 2, needsReview: 1, notRun: 0});
  expect(result.failed).toEqual(["c", "d", "e"]);
  expect(recorded).toEqual([["c", "timed_out"], ["d", "needs-review"], ["e", "failed"]]);
});

test("an abort stops before the next batch and counts the rest as not run", async () => {
  const abort = new AbortController(), seen = [];
  const runBatch = async (_workspace, id) => {
    seen.push(id);
    if (id === "b") abort.abort();
    return {state: id === "b" ? "interrupted" : "passed"};
  };
  const result = await runAll({workspace: "ws", ids: ["a", "b", "c", "d"], runBatch, signal: abort.signal, log: () => {}});
  expect(seen).toEqual(["a", "b"]);
  expect(result.tally).toEqual({passed: 1, skipped: 0, failed: 1, needsReview: 0, notRun: 2});
});
