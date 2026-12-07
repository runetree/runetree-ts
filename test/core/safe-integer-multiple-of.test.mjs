// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {compileConstraints} from "../../src/core/constraints.ts";

test.each([0, -1, NaN, Infinity])("rejects invalid divisor %s", divisor => {
  expect(() => compileConstraints({multipleOf: divisor})).toThrow(/constraint\.malformed/);
});

test.each([NaN, Infinity, -Infinity])("rejects nonfinite value %s", value => {
  expect(compileConstraints({multipleOf: 1})(value)).toBe("multipleOf");
});

test("keyword precedence and captured definitions remain stable", () => {
  const definition = {enum: [0], const: 2, minimum: 3, maximum: -3, exclusiveMinimum: 4,
    exclusiveMaximum: -4, multipleOf: 3};
  for (const keyword of ["enum", "const", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf"]) {
    expect(compileConstraints(definition)(1)).toBe(keyword);
    delete definition[keyword];
  }
  const input = {multipleOf: 2}, evaluate = compileConstraints(input);
  input.multipleOf = 3;
  expect(evaluate(2)).toBeUndefined();
  expect(evaluate(3)).toBe("multipleOf");
  expect(evaluate(undefined)).toBeUndefined();
  expect(evaluate(-0)).toBeUndefined();
});

// --- Scale-to-integer decimal multipleOf (unified RuneTree policy) ---

test.each([
  // Classic IEEE 754 trouble cases — all must pass with scale-to-integer
  [0.3, 0.1, true],
  [0.6, 0.2, true],
  [1.5, 0.5, true],
  [0.03, 0.01, true],
  [2.55, 0.05, true],

  // Non-multiples must still reject
  [0.7, 0.3, false],     // 7 % 3 = 1
  [0.4, 0.3, false],     // 4 % 3 = 1
  [1.0, 0.3, false],     // 10 % 3 = 1

  // Integer divisors with decimal values
  [6, 3, true],
  [7, 3, false],
  [0.5, 1, false],        // 0.5 is not a multiple of 1 — value not a safe integer

  // Negative values
  [-0.3, 0.1, true],
  [-0.6, 0.2, true],
  [-0.7, 0.3, false],

  // Edge: zero value
  [0, 0.1, true],
  [-0, 0.1, true],

  // Positive decimal divisors are now valid
  [0.25, 0.25, true],
  [0.75, 0.25, true],
  [0.1, 0.25, false],

  // Large safe integer still works
  [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, true],
  [-Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, true],
])("decimal multipleOf: %s / %s => %s", (value, divisor, expected) => {
  const evaluate = compileConstraints({multipleOf: divisor});
  expect(evaluate(value)).toBe(expected ? undefined : "multipleOf");
});

test("scale overflow rejects gracefully", () => {
  // A divisor with many decimal digits where scaling would exceed safe-integer range
  const evaluate = compileConstraints({multipleOf: 0.000000000000001});
  // 1e15 * 1e15 = 1e30, which exceeds 2^53 — should reject
  expect(evaluate(1)).toBe("multipleOf");
});

test("2^53 value with integer divisor still fails safe-integer guard", () => {
  const evaluate = compileConstraints({multipleOf: 1});
  expect(evaluate(2 ** 53)).toBe("multipleOf");
});
