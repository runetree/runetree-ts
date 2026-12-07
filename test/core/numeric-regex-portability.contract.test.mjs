// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, expect, test} from "vitest";
import {numbers, strings, illFormedStrings} from "./portability-vectors.mjs";
import {compileConstraints} from "../../src/core/constraints.ts";
import {createStrCheck} from "../../src/core/field-types.ts";
import {RuneTree, isConstraintObj} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";


test("built-in string-member limits and constraints both count code points", () => {
  const value = "\u{1f600}".repeat(100);
  expect(compileConstraints({maxLength: 100})(value)).toBeUndefined();
  expect(createStrCheck(100)(value)).toBe(true);
  expect(createStrCheck(99)(value)).toBe(false);
});

test.each(illFormedStrings)("ill-formed string %j is rejected by storage", value => {
  const input = structuredClone(fixture);
  input.data[0].title = value;
  expect(() => new RuneTree(input)).toThrow();
  input.data[0].title = "valid";
  input.runeSet.fields[0].constraint = {enum: ["valid", value]};
  expect(() => new RuneTree(input)).toThrow();
});

test.each(numbers)("parsed numeric token %s obeys %j", (token, constraint, expected, passing) => {
  const value = JSON.parse(token);
  expect(Object.is(value, expected)).toBe(true);
  expect(compileConstraints(constraint)(value)).toBe(passing ? undefined : Object.keys(constraint)[0]);
});

function numericDocument(value) {
  const input = structuredClone(fixture);
  input.runeSet.fields[0].type = "numb";
  input.runeSet.fields[0].constraint = {multipleOf: 1};
  const walk = nodes => nodes.forEach(node => {node.title = value; walk(node.branches ?? []);});
  walk(input.data);
  return input;
}

test.each([Infinity, -Infinity, NaN, JSON.parse("1e400")])("nonfinite number %s fails the storage boundary", value => {
  expect(() => new RuneTree(numericDocument(value))).toThrow();
  expect(isConstraintObj({minimum: value})).toBe(false);
  expect(isConstraintObj({multipleOf: value})).toBe(false);
});

test("signed zero has numeric equality but no durable sign bit", () => {
  expect(compileConstraints({enum: [0], const: -0})(0)).toBeUndefined();
  expect(compileConstraints({const: 0})(false)).toBe("const");
  expect(compileConstraints({const: 0})("0")).toBe("const");
  const doc = new RuneTree(numericDocument(-0)), output = JSON.parse(JSON.stringify(doc[STORAGE_SNAPSHOT]()));
  expect(Object.is(output.data[0].title, 0)).toBe(true);
  expect(new RuneTree(output)[STORAGE_SNAPSHOT]()).toEqual(output);
  expect(compileConstraints({uniqueItems: true})([{a: [-0], b: true}, {b: true, a: [0]}])).toBe("uniqueItems");
});

test.each(strings)("decoded string %j counts %s code points without normalization", (value, length) => {
  expect(compileConstraints({minLength: length, maxLength: length})(value)).toBeUndefined();
  expect(compileConstraints({maxLength: length - 1})(value)).toBe("maxLength");
  expect(compileConstraints({const: "\u00e9"})("e\u0301")).toBe("const");
});




