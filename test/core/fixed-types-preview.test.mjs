import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {assertJD} from "../../src/core/class-checks.ts";
import {getBuiltinValidator} from "../../src/core/builtin-types.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import Ajv from "ajv";
import {afterEach, expect, test} from "vitest";
import {fixedTypeDescription, fixedTypeExamples} from "../../examples/fixed-types-preview.mjs";
import {resolveRuneSetRules, createInfoJD, RUNETREE_SCHEMA, RuneSet, RuneTree, RuneField, tryCreatePortableRuneTree} from "../../src/internal.ts";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import documentSchema from "../../src/schema/runetree-schema.json";

const ajv = new Ajv({logger: false}), validDescription = ajv.compile(descriptionSchema),
  validDocument = ajv.compile(documentSchema);


test.each(fixedTypeExamples)("$key preview matches equivalent constrained values", ({key, valid, invalid}) => {
  const preview = new RuneSet(fixedTypeDescription(createInfoJD, "preview")).getField(key).validator,
    current = new RuneSet(fixedTypeDescription(createInfoJD, "current")).getField(key).validator;
  for (const value of valid) {
    expect(preview.isValue(value)).toBe(true);
    expect(current.isValue(value)).toBe(true);
  }
  for (const value of invalid) {
    expect(preview.isValue(value)).toBe(false);
    expect(current.isValue(value)).toBe(false);
  }
});

test.each([
  ["uint32", 0, 0xffffffff],
  ["safe-int", Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]
])("%s default includes both endpoints and rejects adjacent values", (type, lower, upper) => {
  const validator = getBuiltinValidator(type);
  for (const value of [lower, upper, -0]) {
    expect(validator.isValue(value)).toBe(true);
  }
  for (const value of [lower - 1, upper + 1, 0.5, "0", Infinity]) {
    expect(validator.isValue(value)).toBe(false);
  }
});



test("enum-int requires integer choices at runtime and in both schema entry points", () => {
  const definition = fixedTypeDescription(createInfoJD, "preview"),
    input = { $id: RUNETREE_SCHEMA[0], rtInfo: createInfoJD("fixed.rtj"), runeSet: definition, data: []},
    item = definition.fields.find(({key}) => key === "kind");
  for (const constraint of [undefined, {}, {enum: []}, {enum: [1.5]}, {enum: ["1"]}, {enum: [true]}]) {
    item.constraint = constraint;
    expect(() => RuneField.assertJD(item)).toThrow();
    expect(validDescription(definition)).toBe(false);
    expect(validDocument(input)).toBe(false);
  }
  item.constraint = {enum: [-1, 0, 2]};
  expect(() => RuneField.assertJD(item)).not.toThrow();
  expect(validDescription(definition)).toBe(true);
  expect(validDocument(input)).toBe(true);
});

test("vectors reject decorated arrays and accessors without evaluating them", () => {
  const validator = new RuneSet(fixedTypeDescription(createInfoJD, "preview")).getField("position").validator,
    accessor = Object.defineProperty([1, 2, 3], 2, {get() { throw Error("must not read accessor"); }}),
    hidden = Object.defineProperty([1, 2, 3], 0, {enumerable: false});
  for (const value of [accessor, hidden, Object.assign([1, 2, 3], {extra: 4}),
    Object.assign([1, 2, 3], {[Symbol()]: 4}), new Float64Array([1, 2, 3])]) {
    expect(validator.isValue(value)).toBe(false);
  }
});

test("document reload and prepared normalization match current shape, presence rules and zero handling", () => {

  const definition = fixedTypeDescription(createInfoJD, "preview"),
    record = {rune: 1, stave: "arena_record", ...Object.fromEntries(
      fixedTypeExamples.filter(({key}) => key !== "event_code").map(({key, valid}) => [key, valid[0]]))},
    input = { $id: RUNETREE_SCHEMA[0], rtInfo: createInfoJD("fixed-preview.rtj"), runeSet: definition, data: [record]},
    doc = new RuneTree(input),
    current = resolveRuneSetRules(new RuneSet(fixedTypeDescription(createInfoJD, "current"))),
    rules = resolveRuneSetRules(doc.runeSet), byKey = new Map(rules.items.map(item => [item.key, item]));
  const currentByKey = new Map(current.items.map(item => [item.key, item]));
  for (const [key, value] of Object.entries(record)) {
    if (byKey.has(key)) {
      expect(rules.validator(byKey.get(key).id).isValue(value)).toBe(true);
      expect(current.validator(currentByKey.get(key).id).isValue(value)).toBe(true);
      expect(byKey.get(key).required).toBe(currentByKey.get(key).required);
    }
  }
  expect(Object.is(record.combat_count, -0)).toBe(true);
  expect(Object.is(record.position[1], -0)).toBe(true);
  expect(byKey.get("generation").required).toBe(true);
  expect(rules.validator(byKey.get("rotation").id).isValue([1, 2, 3])).toBe(false);
  expect(doc.getBranch("/arena_record").value.setKey("generation", undefined).ok).toBe(false);
  const json = JSON.parse(JSON.stringify(doc[STORAGE_SNAPSHOT]()));
  expect(new RuneTree(json)[STORAGE_SNAPSHOT]()).toEqual(json);
  expect(tryCreatePortableRuneTree(json).ok).toBe(true);
  const alias = structuredClone(input);
  for (const [index, type] of ["vector_3", "vec-4", "uint-32", "safe_integer", "int-enum", "enumint"].entries()) {
    alias.runeSet.fields[index].type = type;
  }
  expect(tryCreatePortableRuneTree(alias).ok).toBe(false);
  expect(() => new RuneTree(alias)).toThrow();
});
