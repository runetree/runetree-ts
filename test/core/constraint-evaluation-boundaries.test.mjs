// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {ESLint} from "eslint";
import tseslint from "typescript-eslint";
import {compileConstraints, compileFixedType} from "../../src/core/constraints.ts";
import {getBuiltinValidator} from "../../src/core/builtin-types.ts";

test.each([7, 8])("enum size %i preserves array short circuit and eager record enumeration", size => {
  const trace = [], evaluate = compileConstraints({enum: Array.from({length: size}, (_, i) => i)}),
    array = [99, 0], record = {
      get first() { trace.push("first"); return 99; },
      get last() { trace.push("last"); return 0; }
    };
  Object.defineProperty(array, "1", {get() { trace.push("array last"); return 0; }});
  expect(evaluate(array)).toBe("enum");
  expect(trace).toEqual([]);
  expect(evaluate(record)).toBe("enum");
  expect(trace).toEqual(["first", "last"]);
  expect(evaluate([-0, 0])).toBeUndefined();
  expect(evaluate([])).toBeUndefined();
  expect(evaluate({})).toBeUndefined();
});

test("first failure skips later family work and canonical uniqueness traversal", () => {
  const input = [1, 2];
  Object.defineProperty(input, "0", {get() { throw Error("must not traverse"); }});
  expect(compileConstraints({const: false, minItems: 3, uniqueItems: true})(input)).toBe("const");
  expect(compileConstraints({minItems: 3, uniqueItems: true})(input)).toBe("minItems");
  expect(compileConstraints({maxItems: 1, uniqueItems: true})(input)).toBe("maxItems");
  expect(compileConstraints({enum: [1], const: 2, minimum: 3})(0)).toBe("enum");
  expect(compileConstraints({enum: [1], const: 2, minimum: 3})(1)).toBe("const");
  expect(compileConstraints({minimum: 2, maximum: 0, exclusiveMinimum: 3, multipleOf: 2})(1)).toBe("minimum");
});

test("fixed integer fast paths compose remaining constraints and preserve validator identity checks", () => {
  for (const [type, constraint] of [
    ["uint32", {minimum: 2, maximum: 8, multipleOf: 3}],
    ["safe-int", {minimum: -3, maximum: 3, exclusiveMinimum: -3, const: 0}],
    ["enum-int", {enum: [-1, 0, 1], multipleOf: 2}],
    ["enum-int", {enum: [-2, 0, 5], maximum: 1}]
  ]) {
    const validator = getBuiltinValidator(type), check = compileFixedType(validator, constraint);
    expect(typeof check).toBe("function");
    const evaluate = compileConstraints(constraint);
    for (const value of [-4, -3, -2, -1, -0, 0.5, 1, 2, 3, 5, 8, 9, "0", false]) {
      expect(check(value)).toBe(validator.isValue(value) && evaluate(value) === undefined);
    }
    expect(compileFixedType({...validator, isValue: () => true}, constraint)).toBeUndefined();
  }
});

test("constraint evaluation and definition helpers meet unsuppressed complexity and length limits", async () => {
  const linter = new ESLint({overrideConfigFile: true, allowInlineConfig: false, overrideConfig: [{
    files: ["**/*.ts"], languageOptions: {parser: tseslint.parser}, rules: {
      complexity: ["error", 20],
      "max-lines-per-function": ["error", {max: 50, skipBlankLines: true, skipComments: true}],
      "max-lines": ["error", {max: 500, skipBlankLines: true, skipComments: true}]
    }
  }]});
  const results = await linter.lintFiles(["src/core/constraints.ts", "src/core/restrict.ts"]);
  expect(results.flatMap(({filePath, messages}) => messages.map(message => ({filePath, ...message})))).toEqual([]);
});
