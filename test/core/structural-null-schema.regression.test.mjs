// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import Ajv from "ajv";
import {afterEach, expect, test} from "vitest";
import {RuneTree, createInfoJD, RUNETREE_SCHEMA} from "../../src/internal.ts";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import documentSchema from "../../src/schema/runetree-schema.json";

const ajv = new Ajv({allErrors: true, coerceTypes: false, useDefaults: false,
  removeAdditional: false, logger: false});
const validateDescription = ajv.compile(descriptionSchema);
const validateDocument = ajv.compile(documentSchema);

const fresh = () => ({
  $id: RUNETREE_SCHEMA[0],
  rtInfo: createInfoJD("null-policy.rtj"),
  runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
    rtInfo: createInfoJD("null_policy_description"),
    fields: [],
    runes: [{id: 1, name: "folder"}]
  },
  data: [{rune: 1, stave: "catalog"}]
});

const cases = [
  ...["extendIds", "parentIds", "childIds", "fields"].map(key =>
    [key, ["runeSet", "runes", 0], key, []]),
  ["props", ["runeSet", "runes", 0], "props", {}],
  ["dataInfo", ["runeSet", "runes", 0], "dataInfo", false],
  ["branches", ["data", 0], "branches", []],
  ["record sdInfo", ["data", 0], "rtInfo", null]
];
const at = (value, path) => path.reduce((node, key) => node[key], value);

test.each(cases)("%s: schema and runtime reject explicit null without mutating input",
  (_label, path, key) => {
    const input = fresh();
    at(input, path)[key] = null;
    const before = structuredClone(input);
    expect(validateDocument(input)).toBe(false);
    expect(validateDocument.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({keyword: "type"})
    ]));
    if (path[0] === "runeSet") {
      expect(validateDescription(input.runeSet)).toBe(false);
      expect(() => new RuneTree(input.runeSet)).toThrow();
    }
    expect(() => new RuneTree(input)).toThrow();
    expect(input).toEqual(before);
  });

test("omitted optional structure validates, constructs, and round-trips", () => {
  const input = fresh();
  expect(validateDocument(input)).toBe(true);
  expect(validateDescription(input.runeSet)).toBe(true);
  const exported = new RuneTree(input)[STORAGE_SNAPSHOT]();
  expect(validateDocument(exported)).toBe(true);
  const serialized = JSON.parse(JSON.stringify(exported));
  expect(new RuneTree(serialized)[STORAGE_SNAPSHOT]()).toEqual(exported);
});

test.each(cases.slice(0, -1))("%s retains acceptance of typed empty/false input",
  (_label, path, key, value) => {
    const input = fresh();
    at(input, path)[key] = structuredClone(value);
    expect(validateDocument(input)).toBe(true);
    expect(validateDescription(input.runeSet)).toBe(true);
    const exported = new RuneTree(input)[STORAGE_SNAPSHOT]();
    expect(validateDocument(exported)).toBe(true);
    expect(exported.data).toEqual(input.data.map(({branches, ...record}) => record));
  });



test("valid record metadata remains accepted and preserved", () => {
  const input = fresh();
  input.runeSet.runes[0].dataInfo = true;
  input.data[0].rtInfo = createInfoJD("catalog", true);
  expect(validateDocument(input)).toBe(true);
  const exported = new RuneTree(input)[STORAGE_SNAPSHOT]();
  expect(exported.data[0].rtInfo).toEqual(input.data[0].rtInfo);
  expect(new RuneTree(JSON.parse(JSON.stringify(exported)))[STORAGE_SNAPSHOT]()).toEqual(exported);
});

test("default insertion cannot introduce null structural placeholders", () => {
  const consumer = new Ajv({useDefaults: true, logger: false});
  consumer.addSchema(descriptionSchema);
  const validate = consumer.compile(documentSchema);
  const input = fresh();
  expect(validate(input)).toBe(true);
  for (const [, path, key] of cases) {
    expect(at(input, path)[key]).not.toBe(null);
  }
  expect(() => new RuneTree(input)).not.toThrow();
});
