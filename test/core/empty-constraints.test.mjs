// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import Ajv from "ajv";
import {RuneField, RuneSet, RuneTree, tryCreatePortableRuneTree,
  tryParsePortableRuneTree, tryLoadSchemaDocument} from "../../src/internal.ts";
import {isConstraintObj} from "../../src/core/restrict.ts";
import schema from "../../src/schema/rune-set-schema.json";
import documentSchema from "../../src/schema/runetree-schema.json";
import fixture from "../json/rtj/test-file-a.json";

const ajv = new Ajv({strict: false});
const validateSet = ajv.compile(schema);
const validateDocument = ajv.compile(documentSchema);
const types = schema.definitions.field.properties.type.enum;

test.each(types)("%s rejects empty constraints at definition and document boundaries", type => {
  const field = {id: 4, key: "checked", type, constraint: {}};
  const input = structuredClone(fixture);
  input.runeSet.fields.push(field); // Optional and unused declarations must also be checked.
  expect(isConstraintObj({}, type)).toBe(false);
  expect(() => new RuneField(field)).toThrow();
  expect(() => new RuneSet(input.runeSet)).toThrow();
  expect(() => new RuneTree(input)).toThrow();
  expect(validateSet(input.runeSet)).toBe(false);
  expect(validateDocument(input)).toBe(false);
  expect(tryCreatePortableRuneTree(input).ok).toBe(false);
  expect(tryParsePortableRuneTree(JSON.stringify(input)).ok).toBe(false);
  expect(tryLoadSchemaDocument({...input, data: []}).ok).toBe(false);

  delete field.constraint;
  if (type === "enum-int") field.constraint = {enum: [0]};
  expect(() => new RuneField(field)).not.toThrow();
  expect(validateSet(input.runeSet)).toBe(true);
  expect(validateDocument(input)).toBe(true);
  expect(tryCreatePortableRuneTree(input).ok).toBe(true);
  expect(tryLoadSchemaDocument({...input, data: []}).ok).toBe(true);
});

test.each([{}, Object.create(null), Object.freeze({})])("empty ordinary constraint containers are invalid", value => {
  expect(isConstraintObj(value)).toBe(false);
});

test.each([false, 0, ""])("nonempty falsy choice %j remains valid", value => {
  expect(isConstraintObj({const: value})).toBe(true);
});
