// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import Ajv from "ajv";
import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {RuneTree, tryCreateRuneTree} from "../../src/index.ts";
import { RUNETREE_SCHEMA, RUNE_SET_SCHEMA,
  createInfoJD, createStubInfoJD, UUID} from "../../src/internal.ts";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import documentSchema from "../../src/schema/runetree-schema.json";

const now = Date.UTC(2030, 0, 1);
beforeEach(() => {  vi.setSystemTime(now); });
const ajv = new Ajv({logger: false, coerceTypes: false, useDefaults: false, removeAdditional: false});
const descriptionValid = ajv.compile(descriptionSchema);
const documentValid = ajv.compile(documentSchema);
const fresh = () => ({
  $id: RUNETREE_SCHEMA[0], rtInfo: createInfoJD("portable.rtj"),
  runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
    rtInfo: createInfoJD("portable_description"),
    fields: [
      {id: 2, key: "title", type: "str", required: true},
      {id: 3, key: "count", type: "numb"},
      {id: 4, key: "active", type: "bool"},
      {id: 5, key: "notes", type: "str"}
    ],
    runes: [{id: 1, name: "folder", fields: [2, 3, 4, 5], dataInfo: true}]
  },
  data: [{rune: 1, stave: "catalog", title: "Catalog", count: 0, active: false, notes: "",
    rtInfo: createInfoJD("catalog", true)}]
});

function stable(input) {
  const before = structuredClone(input);
  const first = new RuneTree(input)[STORAGE_SNAPSHOT]();
  expect(input).toEqual(before);
  expect(documentValid(first)).toBe(true);
  expect(descriptionValid(first.runeSet)).toBe(true);
  vi.setSystemTime(now + 60_000);
  // Each construction uses independent definitions when checking normalization.

  const second = new RuneTree(JSON.parse(JSON.stringify(first)))[STORAGE_SNAPSHOT]();
  expect(second).toEqual(first);
  expect(new RuneTree(second)[STORAGE_SNAPSHOT]()).toEqual(second);
  return first;
}

test("initialized portable records preserve supplied metadata, values, and order", () => {
  const input = fresh();
  input.data.push({...structuredClone(input.data[0]), stave: "another",
    rtInfo: createInfoJD("another", true)});
  const output = stable(input);
  expect(output.data).toEqual(input.data);
  expect(output.rtInfo).toEqual(input.rtInfo);
  expect(output.runeSet.rtInfo).toEqual(input.runeSet.rtInfo);
});

test("missing data is a constructor convenience, not a complete file", () => {
  const input = fresh(); delete input.data;
  expect(documentValid(input)).toBe(false);
  expect(stable(input).data).toEqual([]);
});

test.each([false, true])("raw/identified standalone runeSet construction (identified=%s)", identified => {
  const input = fresh().runeSet;
  if (identified) input.$id = RUNE_SET_SCHEMA;
  expect(documentValid(input)).toBe(false);
  expect(descriptionValid(input)).toBe(true);
  const output = stable(input);
  expect(output.data).toEqual([]);
  expect(output.$id).toBe(RUNETREE_SCHEMA[0]);
  expect(output.runeSet).toHaveProperty("$id", RUNE_SET_SCHEMA);
  expect(output.rtInfo.name).toBe("portable_description.rtj");
  expect(output.rtInfo.uniqId).not.toBe(UUID.GetEmpty());
});

test("local schema aliases are rejected instead of normalized",()=>{
  const input=fresh();input.$id='../src/schema/runetree-schema.json';
  expect(()=>new RuneTree(input)).toThrow();
});

test.each([["", "en"], ["EN", "en"], ["FR", "fr"], ["EN-us", "en-US"], ["zh-hant-tw", "zh-Hant-TW"],
  ["X-Private", "x-private"]])("language normalization is stable for %j", (lang, expected) => {
  const input = fresh(); input.lang = lang; input.runeSet.lang = lang;
  const output = stable(input);
  // Both exporters write the language, including the default, in BCP 47 conventional case.
  expect(output.lang).toBe(expected);
  expect(output.runeSet.lang).toBe(expected);
});

test("empty structure, none limiters, constraints, and generated definitions normalize explicitly", () => {
  const input = fresh();
  Object.assign(input.runeSet.runes[0], {
    parentIds: [0], childIds: [], extendIds: [], props: {},  dataInfo: false
  });
  input.runeSet.fields[1].required = false;
  input.runeSet.fields[1].constraint = {};
  input.data[0].branches = [];
  const output = stable(input);
  expect(output.runeSet.runes).toEqual([{id: 1, name: "folder", fields: [2, 3, 4, 5]}]);
  expect(output.runeSet.fields[1]).toEqual({id: 3, key: "count", type: "numb", constraint: {}});
  expect(output.runeSet.fields.map(item => item.id)).toEqual([2, 3, 4, 5]);
  expect(output.data[0]).not.toHaveProperty("branches");
  // dataInfo: false drops supplied record metadata instead of exporting it.
  expect(input.data[0].rtInfo).toBeDefined();
  expect(output.data[0]).not.toHaveProperty("rtInfo");
});

test("reference duplicates normalize only as a constructor convenience", () => {
  const input = fresh(); input.runeSet.runes[0].fields = [5, 2, 3, 2, 4];
  expect(documentValid(input)).toBe(false);
  expect(stable(input).runeSet.runes[0].fields).toEqual([2, 3, 4, 5]);
});

test("definition order normalizes by ID independently of record order", () => {
  const input = fresh();
  input.runeSet.fields.reverse();
  input.runeSet.runes.push({id: 2, name: "entry", fields: [2]});
  input.runeSet.runes.reverse();
  input.data.unshift({rune: 2, stave: "another", title: "First"});
  const output = stable(input);
  expect(output.runeSet.fields.map(item => item.id)).toEqual([2, 3, 4, 5]);
  expect(output.runeSet.runes.map(entity => entity.id)).toEqual([1, 2]);
  expect(output.data).toEqual(input.data);
});

test("complete document construction requires document metadata",()=>{
 const input=fresh();delete input.rtInfo;expect(()=>new RuneTree(input)).toThrow();
});

test("missing RuneSet metadata is rejected", () => {
  const input = fresh();
  delete input.runeSet.rtInfo;
  expect(documentValid(input)).toBe(false);
  expect(() => new RuneTree(input)).toThrow();
});

test("document and runeSet nil placeholders initialize identity and timestamps once", () => {
  const input = fresh();
  input.rtInfo = {...createStubInfoJD("portable.rtj"), created: now - 1000, modified: now - 500};
  input.runeSet.rtInfo = {...createStubInfoJD("portable_description"), created: now - 1000, modified: now - 500};
  const output = stable(input);
  for (const info of [output.rtInfo, output.runeSet.rtInfo]) {
    expect(info.uniqId).not.toBe(UUID.GetEmpty());
    expect(info.created).toBe(now); expect(info.modified).toBe(now);
  }
});

test("missing record metadata is generated once where dataInfo is true", () => {
  const input = fresh(); delete input.data[0].rtInfo;
  const output = stable(input);
  expect(output.data[0].rtInfo).toMatchObject({name: "catalog", created: now, modified: now});
  expect(UUID.isDataId(output.data[0].rtInfo.uniqId)).toBe(true);
  expect(output.data[0].rtInfo.uniqId).not.toBe(UUID.GetEmpty(true));
});

test("supplied nil record metadata initializes once and remains reload-stable", () => {
  const input = fresh(); input.data[0].rtInfo = createStubInfoJD("catalog", true);
  const output = stable(input);
  expect(output.data[0].rtInfo).toMatchObject({name: "catalog", created: now, modified: now});
  expect(UUID.isDataId(output.data[0].rtInfo.uniqId)).toBe(true);
  expect(output.data[0].rtInfo.uniqId).not.toBe(UUID.GetEmpty(true));
  expect(input.data[0].rtInfo.uniqId).toBe(UUID.GetEmpty(true));
});

test("inheritance export removes repeated Items/properties while retaining effective values", () => {
  const input = fresh();
  input.runeSet.runes[0].props = {editable: false, priority: 0};
  input.runeSet.runes.push({id: 2, name: "derived", extendIds: [1],
    fields: [2, 3, 4, 5], props: {editable: false, priority: 1}});
  const output = stable(input);
  expect(output.runeSet.runes[1]).toEqual({id: 2, name: "derived", extendIds: [1], props: {priority: 1}});
  const runeSet = new RuneTree(output).runeSet;
  const entity = runeSet.getRune(2);
  expect(entity.props).toEqual({editable: false, priority: 1});
  expect(runeSet.getFieldsByRune(2).map(item => item.id)).toEqual(expect.arrayContaining([2, 3, 4, 5]));
});

test("nested indexed order and generated keys are preserved rather than sorted by payload", () => {
  const input = fresh();
  Object.assign(input.runeSet.runes[0], {childIds: [2], childKeys: "indexed"});
  input.runeSet.runes.push({id: 2, name: "entry", parentIds: [1], fields: [2]});
  input.data[0].branches = [
    {rune: 2, stave: "rtIdx0", title: "Zulu"},
    {rune: 2, stave: "rtIdx1", title: "Alpha"}
  ];
  expect(stable(input).data).toEqual(input.data);
});
