// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import Ajv from "ajv";
import {RuneSet, tryCreatePortableRuneTree, tryLoadSchemaDocument, exportSchemaDocument} from "../../src/index.ts";
import {RuneField} from "../../src/classes/rune-field.ts";
import {Rune} from "../../src/classes/rune.ts";
import {compileConstraints} from "../../src/core/constraints.ts";
import schema from "../../src/schema/rune-set-schema.json";
import documentSchema from "../../src/schema/runetree-schema.json";
import fixture from "./minimal-document.fixture.json";

const ajv = new Ajv({strict: false});
const validSet = ajv.compile(schema), validDocument = ajv.compile(documentSchema);
const fresh = () => structuredClone(fixture);
const withField = (type, constraint) => {
  const doc = fresh();
  doc.data = [];
  doc.runeSet.fields = [{id: 2, key: "value", type, constraint}];
  doc.runeSet.runes[0].fields = [2];
  return doc;
};

test.each(["fields", "entity"])("%s is an ordinary application name through schema, loading and export", key => {
  const doc = fresh();
  doc.runeSet.fields = [{id: 2, key, type: "str", required: true}];
  doc.runeSet.runes[0].fields = [2];
  doc.runeSet.runes[0].props = {[key]: false};
  doc.data = [{rune: 1, stave: "entry", [key]: "kept"}];
  expect(validDocument(doc)).toBe(true);
  const out = tryCreatePortableRuneTree(doc).unwrap().toRTJ();
  expect(out.data[0][key]).toBe("kept");
  expect(tryCreatePortableRuneTree(out).unwrap().toRTJ()).toEqual(out);
});

test.each(["toJSON", "$id", "rune", "stave", "branches", "rtInfo", "rtIdx", "rtRootBase"])(
  "unusable field key %s rejects before records exist", key => {
    const doc = withField("str", {minLength: 1});
    doc.runeSet.fields[0].key = key;
    expect(validSet(doc.runeSet)).toBe(false);
    expect(() => new RuneField(doc.runeSet.fields[0])).toThrow();
    expect(tryLoadSchemaDocument(doc).ok).toBe(false);
  }
);

test.each([1, 4294967296, Number.MAX_SAFE_INTEGER])("revision %s has the same domain across all layers", version => {
  const doc = fresh(); doc.runeSet.version = version;
  expect(validDocument(doc)).toBe(true);
  const out = tryCreatePortableRuneTree(doc).unwrap().toRTJ();
  expect(out.runeSet.version).toBe(version === 1 ? undefined : version);
  expect(tryCreatePortableRuneTree(out).unwrap().runeSet.version).toBe(version);
});

test.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])("invalid revision %s rejects", version => {
  const doc = fresh(); doc.runeSet.version = version;
  expect(validDocument(doc)).toBe(false);
  expect(tryCreatePortableRuneTree(doc).ok).toBe(false);
});

test.each([
  ["int32", {exclusiveMinimum: 0, exclusiveMaximum: 1}],
  ["uint32", {minimum: 0.2, maximum: 0.8}],
  ["hex", {minLength: 3, maxLength: 3}],
  ["base64url", {minLength: 1, maxLength: 1}],
  ["stave", {maxLength: 1}],
  ["ary-bool", {uniqueItems: true, minItems: 3}],
  ["ary-num", {enum: [1, 1], uniqueItems: true, minItems: 2}],
  ["str", {enum: ["yes", 1]}],
  ["str", {enum: ["x", "long"], minLength: 2}],
  ["str", {const: "yes", enum: ["yes", "no"]}],
  ["ary-num", {enum: ["bad"]}],
  ["obj-str", {enum: ["yes", 1]}]
])("%s rejects unusable declarations %j even when optional and unused", (type, constraint) => {
  const doc = withField(type, constraint), before = structuredClone(doc);
  expect(tryLoadSchemaDocument(doc).ok).toBe(false);
  expect(() => new RuneSet(doc.runeSet)).toThrow();
  expect(doc).toEqual(before);
});

test.each([
  [0.3, 0.1, true], [0.31, 0.1, false], [5e-324, 1, true],
  [1e-7, 1, true], [1e-7, 1e-7, false], [1e21, 1, false], [-1.5, 0.5, true]
])("adopted multipleOf pair %s / %s retains verdict %s", (value, divisor, passes) => {
  expect(compileConstraints({multipleOf: divisor})(value)).toBe(passes ? undefined : "multipleOf");
});

test("canonical exports omit no-ops, deduplicate enums and stabilize", () => {
  const doc = withField("ary-str", {minItems: 0, uniqueItems: false, enum: ["a", "a", "b"]});
  doc.lang = "EN"; doc.runeSet.lang = "en"; doc.runeSet.version = 1;
  Object.assign(doc.runeSet.runes[0], {parentIds: [], props: {}, dataInfo: false, minCount: 0});
  const out = exportSchemaDocument(tryLoadSchemaDocument(doc).unwrap());
  expect(out).not.toHaveProperty("lang");
  expect(out.runeSet).not.toHaveProperty("version");
  expect(out.runeSet).not.toHaveProperty("lang");
  expect(out.runeSet.runes[0]).toEqual({id: 1, name: "folder", fields: [2]});
  expect(out.runeSet.fields[0].constraint).toEqual({enum: ["a", "b"]});
  expect(exportSchemaDocument(tryLoadSchemaDocument(out).unwrap())).toEqual(out);
  expect(new Rune({id: 1, name: "entry", props: {}}).toRTJ()).not.toHaveProperty("props");
  expect(new RuneField({id: 2, key: "value", type: "str", constraint: {minLength: 0}}).toRTJ()).not.toHaveProperty("constraint");
});

test("expected-schema comparison accepts equivalent canonical constraints", () => {
  const doc = fresh();
  doc.runeSet.fields[0].constraint = {minLength: 0, enum: ["hello", "hello"]};
  doc.data[0].title = "hello";
  const expected = structuredClone(doc.runeSet);
  const out = tryCreatePortableRuneTree(doc).unwrap().toRTJ();
  expect(tryCreatePortableRuneTree(out, {expect: expected}).ok).toBe(true);
});

test("metadata schemas reject static representation errors without executing graph rules", () => {
  const doc = fresh();
  doc.rtInfo.uniqId = "00000000-0000-0000-0000-000000000000";
  expect(validDocument(doc)).toBe(false);
  doc.rtInfo = structuredClone(fixture.rtInfo);
  doc.runeSet.rtInfo.name = "x";
  expect(validDocument(doc)).toBe(false);
});
