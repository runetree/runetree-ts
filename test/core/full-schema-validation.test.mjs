// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import Ajv from "ajv";
import {afterEach, expect, test} from "vitest";
import {RuneTree, createInfoJD} from "../../src/internal.ts";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import schema from "../../src/schema/runetree-schema.json";
import fixtureA from "../json/rtj/test-file-a.json";
import fixtureB from "../json/rtj/test-file-b.json";

// Validate the actual shipped draft-07 schema, without coercing, removing,
// or defaulting data. Ajv is a direct dev dependency, not an ESLint side effect.
const ajv = new Ajv({allErrors: true, coerceTypes: false, useDefaults: false,
  removeAdditional: false, logger: false});
ajv.addSchema(descriptionSchema);
const validate = ajv.compile(schema);
const fresh = () => structuredClone(fixtureA);
const at = (value, path) => path.reduce((node, key) => node[key], value);

function expectValid(value) {
  const before = structuredClone(value);
  expect(validate(value), ajv.errorsText(validate.errors, {separator: "\n"})).toBe(true);
  expect(value).toEqual(before);
}

function expectInvalid(value, keyword) {
  const before = structuredClone(value);
  expect(validate(value)).toBe(false);
  expect(validate.errors).toEqual(expect.arrayContaining([
    expect.objectContaining({keyword})
  ]));
  expect(value).toEqual(before);
}

test("the shipped schema satisfies its draft-07 meta-schema", () => {
  expect(ajv.validateSchema(schema), ajv.errorsText(ajv.errors)).toBe(true);
});

test.each([["A", fixtureA], ["B", fixtureB]])("complete fixture %s validates", (_name, fixture) => {
  expectValid(structuredClone(fixture));
});

test.each(["en", "fr"])("generated %s document, metadata, edits, and reload all validate", lang => {

  const input = fresh();
  for (const entity of input.runeSet.runes) entity.dataInfo = true;
  const doc = new RuneTree(input);
  expect(doc.setNameLang("schema-check.json", lang).ok).toBe(true);
  expect(doc.getBranch("/home/home_page1/article1").value.setKey("title", "Edited").ok).toBe(true);
  expect(doc.addBranch("/home", {rune: 2, stave: "new_page", title: "New"}).ok).toBe(true);
  expect(doc.deleteBranch("/home/home_page2").ok).toBe(true);
  const serialized = JSON.parse(JSON.stringify(doc[STORAGE_SNAPSHOT]()));
  expectValid(serialized);

  expectValid(new RuneTree(serialized)[STORAGE_SNAPSHOT]());
});

const containers = [
  ["root", [], ["$id", "runeSet", "rtInfo", "data"]],
  ["runeSet", ["runeSet"], ["rtInfo", "fields", "runes"]],
  ["document info", ["rtInfo"], ["name", "uniqId", "created", "modified"]],
  ["description info", ["runeSet", "rtInfo"], ["name", "uniqId", "created", "modified"]],
  ["item", ["runeSet", "fields", 0], ["id", "key", "type"]],
  ["entity", ["runeSet", "runes", 0], ["id", "name"]],
  ["root data", ["data", 0], ["rune", "stave"]],
  ["nested data", ["data", 0, "branches", 0, "branches", 0], ["rune", "stave"]]
];

for (const [name, path, required] of containers) {
  test.each(required)(`${name} rejects missing required %s`, key => {
    const value = fresh();
    delete at(value, path)[key];
    expectInvalid(value, "required");
  });
}

test.each(containers.slice(0, 6))("%s rejects unknown properties", (_name, path) => {
  const value = fresh();
  at(value, path).unexpected = true;
  expectInvalid(value, "additionalProperties");
});

test("data nodes permit application fields", () => {
  const value = fresh();
  value.data[0].application_field = {nested: [1, "two", false]};
  expectValid(value);
});

test.each([
  ["root data", [], "data", {}],
  ["document name", ["rtInfo"], "name", 42],
  ["document timestamp", ["rtInfo"], "modified", "1701390090598"],
  ["fractional timestamp", ["rtInfo"], "created", 1.5],
  ["items container", ["runeSet"], "fields", {}],
  ["graph container", ["runeSet"], "runes", {}],
  ["item type", ["runeSet", "fields", 0], "type", false],
  ["entity ID", ["runeSet", "runes", 0], "id", "1"],
  ["data ID", ["data", 0], "rune", 1.5],
  ["data key", ["data", 0], "stave", 42],
  ["children container", ["data", 0], "branches", {}],
  ["root language", [], "lang", 42],
  ["description language", ["runeSet"], "lang", 42],
  ["dataInfo switch", ["runeSet", "runes", 0], "dataInfo", "true"]
])("rejects invalid %s without coercion", (_name, path, key, invalid) => {
  const value = fresh();
  at(value, path)[key] = invalid;
  expectInvalid(value, "type");
});

for (const key of ["extendIds", "parentIds", "childIds", "fields"]) {
  test(`${key} rejects duplicates in a complete document`, () => {
    const value = fresh();
    value.runeSet.runes[0][key] = [1, 1];
    expectInvalid(value, "uniqueItems");
  });
  test(`${key} rejects non-integer members`, () => {
    const value = fresh();
    value.runeSet.runes[0][key] = ["1"];
    expectInvalid(value, "type");
  });
  test(`${key} accepts distinct integer members at the schema level`, () => {
    const value = fresh();
    value.runeSet.runes[0][key] = [1, 2];
    expectValid(value);
  });
}

test.each(["name", "uniqId", "created", "modified"])("deep node metadata requires %s", key => {
  const value = fresh(), node = value.data[0].branches[0].branches[0];
  node.rtInfo = createInfoJD(node.stave, true);
  delete node.rtInfo[key];
  expectInvalid(value, "required");
});

test("deep node metadata rejects unknown properties", () => {
  const value = fresh(), node = value.data[0].branches[0].branches[0];
  node.rtInfo = {...createInfoJD(node.stave, true), unexpected: true};
  expectInvalid(value, "additionalProperties");
});

test("deep node metadata rejects null", () => {
  const value = fresh();
  value.data[0].branches[0].branches[0].rtInfo = null;
  expectInvalid(value, "type");
});

test("schema validity alone does not establish entity-reference validity", () => {
  const value = fresh();
  value.data[0].rune = 63;
  expectValid(value);
  expect(() => new RuneTree(value)).toThrow();
});

test("schema validity alone does not enforce described application field types", () => {
  const value = fresh();
  value.data[0].title = 42;
  expectValid(value);
  expect(() => new RuneTree(value)).toThrow();
});
