import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";

import {builtinStructure} from "../../src/tree/structure.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, expect, test, vi} from "vitest";
import {createInfoJD, RUNETREE_SCHEMA, RuneSet, RuneTree, RuneFieldType} from "../../src/internal.ts";
import {isNativeData, isNativeDefinition, Rune} from "../../src/extend.ts";

afterEach(() => {
  vi.restoreAllMocks();

});

const description = () => ({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
  rtInfo: createInfoJD("native_description"),
  fields: [{id: 2, key: "xpos", type: RuneFieldType.NUMBER, required: true}],
  runes: [
    {id: 1, name: "base", fields: [2], parentIds: [0], childIds: [2]},
    {id: 2, name: "leaf", fields: [2], parentIds: [1]}
  ]
});
const document = () => new RuneTree({ $id: RUNETREE_SCHEMA[0], rtInfo: createInfoJD("native.json"), runeSet: description(),
  data: [{rune: 1, stave: "root_one", xpos: 1, branches: [{rune: 2, stave: "leaf_one", xpos: 2}]}]});
const built = () => new RuneSet(description());

test("the definition stack and record construction are native", () => {
  const doc = document();


  expect(isNativeDefinition(built())).toBe(true);
  expect(isNativeDefinition(doc.runeSet)).toBe(true);
  expect(isNativeData()).toBe(true);
  expect(isNativeData(doc)).toBe(true);
  expect(isNativeData(doc.data[0])).toBe(true);
  expect(isNativeData(doc.runeSet)).toBe(true);
});





test("definition-stack overrides invalidate native definition eligibility", () => {
  const desc = built();
  vi.spyOn(Rune.prototype, "assertStruct");
  expect(isNativeDefinition(desc)).toBe(false);
  vi.restoreAllMocks();
  expect(isNativeDefinition(desc)).toBe(true);
});

test("record construction checks only the factories and node classes", () => {
  const doc = document();
  vi.spyOn(RuneTree.prototype, STORAGE_SNAPSHOT);
  expect(isNativeData(doc)).toBe(true);
  vi.spyOn(builtinStructure, "assertStruct");
  expect(isNativeData(built())).toBe(true);
  expect(isNativeData({})).toBe(false);
  vi.restoreAllMocks();
  const factory = vi.spyOn(RuneTree.prototype, "createDataNode");
  expect(isNativeData()).toBe(false);
  expect(isNativeData(doc)).toBe(false);
  factory.mockRestore();
  class CustomDocument extends RuneTree {}
  expect(isNativeData(new CustomDocument({ $id: RUNETREE_SCHEMA[0], rtInfo: createInfoJD("custom.json"), runeSet: description(),
    data: []}))).toBe(false);
  expect(isNativeData(doc)).toBe(true);
});
