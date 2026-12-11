// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import Ajv from "ajv";
import {afterEach, expect, test} from "vitest";
import {RuneTree, isConstraintObj} from "../../src/internal.ts";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import documentSchema from "../../src/schema/runetree-schema.json";
import fixture from "../json/rtj/test-file-a.json";

const ajv = new Ajv({allErrors: true, logger: false});
ajv.addSchema(descriptionSchema);
const validateDescription = ajv.getSchema(descriptionSchema.$id);
const validateDocument = ajv.compile(documentSchema);

const valid = [{minimum: -1, maximum: 1, exclusiveMinimum: -2, exclusiveMaximum: 2, multipleOf: 3},
  {minLength: 0, maxLength: Number.MAX_SAFE_INTEGER},
  {minItems: 0, maxItems: 200, uniqueItems: false}, {minProperties: 0, maxProperties: 200},
  {enum: [false], const: false}, {const: 0}, {const: ""},
  {enum: ["one"]}, {enum: Array(64).fill("same")}];
const invalid = [null, {}, [], {unknown: 1}, {minimum: "1"}, {maximum: null},
  {exclusiveMinimum: false}, {exclusiveMaximum: "1"}, {multipleOf: 0}, {multipleOf: -1},
  {uniqueItems: 1}, {enum: []}, {enum: Array(65).fill(0)}, {enum: Array(200).fill(0)},
  {enum: [null]}, {enum: [{}]}, {enum: [[]]}, {const: null}, {const: {}}, {const: []}];
for (const key of ["minLength", "maxLength", "minItems", "maxItems", "minProperties", "maxProperties"]) {
  invalid.push({[key]: -1}, {[key]: 0.5}, {[key]: Number.MAX_SAFE_INTEGER + 1});
}

test.each(valid)("schema and runtime accept constraint %j", constraint => {
  const input = structuredClone(fixture);
  const choice = constraint.const ?? constraint.enum?.[0];
  input.runeSet.fields[0].type = Object.keys(constraint).some(key => ['minItems','maxItems','uniqueItems'].includes(key)) ? 'ary-num'
    : Object.keys(constraint).some(key => ['minProperties','maxProperties'].includes(key)) ? 'obj-num'
    : choice !== undefined ? ({boolean:'bool',number:'numb',string:'str'})[typeof choice]
    : Object.hasOwn(constraint,'minimum') ? 'numb' : 'str';
  input.runeSet.fields[0].constraint = constraint;
  const before = structuredClone(input);
  expect(isConstraintObj(constraint)).toBe(true);
  expect(validateDescription(input.runeSet)).toBe(true);
  expect(validateDocument(input)).toBe(true);
  expect(input).toEqual(before);
});

test.each(invalid)("schema and runtime reject constraint %j", constraint => {
  const input = structuredClone(fixture);
  input.runeSet.fields[0].constraint = constraint;
  expect(isConstraintObj(constraint)).toBe(false);
  expect(validateDescription(input.runeSet)).toBe(false);
  expect(validateDocument(input)).toBe(false);
  expect(() => new RuneTree(input)).toThrow();
});

test("document constraints survive normalization, detached views, JSON export, and reload", () => {
  const input = structuredClone(fixture), constraint = {minLength: 0, enum: [""]};
  const walk = nodes => nodes.forEach(node => {
    node.title = "";
    walk(node.branches ?? []);
  });
  walk(input.data);
  input.runeSet.fields[0].constraint = structuredClone(constraint);
  const doc = new RuneTree(input), item = doc.runeSet.getField(2);
  expect(item.constraint).toEqual(constraint);
  input.runeSet.fields[0].constraint.enum.push("input change");
  item.constraint.enum.push("getter change");
  item[STORAGE_SNAPSHOT]().constraint.enum.push("export change");
  expect(item.constraint).toEqual(constraint);
  const exported = JSON.parse(JSON.stringify(doc[STORAGE_SNAPSHOT]()));
  expect(exported.runeSet.fields.find(value => value.id === 2).constraint).toEqual(constraint);
  expect(validateDocument(exported)).toBe(true);

  expect(new RuneTree(exported).runeSet.getField(2).constraint).toEqual(constraint);
});
