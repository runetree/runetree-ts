import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {builtinStructure} from "../../src/tree/structure.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, expect, test} from "vitest";
import {RuneTree, Rune, RuneTreeErrorCode} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

const fresh = () => new RuneTree(structuredClone(fixture));

test.each([undefined, null, false, 0, 42, "", "home", "///", "..."])(
  "path lookup rejects empty, separator-only and non-string paths: %j", path => {
    const doc = fresh(), before = doc[STORAGE_SNAPSHOT](), result = doc.getBranch(path);
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.OPERATION_ILLEGAL);
    expect(result.error.context.operation).toBe("dataByPath");
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  }
);

test("core boolean data checks distinguish valid, absent required and invalid optional values", () => {
  const doc = fresh(), core = builtinStructure, entity = doc.runeSet.getRune(1);
  const valid = doc.data[0][STORAGE_SNAPSHOT]();
  expect(core.isData(entity, valid)).toBe(true);
  const missing = structuredClone(valid); delete missing.title;
  expect(core.isData(entity, missing)).toBe(false);
  const invalid = {...valid, title: 42};
  expect(core.isData(entity, invalid)).toBe(false);
  expect(() => core.assertData(entity, invalid)).toThrow(/invalid/);
  expect(core.assertData(entity, valid)).toBe(true);
});

test("OnePlus child cardinality rejects absence but accepts one or multiple distinct instances", () => {
  const input = structuredClone(fixture); input.data = [];
  Object.assign(input.runeSet.runes[1], {minCount: 1, maxCount: 0, childKeys: "named"});
  input.runeSet.runes[1].parentIds = [1];
  const doc = new RuneTree(input), core = builtinStructure, parent = doc.runeSet.getRune(1);
  const value = {rune: 1, stave: "parent"};
  expect(core.isStruct(parent, value)).toBe(false);
  const result = core.validateStruct(parent, value);
  expect(result.ok).toBe(false);
  expect(result.error.message).toContain("structure.count.min");
  for (const count of [1, 2]) {
    const candidate = {...value, branches: Array.from({length: count}, (_, i) => ({rune: 2, stave: `page_${i}`}))};
    expect(core.isStruct(parent, candidate)).toBe(true);
    expect(core.assertStruct(parent, candidate)).toBe(true);
  }
});

test("both directions of a parent/child relationship must permit attachment", () => {
  const input = structuredClone(fixture); input.data = [];
  // The page permits article as a parent, but article does not permit page children.
  input.runeSet.runes[1].parentIds.push(3);
  const doc = new RuneTree(input), core = builtinStructure;
  const result = core.validateStruct(doc.runeSet.getRune(2), {rune: 2, stave: "page"}, {rune: 3, stave: "article"});
  expect(result.ok).toBe(false);
  expect(result.error.message).toContain("structure.parent.child");
});

test("structure checks on an unbound standalone entity return a missing-reference error", () => {
  const core = builtinStructure, entity = new Rune({id: 1, name: "unbound"});
  const result = core.validateStruct(entity, {rune: 1, stave: "record"});
  expect(result.ok).toBe(false);
  expect(core.isStruct(entity, {rune: 1, stave: "record"})).toBe(false);
  expect(() => core.assertStruct(entity, {rune: 1, stave: "record"})).toThrow();
});
