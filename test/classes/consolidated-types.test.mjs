// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, expect, test} from "vitest";
import {RuneTree, RuneFieldType} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";


function field(type, constraint) {
  const input = structuredClone(fixture);
  input.runeSet.fields.push({id: 4, key: "checked", type, ...(constraint ? {constraint} : {})});
  input.runeSet.runes[0].fields.push(4);
  return new RuneTree(input).data[0];
}

test("consolidated strings accept long text and reject nonstrings", () => {
  const record = field(RuneFieldType.STRING);
  for (const value of ["", "a".repeat(1000), "😀".repeat(300)]) {
    expect(record.setKey("checked", value).ok).toBe(true);
    expect(record.getKey("checked").value).toBe(value);
  }
  expect(record.setKey("checked", 12).ok).toBe(false);
});

test.each([31, 63, 299])("string maxLength %s applies inclusive code-point boundaries", maxLength => {
  const record = field(RuneFieldType.STRING, {maxLength});
  expect(record.setKey("checked", "😀".repeat(maxLength)).ok).toBe(true);
  expect(record.setKey("checked", "a".repeat(maxLength + 1)).ok).toBe(false);
});

test("integer and UTC constraints replace removed numeric types", () => {
  const integer = field(RuneFieldType.NUMBER, {multipleOf: 1});
  for (const value of [-2, 0, 2]) expect(integer.setKey("checked", value).ok).toBe(true);
  expect(integer.setKey("checked", 1.5).ok).toBe(false);
  const timestamp = field(RuneFieldType.NUMBER, {
    multipleOf: 1, minimum: Number.MIN_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER
  });
  for (const value of [Number.MIN_SAFE_INTEGER, 1700000000000, Number.MAX_SAFE_INTEGER]) {
    expect(timestamp.setKey("checked", value).ok).toBe(true);
  }
  for (const value of [Number.MIN_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER + 1, 1.5]) {
    expect(timestamp.setKey("checked", value).ok).toBe(false);
  }
});
