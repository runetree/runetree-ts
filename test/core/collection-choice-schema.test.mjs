// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import Ajv from "ajv";
import schema from "../../src/schema/rune-set-schema.json";
import fixture from "../json/rtj/test-file-a.json";
import {AllowedFieldConstraints} from "../../src/core/constraints.ts";
import {isConstraintObj} from "../../src/core/restrict.ts";

const validate = new Ajv({strict: false}).compile(schema);
const cases = [
  ["ary-bool", false], ["obj-bool", false],
  ["vec2", false], ["vec3", false], ["vec4", false],
  ["ary-num", true], ["ary-str", true], ["ary-safe-int", true],
  ["obj-num", true], ["obj-str", true], ["obj-safe-int", true]
];

test.each(cases)("%s schema rejects const and restricts enum", (type, enumAllowed) => {
  const input = structuredClone(fixture.runeSet);
  input.fields.push({id: 4, key: "checked", type});
  const field = input.fields.at(-1);
  expect(validate(input)).toBe(true);
  field.constraint = {const: 1};
  expect(validate(input)).toBe(false);
  field.constraint = {enum: [type.endsWith("str") ? "one" : 1]};
  expect(validate(input)).toBe(enumAllowed);
});

test("scalar choice constraints remain allowed by the schema", () => {
  const input = structuredClone(fixture.runeSet);
  input.fields.push({id: 4, key: "checked", type: "bool", constraint: {enum: [true], const: true}});
  expect(validate(input)).toBe(true);
});

test.each(["vec2", "vec3", "vec4"])("%s rejects every constraint keyword in schema and typed definitions", type => {
  const input = structuredClone(fixture.runeSet);
  input.fields.push({id: 4, key: "checked", type, constraint: {}});
  expect(validate(input)).toBe(false);
  expect(isConstraintObj({}, type)).toBe(false);
  delete input.fields.at(-1).constraint;
  expect(validate(input)).toBe(true);
  for (const keyword of AllowedFieldConstraints) {
    const rule = keyword === "enum" ? [0] : keyword === "uniqueItems" ? false : 1;
    input.fields.at(-1).constraint = {[keyword]: rule};
    expect(validate(input), keyword).toBe(false);
    expect(isConstraintObj({[keyword]: rule}, type), keyword).toBe(false);
  }
});
