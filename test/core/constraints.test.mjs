// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from "vitest";
import {compileConstraints} from "../../src/core/constraints.ts";
import {defineRuneSet} from "../../src/index.ts";

test.each([
  ["minimum", 1, [1, 2], [0]],
  ["maximum", 1, [0, 1], [2]],
  ["exclusiveMinimum", 1, [2], [0, 1]],
  ["exclusiveMaximum", 1, [0], [1, 2]],
  ["minLength", 1, ["a", "ab", "😀"], [""]],
  ["maxLength", 1, ["", "a", "😀"], ["ab", "😀a"]],
  ["minItems", 1, [[1], [1, 2]], [[]]],
  ["maxItems", 1, [[], [1]], [[1, 2]]],
  ["minProperties", 1, [{a: 1}, {a: 1, b: 2}], [{}]],
  ["maxProperties", 1, [{}, {a: 1}], [{a: 1, b: 2}]],
  ["uniqueItems", true, [[], [1], [1, "1", false]], [[1, 1]]],
  ["enum", [false, 0, ""], [false, 0, "", -0, [], {}, [0, false], {key: ""}], [true, "0", [true], {key: "bad"}]],
  ["const", false, [false], [0, "", true, [], {}]],
  ["multipleOf", 3, [0, -0, 6, -6], [1.5, 7, 2 ** 53]]
])("%s accepts boundaries and identifies failures", (keyword, rule, passing, failing) => {
  const evaluate = compileConstraints({[keyword]: rule});
  for (const value of passing) expect(evaluate(value)).toBeUndefined();
  for (const value of failing) expect(evaluate(value)).toBe(keyword);
});

test.each([undefined, {}])("empty definitions accept every supported value", definition => {
  const evaluate = compileConstraints(definition);
  for (const value of [undefined, false, 0, "", [], {}, {a: [1]}]) expect(evaluate(value)).toBeUndefined();
});

test("absence skips constraints and does not assign defaults", () => {
  expect(compileConstraints({const: "required", enum: ["other"], minLength: 100})(undefined)).toBeUndefined();
});

test("kind-specific rules do not reject other value kinds", () => {
  for (const [definition, values] of [
    [{minimum: 100, maximum: -100, multipleOf: 3}, [false, "", [], {}]],
    [{minLength: 100, maxLength: 0}, [false, 1, [], {}]],
    [{minItems: 100, maxItems: 0, uniqueItems: true}, [false, 1, "", {}]],
    [{minProperties: 100, maxProperties: 0}, [false, 1, "", []]]
  ]) {
    const evaluate = compileConstraints(definition);
    for (const value of values) expect(evaluate(value)).toBeUndefined();
  }
});

test("constraints compose and contradictory definitions remain unsatisfiable", () => {
  const evaluate = compileConstraints({enum: ["ab", "abc", "xx"], minLength: 2, maxLength: 2});
  expect(evaluate("ab")).toBeUndefined();
  expect(evaluate("abc")).toBe("maxLength");
  expect(evaluate("xx")).toBeUndefined();
  expect(evaluate("no")).toBe("enum");
  const impossible = compileConstraints({minimum: 2, maximum: 1});
  for (const value of [0, 1, 1.5, 2, 3]) expect(impossible(value)).toBeDefined();
  expect(compileConstraints({enum: [1], const: 2})(1)).toBe("const");
});

test("string length counts code points, without grapheme normalization", () => {
  const evaluate = compileConstraints({minLength: 1, maxLength: 1});
  expect(evaluate("😀")).toBeUndefined();
  expect(evaluate("é")).toBeUndefined();
  expect(evaluate("e\u0301")).toBe("maxLength");
  expect(evaluate("\ud800")).toBeUndefined();
});

test("compiled constraints are reusable and detached from definition changes", () => {
  const definition = {enum: ["a"]}, evaluate = compileConstraints(definition);
  definition.enum.push("b");
  for (let index = 0; index < 3; index++) expect(evaluate("a")).toBeUndefined();
  expect(evaluate("b")).toBe("enum");
});

test("uniqueItems compares nested JSON structurally and ignores object key order", () => {
  const evaluate = compileConstraints({uniqueItems: true});
  expect(evaluate([{a: [1, {b: false}], c: "x"}, {c: "x", a: [1, {b: false}]}])).toBe("uniqueItems");
  expect(evaluate([[1, 2], [2, 1]])).toBeUndefined();
  expect(evaluate([[1, 2], [1, 2]])).toBe("uniqueItems");
  expect(evaluate([0, -0])).toBe("uniqueItems");
  expect(evaluate([{}, Object.create(null)])).toBe("uniqueItems");
  expect(evaluate([{"a,b": 1}, {a: "b:1"}])).toBeUndefined();
  expect(compileConstraints({uniqueItems: false})([1, 1])).toBeUndefined();
});

test.each([
  [10, 3, false], [12, 3, true], [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, true],
  [-Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, true], [2 ** 53, 1, false]
])("safe-integer multipleOf: %s / %s => %s", (value, divisor, passing) => {
  expect(compileConstraints({multipleOf: divisor})(value)).toBe(passing ? undefined : "multipleOf");
});

test.each([null, {multipleOf: 0}, {enum: [null]}, {unknown: true}])(
  "compiler rejects malformed definitions %j", definition => {
    expect(() => compileConstraints(definition)).toThrow(/constraint\.malformed/);
  }
);

test("evaluation leaves frozen values and definitions unchanged", () => {
  const value = Object.freeze([Object.freeze({b: 2, a: 1})]),
    definition = Object.freeze({minItems: 1, maxItems: 1, uniqueItems: true});
  expect(compileConstraints(definition)(value)).toBeUndefined();
  expect(value).toEqual([{b: 2, a: 1}]);
});

describe("constraint compatibility with field type", () => {
  test("rejects numeric constraints on string fields and string constraints on numeric fields in defineRuneSet", () => {
    expect(() => defineRuneSet("StrMinBad", [
      {Item: {fields: {label: {type: "str", constraint: {minimum: 5}}}}}
    ])).toThrow(/builder\.constraint\.type/);

    expect(() => defineRuneSet("NumLenBad", [
      {Item: {fields: {count: {type: "numb", constraint: {minLength: 3}}}}}
    ])).toThrow(/builder\.constraint\.type/);
  });
});

// Scientific notation with a decimal mantissa takes the scale policy's exponent path.
// Tiny divisors that round to zero must fail, rather than divide by zero or use an epsilon.
test('multipleOf rejects scientific fractional divisors rounded to zero by its scale policy', () => {
  const evaluate = compileConstraints({multipleOf: 1.5e-7});
  for (const value of [0, 1.5e-7, 3e-7, 1.5, -1.5e-7]) {
    expect(evaluate(value)).toBe('multipleOf');
  }
  expect(compileConstraints({multipleOf: 0.15})(0.3)).toBeUndefined();
});
