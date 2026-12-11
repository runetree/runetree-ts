// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import Ajv from "ajv";
import {afterEach, beforeEach, expect, test} from "vitest";
import {RuneTree, RUNETREE_SCHEMA, UUID, TIMESTAMP_MS_MAX, createInfoJD} from "../../src/internal.ts";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import documentSchema from "../../src/schema/runetree-schema.json";

const ajv = new Ajv({allErrors: true, logger: false, coerceTypes: false, useDefaults: false, removeAdditional: false});
const descriptionValid = ajv.compile(descriptionSchema);
const documentValid = ajv.compile(documentSchema);
const fresh = () => ({
  $id: RUNETREE_SCHEMA, rtInfo: createInfoJD("audit.rtj"),
  runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", rtInfo: createInfoJD("audit_description"), fields: [
    {id: 2, key: "title", type: "str"}, {id: 3, key: "count", type: "numb"}
  ], runes: [{id: 1, name: "folder", fields: [2, 3]}]},
  data: [{rune: 1, stave: "catalog", title: "Catalog", count: 1}]
});

// Expected outcomes are explicit: a difference is not automatically a defect.
// Labels correspond to the Stage 2 audit inventory; this is not a portable-file validator.
const cases = [
  ["representation: local schema ID rejected", x => { x.$id = "../src/schema/runetree-schema.json"; }, false, false],
  ["representation: unknown document schema ID", x => { x.$id = "unknown"; }, false, false],
  ["constructor convenience: missing data", x => { delete x.data; }, false, true],
  ["representation: type alias", x => { x.runeSet.fields[0].type = "string"; }, false, false],
  ["constructor convenience: duplicate Item references", x => { x.runeSet.runes[0].fields = [2, 2, 3]; }, false, true],
  ["constructor convenience: document nil UUID", x => { x.rtInfo.uniqId = UUID.GetEmpty(); }, false, true],
  ["constructor convenience: description nil UUID", x => { x.runeSet.rtInfo.uniqId = UUID.GetEmpty(); }, false, true],
  ["constructor convenience: record nil UUID", x => { x.data[0].rtInfo = {...createInfoJD("catalog", true), uniqId: UUID.GetEmpty(true)}; }, false, true],
  ["semantic-only: document UUID", x => { x.rtInfo.uniqId = "not-a-uuid"; }, false, false],
  ["semantic-only: description UUID", x => { x.runeSet.rtInfo.uniqId = "not-a-uuid"; }, false, false],
  ["semantic-only: record compact UUID", x => { x.data[0].rtInfo = {...createInfoJD("catalog", true), uniqId: UUID.GetEmpty()}; }, false, false],
  ["semantic-only: timestamp range", x => { x.rtInfo.created = -TIMESTAMP_MS_MAX - 1; }, false, false],
  ["semantic-only: safe timestamp range", x => { x.runeSet.rtInfo.modified = Number.MAX_SAFE_INTEGER + 1; }, false, false],
  ["representation: fractional timestamp", x => { x.rtInfo.modified += 0.5; }, false, false],
  ["display label without filename extension", x => { x.rtInfo.name = "display name"; }, true, true],
  ["semantic-only: description name", x => { x.runeSet.rtInfo.name = "bad"; }, false, false],
  ["semantic-only: Item key", x => { x.runeSet.fields[0].key = "x"; }, false, false],
  ["semantic-only: Entity key", x => { x.runeSet.runes[0].name = "bad-"; }, false, false],
  ["semantic-only: record key", x => { x.data[0].stave = "bad-"; }, false, false],
  ["representation: unknown Item type", x => { x.runeSet.fields[0].type = "unknown"; }, false, false],
  ["semantic-only: Item ID sequence", x => { x.runeSet.fields[1].id = 4; }, true, false],
  ["semantic-only: Entity reference", x => { x.data[0].rune = 63; }, true, false],
  ["semantic-only: Item reference", x => { x.runeSet.runes[0].fields = [2, 63]; }, true, false],
  ["semantic-only: inheritance cycle", x => { x.runeSet.runes[0].extendIds = [1]; }, true, false],
  ["semantic-only: Item constraint enforcement", x => { x.runeSet.fields[1].constraint = {maximum: 0}; }, true, false],
  ["semantic-only: stored Item type", x => { x.data[0].count = "1"; }, true, false],
  ["semantic-only: stored null", x => { x.data[0].title = null; }, true, false],
  ["semantic-only: undeclared field", x => { x.data[0].extra = true; }, true, false],
  ["representation: Entity property value", x => { x.runeSet.runes[0].props = {editable: null}; }, false, false],
  ["representation: null children", x => { x.data[0].branches = null; }, false, false],
  ["representation: unknown envelope property", x => { x.extra = true; }, false, false],
  ["representation: unknown metadata property", x => { x.rtInfo.extra = true; }, false, false],
  ["representation: unknown description property", x => { x.runeSet.extra = true; }, false, false],
  ["representation: unknown Item property", x => { x.runeSet.fields[0].extra = true; }, false, false],
  ["representation: unknown Entity property", x => { x.runeSet.runes[0].extra = true; }, false, false],
  ["representation: invalid dataInfo", x => { x.runeSet.runes[0].dataInfo = "true"; }, false, false],
  ["representation: invalid childIds container", x => { x.runeSet.runes[0].childIds = {}; }, false, false],
  ["representation: invalid sdProps container", x => { x.runeSet.runes[0].props = "invalid"; }, false, false]
];

test.each(cases)("%s", (_label, change, schemaAccepted, runtimeAccepted) => {
  const value = fresh(); change(value);
  const before = structuredClone(value);
  expect(documentValid(value)).toBe(schemaAccepted);
  // Description-only schema must agree with validation of the embedded object.
  const wrapper = fresh(); wrapper.runeSet = structuredClone(value.runeSet);
  expect(descriptionValid(value.runeSet)).toBe(documentValid(wrapper));
  if (runtimeAccepted) {
    const output = new RuneTree(value)[STORAGE_SNAPSHOT]();
    expect(documentValid(output)).toBe(true);
    expect(output.rtInfo.uniqId).not.toBe(UUID.GetEmpty());
    expect(output.runeSet.rtInfo.uniqId).not.toBe(UUID.GetEmpty());
    for (const node of output.data) if (node.rtInfo) expect(node.rtInfo.uniqId).not.toBe(UUID.GetEmpty(true));

    expect(new RuneTree(JSON.parse(JSON.stringify(output)))[STORAGE_SNAPSHOT]()).toEqual(output);
  } else expect(() => new RuneTree(value)).toThrow();
  expect(value).toEqual(before);
});
