import {INTERNAL_CHILDREN} from "../../src/core/internal.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {DEFAULT_PROCESSING_LIMITS} from "../../src/io/processing-limits.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {
  RuneTreeErrorCode, RuneTree, RuneTreeError, tryCreateRuneTree
} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";
import schema from "../../src/schema/runetree-schema.json";


function chain(length) {
  let child;
  for (let index = length - 1; index >= 0; index--) {
    child = {rune: 1, stave: `folder_${index}`, title: "Folder",
      ...(child ? {branches: [child]} : {})};
  }
  return child;
}

function documentWithDepth(length) {
  const input = structuredClone(fixture);
  input.data = length ? [chain(length)] : [];
  return new RuneTree(input);
}

function expectReloadable(doc) {
  const serialized = JSON.parse(JSON.stringify(doc[STORAGE_SNAPSHOT]()));

  expect(new RuneTree(serialized)[STORAGE_SNAPSHOT]()).toEqual(serialized);
}

test("a root subtree at the depth limit can be inserted and reloaded", () => {
  const doc = documentWithDepth(0);
  expect(doc.addBranch("/", chain(DEFAULT_PROCESSING_LIMITS.maxDepth)).ok).toBe(true);
  expectReloadable(doc);
});

test("root insertion beyond the document depth limit is rejected atomically", () => {
  const doc = documentWithDepth(0), before = doc[STORAGE_SNAPSHOT]();
  vi.advanceTimersByTime(1000);
  expect.soft(doc.addBranch("/", chain(DEFAULT_PROCESSING_LIMITS.maxDepth + 1)).ok).toBe(false);
  expect.soft(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expectReloadable(doc);
});

test.each(["node", "document"])("%s insertion beyond the depth limit is rejected atomically", api => {
  const doc = documentWithDepth(DEFAULT_PROCESSING_LIMITS.maxDepth);
  let parent = doc.data[0];
  while (parent.hasBranches) parent = parent[INTERNAL_CHILDREN][0];
  const before = doc[STORAGE_SNAPSHOT](), parentPath = parent.path, parentDepth = parent.depth;
  vi.advanceTimersByTime(1000);
  const child = {rune: 1, stave: "too_deep", title: "Too deep"};
  const result = api === "node" ? parent.addBranch(child) : doc.addBranch("/" + parent.path, child);
  expect.soft(result.ok).toBe(false);
  expect.soft(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect.soft(parent.path).toBe(parentPath);
  expect.soft(parent.depth).toBe(parentDepth);
  expectReloadable(doc);
});

test.each([42, false, {}, "invalid", null])("construction rejects explicit non-array data: %j", data => {
  const input = structuredClone(fixture);
  input.data = data;
  const result = tryCreateRuneTree(input);
  expect(result.ok).toBe(false);
  expect(result.error).toBeInstanceOf(RuneTreeError);
  expect(result.error.code).toBe(RuneTreeErrorCode.INVALID_JD);
});

test("an explicit empty data array remains valid", () => {
  expect(documentWithDepth(0)[STORAGE_SNAPSHOT]().data).toEqual([]);
});

test.each([null, undefined, {}, {$id: fixture.$id}])(
  "malformed constructor input %j produces a contextual RuneTreeError", input => {
    expect(() => new RuneTree(input)).toThrow(RuneTreeError);
    expect(() => new RuneTree(input)).toThrow(expect.objectContaining({
      code: RuneTreeErrorCode.INVALID_JD,
      context: expect.objectContaining({jdType: "RuneTree", operation: "new"})
    }));
  }
);

test.each([null, undefined, {}, {$id: fixture.$id}])(
  "safe construction classifies malformed input %j as invalid JD", input => {
    const result = tryCreateRuneTree(input);
    expect(result.ok).toBe(false);
    expect(result.error).toBeInstanceOf(RuneTreeError);
    expect(result.error.code).toBe(RuneTreeErrorCode.INVALID_JD);
  }
);

// Focused schema compatibility checks, not a replacement for full JSON Schema validation.
test.each(["en", "fr"])("serialized %s document keys are allowed by the closed root schema", lang => {
  const doc = documentWithDepth(0);
  expect(doc.setNameLang("language.json", lang).ok).toBe(true);
  const serialized = JSON.parse(JSON.stringify(doc[STORAGE_SNAPSHOT]()));
  expect(schema.additionalProperties).toBe(false);
  const undeclaredKeys = Object.keys(serialized).filter(key => !Object.hasOwn(schema.properties, key));
  expect(undeclaredKeys).toEqual([]);
});

test("the root schema describes the serialized language as a string", () => {
  expect(schema.properties.lang).toEqual(expect.objectContaining({type: "string"}));
});
