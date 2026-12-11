// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import Ajv from "ajv";
import {createInfoJD, tryValidatePortableRuneTree, tryParsePortableRuneTree} from "../../src/index.ts";
import fixture from "./minimal-document.fixture.json";
import schema from "../../src/schema/runetree-schema.json";
import runeSetSchema from "../../src/schema/rune-set-schema.json";
const shape = new Ajv({strict: false}).addSchema(runeSetSchema).compile(schema);
const fresh = () => structuredClone(fixture);

test.each([
  ["field zero", d => {d.runeSet.fields[0].id = 0;}],
  ["field one", d => {d.runeSet.fields[0].id = 1;}],
  ["root rune declaration", d => {d.runeSet.runes[0].id = 0;}],
  ["record zero", d => {d.data[0].rune = 0;}],
  ["record beyond capacity", d => {d.data[0].rune = 64;}],
  ["reserved field key", d => {d.runeSet.fields[0].key = "stave";}],
  ["reserved rune name", d => {d.runeSet.runes[0].name = "rtIdx";}],
  ["incompatible scalar constraint", d => {d.runeSet.fields[0].constraint = {minimum: 1};}],
  ["vector constraint", d => {Object.assign(d.runeSet.fields[0], {type: "vec2", constraint: {uniqueItems: false}});}],
  ["missing integer choices", d => {d.runeSet.fields[0].type = "enum-int"; delete d.runeSet.fields[0].constraint;}],
  ["indexed rune without child types", d => {d.runeSet.runes[0].childKeys = "indexed";}],
  ["duplicate direct refs", d => {d.runeSet.runes[0].fields = [2, 2];}]
])("pre-check agrees with schema rejection for %s", (_name, change) => {
  const doc = fresh(); change(doc);
  const before = structuredClone(doc), text = JSON.stringify(doc);
  expect(shape(doc)).toBe(false);
  expect(tryValidatePortableRuneTree(text).ok).toBe(false);
  expect(tryParsePortableRuneTree(text).ok).toBe(false);
  expect(doc).toEqual(before);
});

test.each([
  ["nested object", d => {d.data[0].title = {aa: {bb: 1}};}],
  ["nested array", d => {d.data[0].title = [[1]];}],
  ["metadata equality", d => {d.data[0].rtInfo = createInfoJD("other", true);}],
  ["declaration contradiction", d => {d.runeSet.fields[0].constraint = {minLength: 5, maxLength: 2};}]
])("pre-check also rejects portable/declaration violation beyond static schema: %s", (_name, change) => {
  const doc = fresh(); change(doc);
  expect(tryValidatePortableRuneTree(JSON.stringify(doc)).ok).toBe(false);
});

test.each([
  ["field lookup", d => {d.runeSet.runes[0].fields = [9];}],
  ["stored field execution", d => {d.data[0].title = 45;}],
  ["record uniqueness", d => {d.data.push({...d.data[0]});}],
  ["required root counts", d => {d.runeSet.runes[0].minCount = 1; d.data = [];}]
])("pre-check explicitly leaves %s to full loading", (_name, change) => {
  const doc = fresh(); change(doc);
  const checked = tryValidatePortableRuneTree(JSON.stringify(doc));
  expect(checked.ok).toBe(true);
  expect(tryParsePortableRuneTree(JSON.stringify(doc)).ok).toBe(false);
});

test.each(["vec2", "ary-str", "obj-num"])("shallow valid %s values and implicit field references remain accepted", type => {
  const doc = fresh();
  doc.runeSet.fields[0] = {id: 2, key: "title", type};
  doc.runeSet.runes[0].fields = [2, 1, 0];
  doc.data[0].title = type === "vec2" ? [1, 2] : type === "ary-str" ? ["é", "😀"] : {"unicode 😀": 2};
  expect(shape(doc)).toBe(true);
  expect(tryValidatePortableRuneTree(JSON.stringify(doc)).ok).toBe(true);
  expect(tryParsePortableRuneTree(JSON.stringify(doc)).ok).toBe(true);
});
