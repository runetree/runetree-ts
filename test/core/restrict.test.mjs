// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from "vitest";
import {assertCoreSD, assertDataKeys, assertRuneStructureOptions, assertAllowedKeys, assertConstraintCompatible, childCardinalityError} from "../../src/core/restrict.ts";
import {RESTRICT_WORDS} from "../../src/core/statics.ts";

describe("core restrictions", () => {
  test.each([0, 1, 63])("accepts structural ID %s", sdId => {
    expect(assertCoreSD({rune: sdId, stave: "sample"}, "RuneDataJD")).toBe(true);
  });
  test.each([-1, 0.5, 64, 100, NaN, Infinity, "1", null, undefined])("rejects invalid ID %s", sdId => {
    expect(() => assertCoreSD({rune: sdId, stave: "sample"}, "RuneDataJD")).toThrow();
  });
  test.each(["", "bad key", 12, null, undefined])("rejects invalid key %s", sdKey => {
    expect(() => assertCoreSD({rune: 1, stave: sdKey}, "RuneDataJD")).toThrow();
  });
  test.each(RESTRICT_WORDS)("rejects reserved data field %s", key => {
    expect(() => assertDataKeys({rune: 1, stave: "sample", [key]: 1})).toThrow(/record\.key\.reserved/);
  });
  test.each([null, undefined])("rejects absent custom field value %s", value => {
    expect(() => assertDataKeys({rune: 1, stave: "sample", title: value})).toThrow();
  });
  test("accepts falsy values and structural fields", () => {
    expect(assertDataKeys({rune: 0, stave: "sample", enabled: false, count: 0, title: "", branches: []})).toBe(true);
    expect(() => assertDataKeys({"bad key": 1})).toThrow();
  });
  test("allowed-key checks reject extras without requiring missing keys", () => {
    expect(() => assertAllowedKeys("sample", ["first", "second"], {first: 1})).not.toThrow();
    expect(() => assertAllowedKeys("sample", ["first"], {first: 1, extra: 2, other: 3})).toThrow(/extra,other/);
  });
  test("validates independent structural properties and rejects obsolete rules", () => {
    expect(()=>assertRuneStructureOptions({id:1,name:'entry',minCount: 0,maxCount: 0,childKeys:'named'})).not.toThrow();
    for(const invalid of [{rule:'indexed'},{required:null},{repeatable:0},{childKeys:'other'}])expect(()=>assertRuneStructureOptions({id:1,name:'entry',...invalid})).toThrow();
  });
});

test('constraint compatibility accepts omitted rules and ignores symbol metadata without reading it', () => {
  expect(() => assertConstraintCompatible('str', undefined)).not.toThrow();
  const marker = Symbol('metadata');
  const constraint = {minLength: 1, [marker]: {origin: 'author'}};
  expect(() => assertConstraintCompatible('str', constraint)).not.toThrow();
  expect(constraint[marker]).toEqual({origin: 'author'});
  // This helper checks compatibility; complete definition validation still rejects symbols.
  expect(() => assertConstraintCompatible('str', {minimum: 1})).toThrow(/constraint\.keyword\.type/);
  expect(() => assertConstraintCompatible('str', {unknown: true})).toThrow(/constraint\.keyword\.type/);
});

test('cardinality defaults allow zero and unlimited children while explicit bounds remain independent', () => {
  for (const count of [0, 1, 1000]) {
    expect(childCardinalityError({}, count)).toBeUndefined();
    expect(childCardinalityError({minCount: 0}, count)).toBeUndefined();
  }
  expect(childCardinalityError({maxCount: 2}, 0)).toBeUndefined();
  expect(childCardinalityError({maxCount: 2}, 2)).toBeUndefined();
  expect(childCardinalityError({maxCount: 2}, 3)).toEqual(['structure.count.max', {max: 2}]);
  expect(childCardinalityError({minCount: 1}, 0)).toEqual(['structure.count.min', {min: 1}]);
  expect(childCardinalityError({minCount: 1}, 1000)).toBeUndefined();
});
