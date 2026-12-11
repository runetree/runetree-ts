// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {beforeEach, describe, expect, test, vi} from "vitest";
import * as api from "../../src/index.ts";
import {checkSchemaDocumentContract} from "../core/schema-document-vectors.mjs";
import {
  exportSchemaDocument,
  RuneTree,
  RuneTreeError,
  RuneTreeErrorCode,
  tryCreatePortableRuneTree,
  tryExtractSchemaDocument,
  tryInstantiateDataDocument,
  tryLoadSchemaDocument,
  tryParseSchemaDocument
} from "../../src/index.ts";

const TREE_ID = "https://schemas.runetree.dev/rtj/v1/runetree-schema.json",
  SET_ID = "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
  STAMP = 1800000000000;

function info(name, uniqId) {
  return {name, uniqId, created: STAMP, modified: STAMP};
}

function document(runes, data, fields) {
  return {
    $id: TREE_ID,
    rtInfo: info("catalog.rtj", "123e4567-e89b-42d3-a456-426614174000"),
    runeSet: {
      $id: SET_ID,
      rtInfo: info("catalog_description", "123e4567-e89b-42d3-a456-426614174001"),
      version: 1,
      fields: fields ?? [{id: 2, key: "title", type: "str", required: true,
        constraint: {minLength: 1, maxLength: 120}}],
      runes
    },
    data
  };
}

const folder = {id: 1, name: "folder", fields: [2], parentIds: [0]},
  requiredFolder = {...folder, minCount: 1},
  note = {id: 2, name: "note", fields: [2], parentIds: [0], minCount: 1},
  entry = {id: 2, name: "entry", fields: [2], parentIds: [1], minCount: 1},
  nestedParent = {id: 1, name: "folder", fields: [2], parentIds: [0], childIds: [2]},
  queue = {id: 1, name: "queue", parentIds: [0], childIds: [2], childKeys: "indexed"},
  queued = {id: 2, name: "entry", fields: [2], parentIds: [1]};

function optionalSchema() {
  return document([folder], []);
}
function requiredSchema() {
  return document([requiredFolder], []);
}
function record(rune, stave, title, branches) {
  const node = {rune, stave, title};
  if (branches) {
    node.branches = branches;
  }
  return node;
}

beforeEach(() => {
  vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));
});

function schemaError(result) {
  expect(result.ok).toBe(false);
  expect(result.error).toBeInstanceOf(RuneTreeError);
  return result.error;
}

describe("schema-only documents", () => {
  test("combines schema-only APIs with removed types, collection choices and processing limits", () => {
    checkSchemaDocumentContract(api, (condition, message) => expect(condition, message).toBe(true));
  });
  test("loads, exports and reopens an optional-root schema", () => {
    const input = optionalSchema(), before = structuredClone(input);
    const loaded = tryLoadSchemaDocument(input);
    expect(loaded.ok).toBe(true);
    expect(input).toEqual(before);
    expect(loaded.value.document.data).toEqual([]);
    expect(Object.isFrozen(loaded.value.document)).toBe(true);
    expect(loaded.value.runeSet.name).toBe("catalog_description");
    const exported = exportSchemaDocument(loaded.value);
    exported.rtInfo.name = "changed.rtj";
    expect(loaded.value.document.rtInfo.name).toBe("catalog.rtj");
    const reopened = tryParseSchemaDocument(JSON.stringify(exportSchemaDocument(loaded.value)));
    expect(reopened.ok).toBe(true);
    expect(reopened.value.document).toEqual(loaded.value.document);
    expect(tryCreatePortableRuneTree(structuredClone(input)).ok).toBe(true);
  });

  test.each(["text", "bytes"])("raw %s schema results stay canonical, deeply frozen and detached", mode => {
    const input = requiredSchema();
    input.lang = "fr-ca";
    input.runeSet.fields[0].constraint = {enum: ["One", "One", "Two"]};
    const text = JSON.stringify(input), bytes = new TextEncoder().encode(text);
    const expected = exportSchemaDocument(tryLoadSchemaDocument(input).unwrap());
    const schema = tryParseSchemaDocument(mode === "bytes" ? bytes : text).unwrap();
    bytes.fill(0);
    input.rtInfo.name = "caller changed";
    input.runeSet.fields[0].constraint.enum.push("Caller");
    expect(schema.document).toEqual(expected);
    expect(schema.document.lang).toBe("fr-CA");
    expect(schema.document.runeSet.fields[0].constraint.enum).toEqual(["One", "Two"]);
    expect(Object.isFrozen(schema.document)).toBe(true);
    expect(Object.isFrozen(schema.document.runeSet.fields[0].constraint.enum)).toBe(true);
    const exported = exportSchemaDocument(schema);
    exported.runeSet.fields[0].constraint.enum.push("Export changed");
    expect(schema.document).toEqual(expected);
    expect(tryParseSchemaDocument(JSON.stringify(expected)).unwrap().document).toEqual(expected);
    expect(tryCreatePortableRuneTree(expected).ok).toBe(false); // Required roots still apply in data mode.
  });

  test("accepts a required-root schema and still rejects it as instantiated data", () => {
    const input = requiredSchema(), before = structuredClone(input);
    const loaded = tryLoadSchemaDocument(input);
    expect(loaded.ok).toBe(true);
    expect(input).toEqual(before);
    const strict = tryCreatePortableRuneTree(structuredClone(input));
    expect(strict.ok).toBe(false);
    expect(schemaError(strict).code).toBe(RuneTreeErrorCode.INVALID_JD);
    const text = JSON.stringify(exportSchemaDocument(loaded.value));
    expect(tryParseSchemaDocument(text).ok).toBe(true);
    expect(tryParsePortableData(text).ok).toBe(false);
  });

  test("rejects missing, null, non-array and nonempty schema data without discarding records", () => {
    const nonempty = document([requiredFolder], [record(1, "catalog", "Mine")]);
    const records = nonempty.data, before = structuredClone(nonempty);
    const rejected = tryLoadSchemaDocument(nonempty);
    expect(schemaError(rejected).message).toBe("[runetree] schema.data.nonempty");
    expect(nonempty.data).toBe(records);
    expect(nonempty).toEqual(before);
    expect(tryLoadSchemaDocument(document([folder], null)).ok).toBe(false);
    expect(tryLoadSchemaDocument(document([folder], {})).ok).toBe(false);
    const missing = optionalSchema();
    delete missing.data;
    expect(tryLoadSchemaDocument(missing).ok).toBe(false);
    expect(tryParseSchemaDocument(JSON.stringify(nonempty)).ok).toBe(false);
    expect(tryParseSchemaDocument("{").ok).toBe(false);
  });

  test("rejects invalid definitions, references, constraints and metadata", () => {
    const dangling = document([{...folder, extendIds: [9]}], []);
    expect(tryLoadSchemaDocument(dangling).ok).toBe(false);
    const badType = document([folder], [], [{id: 2, key: "title", type: "string"}]);
    expect(schemaError(tryLoadSchemaDocument(badType)).code).toBe(RuneTreeErrorCode.INVALID_JD);
    const badConstraint = document([folder], [], [{id: 2, key: "title", type: "str", constraint: {minLength: "1"}}]);
    expect(tryLoadSchemaDocument(badConstraint).ok).toBe(false);
    for (const [type, constraint] of [
      ["vec2", {minItems: 2}],
      ["vec3", {uniqueItems: false}],
      ["vec4", {enum: [0]}],
      ["ary-str", {const: "red"}],
      ["obj-num", {const: 1}],
      ["ary-bool", {enum: [true]}],
      ["obj-bool", {enum: [false]}]
    ]) {
      expect(tryLoadSchemaDocument(document([requiredFolder], [], [
        {id: 2, key: "title", type: "str", required: true},
        {id: 3, key: "unused", type, constraint}
      ])).ok, `${type} ${JSON.stringify(constraint)}`).toBe(false);
    }
    expect(tryLoadSchemaDocument(document([requiredFolder], [], [
      {id: 2, key: "title", type: "str", required: true},
      {id: 3, key: "vec", type: "vec3"},
      {id: 4, key: "tags", type: "ary-str", constraint: {enum: ["red", "blue"]}}
    ])).ok).toBe(true);
    const badInfo = optionalSchema();
    badInfo.rtInfo.uniqId = "not-a-uuid";
    expect(tryLoadSchemaDocument(badInfo).ok).toBe(false);
    const populatedDangling = document([{...folder, fields: [9]}], [record(1, "catalog", "Mine")]);
    expect(tryLoadSchemaDocument(populatedDangling).ok).toBe(false);
    expect(populatedDangling.data).toHaveLength(1);
  });

  test("canonicalizes declaration defaults and preserves indexed children and document metadata", () => {
    const input = document([{...folder, minCount: 0, props: {label: "own"}}], []);
    input.runeSet.runes[0].parentIds = [0];
    const loaded = tryLoadSchemaDocument(input);
    expect(loaded.ok).toBe(true);
    const rune = loaded.value.document.runeSet.runes[0];
    expect(rune).not.toHaveProperty("minCount");
    expect(rune.props).toEqual({label: "own"});
    expect(rune).not.toHaveProperty("parentIds");
    expect(loaded.value.document.runeSet).not.toHaveProperty("lang");
    expect(loaded.value.document.rtInfo).toEqual(input.rtInfo);
    expect(loaded.value.document.runeSet.rtInfo).toEqual(input.runeSet.rtInfo);

    const indexed = document([queue, queued], []);
    const indexedSchema = tryLoadSchemaDocument(indexed);
    expect(indexedSchema.ok).toBe(true);
    expect(indexedSchema.value.document.runeSet.runes[0].childKeys).toBe("indexed");
    const populated = document([queue, queued], [{
      rune: 1, stave: "queue", branches: [{rune: 2, stave: "rtIdx0", title: "First"}]
    }]);
    expect(tryCreatePortableRuneTree(structuredClone(populated)).ok).toBe(true);
  });

  test("extracts a definition from a populated document without copying data or mutating the source", () => {
    const inherited = document([
      {id: 1, name: "base", props: {tone: "low"}},
      {id: 2, name: "leaf", extendIds: [1], props: {label: "leaf"}, parentIds: [0], fields: [2]}
    ], [record(2, "leaf", "Kept")]);
    const sourceData = inherited.data;
    const extracted = tryExtractSchemaDocument(inherited);
    expect(extracted.ok).toBe(true);
    expect(inherited.data).toBe(sourceData);
    expect(inherited.data[0].title).toBe("Kept");
    expect(extracted.value.document.data).toEqual([]);
    expect(extracted.value.document.runeSet.runes[1].extendIds).toEqual([1]);
    expect(extracted.value.document.runeSet.runes[1].props).toEqual({label: "leaf"});
    expect(extracted.value.document.runeSet.runes[0].props).toEqual({tone: "low"});
    expect(extracted.value.document.rtInfo.uniqId).toBe(inherited.rtInfo.uniqId);
    const reopened = tryLoadSchemaDocument(exportSchemaDocument(extracted.value));
    expect(reopened.ok).toBe(true);
    expect(reopened.value.document.runeSet.runes).toEqual(extracted.value.document.runeSet.runes);
  });

  test("extracts a required-root schema and rejects an incomplete populated document", () => {
    expect(tryExtractSchemaDocument(requiredSchema()).ok).toBe(true);
    const incomplete = document([nestedParent, entry], [record(1, "box", "Box")]);
    expect(tryExtractSchemaDocument(incomplete).ok).toBe(false);
    expect(incomplete.data).toHaveLength(1);
    const complete = document([nestedParent, entry], [record(1, "box", "Box", [record(2, "entry", "Leaf")])]);
    const extracted = tryExtractSchemaDocument(complete);
    expect(extracted.ok).toBe(true);
    expect(extracted.value.document.data).toEqual([]);
  });

  test("instantiates only a complete candidate and leaves the schema handle unchanged", () => {
    const loaded = tryLoadSchemaDocument(requiredSchema());
    expect(loaded.ok).toBe(true);
    const schema = loaded.value, before = exportSchemaDocument(schema);
    expect(tryInstantiateDataDocument(schema, []).ok).toBe(false);
    expect(tryInstantiateDataDocument(schema, [record(1, "catalog", "Mine")]).ok).toBe(true);
    const created = tryInstantiateDataDocument(schema, [record(1, "catalog", "Mine")]);
    expect(created.value).toBeInstanceOf(RuneTree);
    expect(created.value.data).toHaveLength(1);
    expect(exportSchemaDocument(schema)).toEqual(before);
    expect(tryInstantiateDataDocument(schema, [{rune: 1, stave: "catalog"}]).ok).toBe(false);
    expect(tryInstantiateDataDocument(schema, null).ok).toBe(false);

    const several = tryLoadSchemaDocument(document([requiredFolder, note], []));
    expect(several.ok).toBe(true);
    expect(tryInstantiateDataDocument(several.value, [record(1, "catalog", "Mine")]).ok).toBe(false);
    const both = tryInstantiateDataDocument(several.value, [record(1, "catalog", "Mine"), record(2, "note", "Note")]);
    expect(both.ok).toBe(true);

    const nested = tryLoadSchemaDocument(document([nestedParent, entry], []));
    expect(nested.ok).toBe(true);
    expect(tryInstantiateDataDocument(nested.value, [record(1, "box", "Box")]).ok).toBe(false);
    expect(tryInstantiateDataDocument(nested.value, [record(1, "box", "Box", [record(2, "entry", "Leaf")])]).ok).toBe(true);
  });

  test("enforces processing budgets on schema-only input", () => {
    const error = schemaError(tryLoadSchemaDocument(optionalSchema(), {limits: {maxTotalStringCodeUnits: 8}}));
    expect(error.code).toBe(RuneTreeErrorCode.PROCESSING_LIMIT);
    const parsed = schemaError(tryParseSchemaDocument(JSON.stringify(optionalSchema()), {maxBytes: 4}));
    expect(parsed.code).toBe(RuneTreeErrorCode.PROCESSING_LIMIT);
  });
});

function tryParsePortableData(text) {
  return tryCreatePortableRuneTree(JSON.parse(text));
}
