// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, expect, test} from "vitest";
import {RuneTree, tryCreateRuneTree} from "../../src/index.ts";
import { RUNE_SET_SCHEMA, RUNETREE_SCHEMA} from "../../src/internal.ts";
import schema from "../../src/schema/rune-set-schema.json";
import runeSetSchema from "../../src/schema/rune-set-schema.json";
import fixture from "../json/rtj/test-file-a.json";
import Ajv from "ajv";
import {createStubInfoJD} from "../../src/internal.ts";


test("description identifier matches the shipped schema", () => {
  expect(RUNE_SET_SCHEMA).toBe(runeSetSchema.$id);
});

test.each([false, true])("standalone description identified=%s normalizes to raw JD without changing input", identified => {
  const input = structuredClone(fixture.runeSet);
  if (identified) input.$id = RUNE_SET_SCHEMA;
  const before = structuredClone(input);
  const doc = new RuneTree(Object.freeze(input));
  expect(input).toEqual(before);
  expect(doc.runeSet[STORAGE_SNAPSHOT]()).toHaveProperty("$id", RUNE_SET_SCHEMA);
  const output = doc[STORAGE_SNAPSHOT]();
  expect(output.$id).toBe(RUNETREE_SCHEMA[0]);
  expect(output.runeSet).toHaveProperty("$id", RUNE_SET_SCHEMA);
  expect(output.data).toEqual([]);

  expect(new RuneTree(output)[STORAGE_SNAPSHOT]()).toEqual(output);

  expect(tryCreateRuneTree(input).ok).toBe(true);
});

test.each(["", "unknown", RUNETREE_SCHEMA[0], RUNE_SET_SCHEMA + "#", null, 42, false, {}, []])(
  "rejects invalid standalone description identifier %j", id => {
    const input = {...structuredClone(fixture.runeSet), $id: id};
    const before = structuredClone(input);
    expect(() => new RuneTree(input)).toThrow();
    expect(tryCreateRuneTree(input).ok).toBe(false);
    expect(input).toEqual(before);
  }
);

test("identified descriptions retain unknown-property validation", () => {
  const input = { ...structuredClone(fixture.runeSet), $id: RUNE_SET_SCHEMA, extra: true};
  expect(tryCreateRuneTree(input).ok).toBe(false);
});

test("embedded RuneSets accept the canonical schema identifier", () => {
  const input = structuredClone(fixture);
  input.runeSet.$id = RUNE_SET_SCHEMA;
  expect(tryCreateRuneTree(input).ok).toBe(true);
});

test("identified input normalizes to schema-valid independent description exports", () => {
  const input = { ...structuredClone(fixture.runeSet), $id: RUNE_SET_SCHEMA};
  const validate = new Ajv({logger: false}).compile(schema);
  expect(validate(input)).toBe(true);
  const doc = new RuneTree(input);
  const exported = doc.runeSet[STORAGE_SNAPSHOT]();
  expect(validate(exported)).toBe(true);
  expect(JSON.parse(JSON.stringify(doc.runeSet[STORAGE_SNAPSHOT]()))).toEqual(exported);
  exported.rtInfo.name = "changed_name";
  expect(doc.runeSet.rtInfo.name).toBe(input.rtInfo.name);

  const rebuilt = new RuneTree(JSON.parse(JSON.stringify(doc.runeSet[STORAGE_SNAPSHOT]())));
  expect(rebuilt.runeSet[STORAGE_SNAPSHOT]()).toEqual(doc.runeSet[STORAGE_SNAPSHOT]());
});

test.each([false, true])("normalization initializes placeholder metadata on a copy, identified=%s", identified => {
  const input = structuredClone(fixture.runeSet);
  input.rtInfo = createStubInfoJD("stub_description");
  if (identified) input.$id = RUNE_SET_SCHEMA;
  const before = structuredClone(input);
  const freeze = value => {
    if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value); }
  };
  freeze(input);
  const doc = new RuneTree(input);
  expect(input).toEqual(before);
  expect(doc.runeSet.rtInfo.uniqId).not.toBe(input.rtInfo.uniqId);
  expect(doc.rtInfo.name).toBe("stub_description.rtj");
  const exported = doc[STORAGE_SNAPSHOT]();

  expect(new RuneTree(exported)[STORAGE_SNAPSHOT]()).toEqual(exported);
});

test("an explicitly undefined identifier is rejected rather than treated as omitted", () => {
  expect(tryCreateRuneTree({...structuredClone(fixture.runeSet), $id: undefined}).ok).toBe(false);
});
