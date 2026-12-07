// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test, vi} from "vitest";
import {ESLint} from "eslint";
import tseslint from "typescript-eslint";
import {DEFAULT_PROCESSING_LIMITS as defaults, measureProcessing, snapshotSubmitted,
  bindProcessing, prepareBudget, processingUsage} from "../../src/io/processing-limits.ts";

test("measurement charges shared occurrences but rejects ancestor cycles without reading accessors", () => {
  const shared = {x: "😀"}, getter = vi.fn();
  expect(measureProcessing({a: shared, b: shared}, defaults)).toMatchObject({nodes: 5, strings: 8});
  const cyclic = {}; cyclic.self = cyclic;
  expect(() => measureProcessing(cyclic, defaults)).toThrow("value.prototype-or-cycle");
  const accessor = Object.defineProperty({}, "key", {enumerable: true, get: getter});
  expect(() => measureProcessing(accessor, defaults)).toThrow("value.accessor");
  expect(getter).not.toHaveBeenCalled();
});

test("submitted getters run once in source order and copies retain detached occurrences", () => {
  const trace = [], shared = {value: "old"}, input = {
    get first() { trace.push("first"); return shared; },
    get second() { trace.push("second"); return shared; }
  }, snapshot = snapshotSubmitted(input, defaults);
  expect(trace).toEqual(["first", "second"]);
  expect(snapshot.first).toEqual(snapshot.second);
  expect(snapshot.first).not.toBe(snapshot.second);
  expect(Object.getPrototypeOf(snapshot)).toBe(null);
  shared.value = "new";
  expect(snapshot.first.value).toBe("old");
});

test("measurement and submitted copying preserve refusal order at tight budgets", () => {
  const getter = vi.fn(), input = Object.defineProperty({}, "long", {enumerable: true, get: getter});
  expect(() => snapshotSubmitted(input, {...defaults, maxStringCodeUnits: 3})).toThrow("limit.submitted.string");
  expect(getter).not.toHaveBeenCalled();
  expect(() => measureProcessing([1], {...defaults, maxValueNodes: 1, maxCollectionEntries: 0}))
    .toThrow("limit.values");
  expect(() => snapshotSubmitted([1], defaults)).toThrow("limit.submitted.collection");
});

test("array measurement refuses oversized length before reflecting its keys", () => {
  const ownKeys = vi.fn(() => { throw Error("must not enumerate"); }), input = new Proxy(Array(10), {ownKeys});
  expect(() => measureProcessing(input, {...defaults, maxValueNodes: 2}))
    .toThrow("limit.values");
  expect(ownKeys).not.toHaveBeenCalled();
});

test("deep submitted and measured input hits the processing bound before stack exhaustion", () => {
  let input = 1;
  for (let index = 0; index < 5000; index++) input = [input];
  expect(() => measureProcessing(input, defaults)).toThrow("limit.depth");
  expect(() => snapshotSubmitted({value: input}, defaults)).toThrow("limit.submitted.values");
});

test("budget rechecks recompute from current aggregate usage and recover after a refusal", () => {
  const owner = {data: []}, document = {data: [], label: "padding"}, base = measureProcessing(document, defaults, "document");
  bindProcessing(owner, {...defaults, maxTotalStringCodeUnits: base.strings + 1}, document);
  const plan = (before, after) => ({operation: "setKey", path: "", metadata: [], before: {value: before}, after: {value: after}});
  const first = prepareBudget(owner, plan("a", "aa")), second = prepareBudget(owner, plan("a", "aa"));
  first.commit();
  expect(() => second.check()).toThrow("limit.totals");
  const reclaim = prepareBudget(owner, plan("aa", "a")); reclaim.commit();
  second.check(); second.commit();
  expect(processingUsage(owner).strings).toBe(base.strings + 1);
});

test("processing modules meet unsuppressed complexity and length limits", async () => {
  const linter = new ESLint({overrideConfigFile: true, allowInlineConfig: false, overrideConfig: [{
    files: ["**/*.ts"], languageOptions: {parser: tseslint.parser}, rules: {
      complexity: ["error", 20],
      "max-lines-per-function": ["error", {max: 50, skipBlankLines: true, skipComments: true}],
      "max-lines": ["error", {max: 500, skipBlankLines: true, skipComments: true}]
    }
  }]});
  const results = await linter.lintFiles(["src/io/processing-limits.ts", "src/io/processing-policy.ts",
    "src/io/processing-traversal.ts", "src/io/processing-submitted.ts"]);
  expect(results.flatMap(({filePath, messages}) => messages.map(message => ({filePath, ...message})))).toEqual([]);
});
