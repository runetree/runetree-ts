// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from "vitest";
import {createStrCheck, createNumCheck, createObjCheck,
  isBool, isIntArray, isStave, isStrArray, isUtcDate} from "../../src/core/field-types.ts";

describe("primitive validators", () => {
  test("validates keys repeatedly without retaining regex state", () => {
    for (let i = 0; i < 3; i++) expect(isStave("sample_key")).toBe(true);
    for (const value of ["bad key", "", null, 1]) expect(isStave(value)).toBe(false);
  });
  test("booleans and UTC values require their native types", () => {
    expect(isBool(false)).toBe(true);
    expect(isBool(true)).toBe(true);
    for (const value of ["false", "true", 0, null]) expect(isBool(value)).toBe(false);
    expect(isUtcDate(1700000000000)).toBe(true);
    expect(isUtcDate("1700000000000")).toBe(false);
  });
  test("string length limits are inclusive code points over well-formed strings", () => {
    const valid = createStrCheck(4);
    expect(valid("")).toBe(true);
    expect(valid("abcd")).toBe(true);
    expect(valid("abcde")).toBe(false);
    expect(valid("\u{1f600}".repeat(4))).toBe(true);
    expect(valid("\u{1f600}".repeat(5))).toBe(false);
    expect(valid("a\ud800")).toBe(false);
    expect(valid(123)).toBe(false);
  });
  test.each(["int", "float"])("%s validators reject nonfinite numbers and coercion", type => {
    const valid = createNumCheck(type);
    for (const value of [NaN, Infinity, -Infinity, "1", null]) expect(valid(value)).toBe(false);
    expect(valid(-1)).toBe(true);
    expect(valid(1.5)).toBe(type === "float");
    expect(createNumCheck(type, true)(-1)).toBe(false);
    expect(createNumCheck(type, true)(0)).toBe(true);
  });
  test("unrestricted numbers accept ordinary negative and fractional values", () => {
    expect(createNumCheck("none")(-1.5)).toBe(true);
    expect(createNumCheck("none")("1.5")).toBe(false);
  });
});

describe("container validators", () => {
  test.each([
    ["string", "hello", 3], ["boolean", false, "false"], ["number", 1.5, "1"],
    ["integer", -2, 1.5], ["int-pos", 0, -1]
  ])("validates every %s member in arrays and objects", (type, good, bad) => {
    expect(createObjCheck("array", type)([good])).toBe(true);
    expect(createObjCheck("array", type)([good, bad])).toBe(false);
    expect(createObjCheck("object", type)({first: good})).toBe(true);
    expect(createObjCheck("object", type)({first: good, second: bad})).toBe(false);
  });
  test("permits empty collections and leaves processing caps to documents", () => {
    const valid = createObjCheck("array", "number");
    expect(valid([])).toBe(true);
    expect(valid(Array(200).fill(1))).toBe(true);
    expect(valid(Array(200 + 1).fill(1))).toBe(true);
    const validObject = createObjCheck("object", "number");
    expect(validObject({})).toBe(true);
    expect(validObject({["a".repeat(64)]: 1})).toBe(true);
    expect(validObject({["a".repeat(64 + 1)]: 1})).toBe(true);
    expect(validObject(Object.fromEntries(Array.from({length: 200}, (_, i) => [`key${i}`, i])))).toBe(true);
    expect(validObject(Object.fromEntries(Array.from({length: 200 + 1}, (_, i) => [`key${i}`, i])))).toBe(true);
    expect(createObjCheck("unknown", "number")([1])).toBe(false);
    expect(() => createObjCheck("array", "unknown")([1])).toThrow(/internal\.collection\.member-type/);
  });
  test("integer arrays allow zero and duplicates but reject negative or fractional entries", () => {
    expect(isIntArray([0, 1, 1])).toBe(true);
    for (const value of [undefined, [], [-1], [1.5], ["1"]]) expect(isIntArray(value)).toBe(false);
    expect(isStrArray(["hello"])).toBe(true);
    expect(isStrArray(["hello", 1])).toBe(false);
  });
});
