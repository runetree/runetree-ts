import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {DEFAULT_PROCESSING_LIMITS} from "../../src/io/processing-limits.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, expect, test, vi} from "vitest";
import * as api from "../../src/internal.ts";
import * as publicApi from "../../src/index.ts";
import {capacityInput, measureCapacity} from "../capacity/scenarios.mjs";
afterEach(() => { vi.clearAllTimers();  });

test.each([1, 100, 1000])("%i initial roots are permitted when the description allows them", roots => {

  const input = capacityInput(api, {roots});
  const doc = new api.RuneTree(input);
  expect(doc.data).toHaveLength(roots);
  expect(new api.RuneTree(doc[STORAGE_SNAPSHOT]()).data).toHaveLength(roots);
});
test.each([1, 8, 32])("depth %i is allowed independently of root count", depth => {
  const input = capacityInput(api, {roots: 2, depth});
  expect(api.childTreeDepth(input.data)).toBe(depth);
  expect(new api.RuneTree(input).data).toHaveLength(2);
});
test("depth 33 is rejected even for a small file", () => {
  const input = capacityInput(api, {depth: api.DEFAULT_PROCESSING_LIMITS.maxDepth + 1});
  expect(() => new api.RuneTree(input)).toThrow(api.RuneTreeError);
});
test("fixture node budget prevents accidental exponential stress loads", () => {
  expect(() => capacityInput(api, {depth: 10, fanout: 10, maxNodes: 100})).toThrow(/exceeds/);
});

test('capacity measurements use the current public export and reload the edited document', () => {
  const documents = [];
  class MeasuredTree extends publicApi.RuneTree {
    constructor(input) { super(input); documents.push(this); }
  }
  const report = measureCapacity({...publicApi, RuneTree: MeasuredTree}, {name: 'source-smoke', roots: 2});
  expect(report).toMatchObject({name: 'source-smoke', roots: 2, nodes: 2, depth: 1});
  expect(report.utf8Bytes).toBeGreaterThan(0);
  expect(documents).toHaveLength(2);
  expect(documents[1].toRTJ()).toEqual(documents[0].toRTJ());
  expect(documents[1].data.at(-1).getKey('title')).toMatchObject({ok: true, value: 'Changed'});
});
