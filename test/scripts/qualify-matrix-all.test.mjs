// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
// Driver logic only: a fake controller; no fixtures, archive or worker processes.
import {expect, test} from "vitest";
import path from "node:path";
import {parseArgs, resolveOptions, runAll} from "../../scripts/qualify-matrix-all.mjs";

test("arguments: all optional, init options passed through, unknown and duplicate options rejected", () => {
  expect(parseArgs([])).toEqual({});
  expect(parseArgs(["--help"])).toEqual({help: true});
  expect(parseArgs(["--workspace", "w", "--out", "r.json"])).toEqual({workspace: "w", out: "r.json"});
  expect(parseArgs(["--workspace", "w", "--artifact", "a.tgz", "--batch-size", "10"])).toEqual({workspace: "w", artifact: "a.tgz", "batch-size": "10"});
  expect(parseArgs(["--workspace", "w", "--fixtures-sha256", "f", "--rtj-root", "r"])).toEqual({workspace: "w", "fixtures-sha256": "f", "rtj-root": "r"});
  expect(() => parseArgs(["--workspace", "w", "--corpus-sha256", "f"])).toThrow("Unknown option");
  expect(parseArgs(["--out", "r.json"])).toEqual({out: "r.json"});
  expect(() => parseArgs(["--workspace", "w", "--retry", "x"])).toThrow("Unknown option");
  expect(() => parseArgs(["--workspace", "w", "--workspace", "v"])).toThrow("Duplicate option");
  expect(() => parseArgs(["--workspace", "--out"])).toThrow("requires a value");
});

const repoRoot = path.resolve("/w/runetree-ts"), release = path.resolve("/w/_release");
const env = (files = {}, json = {}) => ({repoRoot, version: "0.9.6", now: new Date("2026-12-12T21:00:00.000Z"),
  defaultRtjRoot: () => path.resolve("/w/public-schemas"),
  defaultFixturesManifest: rtj => path.join(rtj, "conformance/fixtures/rtj/v1/manifest.json"),
  exists: file => Object.hasOwn(files, file), hashFile: file => files[file], readJson: file => json[file]});
const archive = path.join(release, "runetree-0.9.6/package.tgz"), identity = path.join(release, "runetree-0.9.6/identity.json");
const manifest = path.resolve("/w/public-schemas/conformance/fixtures/rtj/v1/manifest.json");

test("defaults: workspace, digests and report path come from the checkout and the CI download", () => {
  const files = {[archive]: "a".repeat(64), [identity]: "", [manifest]: "f".repeat(64)};
  const result = resolveOptions({artifact: archive}, env(files, {[identity]: {name: "runetree", version: "0.9.6", sha256: "c".repeat(64)}}));
  expect(result.workspace).toBe(path.join(release, "matrix-0.9.6"));
  expect(result.planned).toBe(false);
  expect(result.out).toBe(path.join(release, "matrix-0.9.6", "report-2026-12-12T21-00-00-000Z.json"));
  expect(result.init).toEqual({artifact: archive, sha256: "c".repeat(64), "fixtures-sha256": "f".repeat(64),
    "rtj-root": path.resolve("/w/public-schemas"), "fixtures-manifest": manifest});
  const bare = resolveOptions({artifact: archive}, env({[archive]: "a".repeat(64), [manifest]: "f".repeat(64)}));
  expect(bare.init.sha256).toBe("a".repeat(64));
  expect(resolveOptions({artifact: archive, sha256: "b".repeat(64), "fixtures-sha256": "e".repeat(64), "batch-size": "10"},
    env({[archive]: ""})).init).toMatchObject({sha256: "b".repeat(64), "fixtures-sha256": "e".repeat(64), "batch-size": "10"});
});

test("defaults: continuing needs no options, and start mistakes get a clear message", () => {
  const plan = path.join(release, "matrix-0.9.6", "plan.json");
  expect(resolveOptions({}, env({[plan]: ""}))).toMatchObject({planned: true, workspace: path.join(release, "matrix-0.9.6")});
  expect(() => resolveOptions({artifact: archive}, env({[plan]: ""}))).toThrow("already planned");
  expect(() => resolveOptions({}, env())).toThrow("To start, give the archive");
  expect(() => resolveOptions({artifact: archive}, env())).toThrow("Archive not found");
  expect(() => resolveOptions({artifact: archive}, env({[archive]: "", [identity]: ""}, {[identity]: {name: "runetree", version: "0.9.5"}})))
    .toThrow("identity.json is for runetree@0.9.5");
  expect(() => resolveOptions({artifact: archive}, env({[archive]: "a".repeat(64)}))).toThrow("Fixtures manifest not found");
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
