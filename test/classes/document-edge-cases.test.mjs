import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {assertJD} from "../../src/core/class-checks.ts";
import {builtinStructure} from "../../src/tree/structure.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, expect, test, vi} from "vitest";
import {createEveryNode, planOnly} from "../restoration.fixture.mjs";
import {RuneTree, tryCreateRuneTree, RuneTreeErrorCode} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

afterEach(() => {vi.restoreAllMocks(); });
class Document extends RuneTree {
  restore(target) { return planOnly(this.prepareRestoreDocumentWithInsertions(target, this.bindings())); }
  replace(target) { return this.prepareRestoreDocumentWithInsertions(target, createEveryNode(target)); }
  bindings() {
    const out = [], walk = nodes => nodes.forEach(node => { out.push({path: node.path, node}); walk(node.branches ?? []); });
    walk(this.data); return out;
  }
}

test("direct document validation rejects duplicate root names across entity instances", () => {
  const input = structuredClone(fixture);
  input.data.push(structuredClone(input.data[0]));
  expect(() => RuneTree.assertJD(input)).toThrow(/doc\.roots\.duplicate/);
  expect(tryCreateRuneTree(input).ok).toBe(false);
});

test.each([null, false, 42, {}])("reorder rejects a non-string source path atomically: %j", path => {
  const doc = new Document(structuredClone(fixture)), before = doc[STORAGE_SNAPSHOT]();
  expect(doc.reorderBranch(path, 0).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test.each(["restore", "replace"])("%s rejects snapshots that construction would normalize", mode => {
  const doc = new Document(structuredClone(fixture)), before = doc[STORAGE_SNAPSHOT](), target = structuredClone(before);
  // Valid ordinary input, but history/replacement requires an exact normalized snapshot.
  target.lang = "EN";
  const result = doc[mode](target);
  expect(result.ok).toBe(false);
  // Replacement is all-create restoration, so both modes share the restoration validation.
  expect(result.error.cause.message).toMatch(/internal\.restore\.validation-changed/);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(doc.getBranch("/home").value.setKey("title", "Still usable").ok).toBe(true);
});

test("restoration rejects a plan invalidated by reentrant validation edits", () => {
  const modified = Date.parse("2030-01-01T00:00:00Z");
  vi.setSystemTime(modified);
  const doc = new Document(structuredClone(fixture)), target = doc[STORAGE_SNAPSHOT](), root = doc.data[0];
  const manager = builtinStructure, original = manager.assertData.bind(manager);
  vi.spyOn(manager, "assertData").mockImplementationOnce((...args) => {
    expect(root.setKey("title", "Concurrent edit").ok).toBe(true);
    return original(...args);
  });
  const result = doc.restore(target);
  expect(result.ok).toBe(false);
  expect(result.error.cause.message).toBe("[runetree] internal.restore.changed");
  const expected = structuredClone(target); expected.data[0].title = "Concurrent edit";
  expected.rtInfo.modified = modified;
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(expected);
});
