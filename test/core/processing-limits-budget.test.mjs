// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {
  bindInitialLimits, captureProcessingSavepoint, DEFAULT_PROCESSING_LIMITS, prepareBudget, preflightBatch, processingUsage,
} from "../../src/io/processing-limits.ts";
import {RuneTreeError, RuneTreeErrorCode} from "../../src/util/error.ts";

test("savepoints require a tree whose processing state was bound", () => {
  expect(() => captureProcessingSavepoint({data: []})).toThrow(TypeError);
});

test("batch preflight ignores non-objects and bounds key length with default limits when no owner is given", () => {
  expect(() => preflightBatch(null)).not.toThrow();
  expect(() => preflightBatch("text")).not.toThrow();
  expect(() => preflightBatch({title: "ok"})).not.toThrow();
  const longKey = "k".repeat(DEFAULT_PROCESSING_LIMITS.maxStringCodeUnits + 1);
  let caught;
  try {
    preflightBatch({[longKey]: 1});
  } catch (cause) {
    caught = cause;
  }
  expect(caught).toBeInstanceOf(RuneTreeError);
  expect(caught.code).toBe(RuneTreeErrorCode.PROCESSING_LIMIT);
  expect(caught.message).toBe("[runetree] limit.batch.key");
});

test("root child budgets tolerate missing indexes, missing levels and an empty document", () => {
  const tree = {data: []};
  bindInitialLimits(tree, DEFAULT_PROCESSING_LIMITS);
  const add = prepareBudget(tree, {operation: "addChild", path: "/", metadata: []});
  add.check();
  add.commit();
  expect(processingUsage(tree)).toEqual({records: 0, nodes: 0, strings: 0, depth: 0});

  const remove = prepareBudget(tree, {operation: "deleteChild", path: "/", metadata: []});
  remove.commit();
  expect(processingUsage(tree)).toEqual({records: 0, nodes: 0, strings: 0, depth: 0});
});

test("nested child budgets treat a node without a child list as empty", () => {
  const node = {data: [], depth: 0};
  bindInitialLimits(node, DEFAULT_PROCESSING_LIMITS);
  const remove = prepareBudget(node, {operation: "deleteChild", path: "/parent", metadata: []});
  expect(() => remove.check()).not.toThrow();
});
