import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {DEFAULT_PROCESSING_LIMITS} from "../../src/io/processing-limits.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {readFileSync} from "node:fs";
import Ajv from "ajv";
import {afterEach, beforeEach, describe, expect, test, vi} from "vitest";
import {tryCreateRuneTree as createConvenientTree} from "../../src/index.ts";
import {RuneTree, RuneTreeError, RUNETREE_SCHEMA, UUID, createInfoJD, tryCreateRuneTree, tryCreatePortableRuneTree,
  tryParsePortableRuneTree} from "../../src/internal.ts";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import documentSchema from "../../src/schema/runetree-schema.json";

const source = readFileSync(new URL("./minimal-document.fixture.json", import.meta.url), "utf8"),
  complete = JSON.parse(source),
  fresh = () => structuredClone(complete),
  ajv = new Ajv({logger: false, coerceTypes: false, useDefaults: false, removeAdditional: false});
ajv.addSchema(descriptionSchema);
const schemaValid = ajv.compile(documentSchema);
beforeEach(() => {  vi.setSystemTime(new Date("2030-01-01T00:00:00Z")); });

function rejected(input) {
  const result = tryCreatePortableRuneTree(input);
  expect(result.ok).toBe(false);
  expect(result.error).toBeInstanceOf(RuneTreeError);
  expect(result).not.toHaveProperty("value");
  return result.error;
}

test("loads the exact specification example and normalized exports without changing caller input", () => {
  const input = fresh(), before = structuredClone(input), result = tryCreatePortableRuneTree(input);
  expect(result.ok).toBe(true); expect(result.value).toBeInstanceOf(RuneTree);
  expect(input).toEqual(before);
  const output = result.value[STORAGE_SNAPSHOT]();
  expect(schemaValid(output)).toBe(true); expect(output.data).toEqual(input.data);
   vi.setSystemTime(new Date("2031-01-01T00:00:00Z"));
  expect(tryCreatePortableRuneTree(JSON.parse(JSON.stringify(output))).value[STORAGE_SNAPSHOT]()).toEqual(output);
});

test("accepts valid non-normalized defaults and empty collections; requires tracked record metadata", () => {
  const input = fresh(); input.lang = "EN"; input.runeSet.lang = "";
  Object.assign(input.runeSet.runes[0], { dataInfo: true, props: {}, childIds: []});
  input.data[0].branches = [];
  // Readers never generate record metadata: a tracked record without rtInfo is not a valid stored file.
  expect(rejected(structuredClone(input)).context.path).toEqual(["data", 0, "rtInfo"]);
  const info = createInfoJD(input.data[0].stave, true); input.data[0].rtInfo = info;
  const before = structuredClone(input), result = tryCreatePortableRuneTree(input);
  expect(result.ok).toBe(true); expect(input).toEqual(before);
  expect(result.value[STORAGE_SNAPSHOT]().data[0].rtInfo).toEqual(info);
  expect(result.value[STORAGE_SNAPSHOT]().data[0]).not.toHaveProperty("branches");
  expect(result.value[STORAGE_SNAPSHOT]().lang).toBe("en"); // The document always exports its language.
  input.data = []; expect(tryCreatePortableRuneTree(input).ok).toBe(true);
});

test("accepts unsorted definitions/references while preserving actual record and value-array order", () => {
  const input = fresh(); input.runeSet.fields.push({id: 3, key: "values", type: "ary-num"});
  input.runeSet.fields.reverse(); input.runeSet.runes[0].fields = [3, 2];
  input.data = [{rune: 1, stave: "second", title: "Second", values: [2, 1]},
    {rune: 1, stave: "first", title: "First", values: [1, 2]}];
  const result = tryCreatePortableRuneTree(input);
  expect(result.ok).toBe(true); expect(result.value[STORAGE_SNAPSHOT]().data).toEqual(input.data);
  expect(result.value[STORAGE_SNAPSHOT]().runeSet.fields.map(item => item.id)).toEqual([2, 3]);
});

test("rejects Item type aliases in both document constructors", () => {
  const input = fresh();
  input.runeSet.fields[0].type = "string";
  rejected(input);
  expect(tryCreateRuneTree(input).ok).toBe(false);
});

const conveniences = [
  ["missing data", value => {delete value.data;}],
  ["local schema identifier", value => {value.$id = "../src/schema/runetree-schema.json";}],
  ["nil document UUID", value => {value.rtInfo.uniqId = UUID.GetEmpty();}],
  ["nil Description UUID", value => {value.runeSet.rtInfo.uniqId = UUID.GetEmpty();}],
  ["nil root record UUID", value => {value.data[0].rtInfo = {...value.rtInfo, name: "catalog", uniqId: UUID.GetEmpty(true)};}]
];
test.each(conveniences)("rejects constructor convenience: %s", (_name, change) => {
  const input = fresh(); change(input); const before = structuredClone(input);
  rejected(input); expect(input).toEqual(before);
  expect(tryCreateRuneTree(structuredClone(input)).ok).toBe(_name !== "local schema identifier");
});

test.each([false, true])("rejects nested nil metadata even with dataInfo=%s", dataInfo => {
  const input = fresh(); input.runeSet.runes[0].childIds = [1];
  input.runeSet.runes[0].parentIds = [0, 1]; input.runeSet.runes[0].dataInfo = dataInfo;
  input.data[0].rtInfo = createInfoJD(input.data[0].stave, true);
  input.data[0].branches = [{rune: 1, stave: "nested", title: "Nested",
    rtInfo: {...input.rtInfo, name: "nested", uniqId: UUID.GetEmpty(true)}}];
  expect(rejected(input).context.path).toEqual(["data", 0, "branches", 0, "rtInfo", "uniqId"]);
});

test("rejects standalone descriptions despite ordinary wrapping support", () => {
  const input = fresh().runeSet;
  rejected(input); expect(createConvenientTree(input).ok).toBe(true);
});

test.each(["fields", "parentIds", "childIds", "extendIds"])("rejects duplicate %s before deduplication", key => {
  const input = fresh(); input.data = [];
  input.runeSet.runes = [{id: 1, name: "folder", fields: [2], parentIds: [0], childIds: [2]},
    {id: 2, name: "leaf", extendIds: [1], parentIds: [1]}];
  const entity = input.runeSet.runes[key === "extendIds" ? 1 : 0];
  entity[key].push(entity[key][0]);
  expect(rejected(input).context.path.at(-1)).toBe(key);
  expect(tryCreateRuneTree(input).ok).toBe(true);
});

test.each([
  ["missing fields", value => {delete value.runeSet.fields;}],
  ["missing runes", value => {delete value.runeSet.runes;}],
  ["nonobject Description", value => {value.runeSet = [];}],
  ["nonobject Item", value => {value.runeSet.fields = [1];}],
  ["nonobject Entity", value => {value.runeSet.runes = [1];}],
  ["nonobject record", value => {value.data = [1];}],
  ["nonarray data", value => {value.data = {};}],
  ["nonarray children", value => {value.data[0].branches = {};}],
  ["nonarray references", value => {value.runeSet.runes[0].fields = 2;}],
  ["incorrect embedded RuneSet id", value => {value.runeSet.$id = RUNETREE_SCHEMA;}],
  ["unknown envelope field", value => {value.extra = 1;}],
  ["invalid limiter", value => {value.runeSet.fields[0].rule = "one_none";}],
  ["undeclared data field", value => {value.data[0].extra = 1;}],
  ["invalid required value", value => {value.data[0].title = "";}],
  ["unknown Entity", value => {value.data[0].rune = 2;}],
  ["invalid timestamp", value => {value.rtInfo.created = 8640000000000001;}],
  ["null structure", value => {value.data[0].branches = null;}]
])("rejects invalid complete-file input: %s", (_name, change) => {
  const input = fresh(); change(input); const before = structuredClone(input);
  rejected(input); expect(input).toEqual(before);
});

test.each([[DEFAULT_PROCESSING_LIMITS.maxDepth, true], [DEFAULT_PROCESSING_LIMITS.maxDepth+1, false]])("checks nested depth %s including supplied metadata before loading", (depth, passing) => {
  const input = fresh(); input.runeSet.runes[0].parentIds = [0, 1]; input.runeSet.runes[0].childIds = [1];
  let record = input.data[0];
  for (let index = 1; index < depth; index++) {
    record.branches = [{rune: 1, stave: "nested", title: "Nested"}]; record = record.branches[0];
  }
  expect(tryCreatePortableRuneTree(input).ok).toBe(passing);
});

test.each([null, undefined, "{}", [], 1, false, new Date(), {data: undefined}])("unknown input %j returns an error", value => {
  rejected(value);
});

test("rejects accessors and serialization hooks without calling them; catches cycles and revoked proxies", () => {
  const getter = vi.fn(() => fresh().data), hook = vi.fn(() => fresh()), input = fresh();
  Object.defineProperty(input, "data", {enumerable: true, get: getter}); rejected(input);
  expect(getter).not.toHaveBeenCalled(); rejected({...fresh(), toJSON: hook}); expect(hook).not.toHaveBeenCalled();
  const cycle = fresh(); cycle.self = cycle; rejected(cycle);
  const {proxy, revoke} = Proxy.revocable({}, {}); revoke(); rejected(proxy);
  expect(rejected(new Proxy(fresh(), {})).code).toBe("operation_failed"); // Proxies cannot be detached by structuredClone.
});

describe("tryParsePortableRuneTree", () => {
  test("parses and constructs document from valid JSON string", () => {
    const jsonStr = JSON.stringify(fresh());
    const result = tryParsePortableRuneTree(jsonStr);
    expect(result.ok).toBe(true);
    expect(result.value).toBeInstanceOf(RuneTree);
  });

  test("parses and constructs document from valid UTF-8 Uint8Array", () => {
    const bytes = Buffer.from(JSON.stringify(fresh()), "utf8");
    const result = tryParsePortableRuneTree(bytes);
    expect(result.ok).toBe(true);
    expect(result.value).toBeInstanceOf(RuneTree);
  });

  test("rejects malformed JSON syntax with json_conversion error", () => {
    const result = tryParsePortableRuneTree("{ invalid json");
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe("json_conversion");
  });

  test("rejects non-string non-Uint8Array input with invalid_jd error", () => {
    for (const invalid of [123, null, undefined, {}, []]) {
      const result = tryParsePortableRuneTree(invalid);
      expect(result.ok).toBe(false);
      expect(result.error.code).toBe("invalid_jd");
    }
  });

  test("rejects raw input exceeding maxBytes with processing_limit error", () => {
    const jsonStr = JSON.stringify(fresh());
    const result = tryParsePortableRuneTree(jsonStr, {maxBytes: 50});
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe("processing_limit");
    expect(result.error.message).toContain("limit.bytes");

    const bytes = Buffer.from(jsonStr, "utf8");
    const byteResult = tryParsePortableRuneTree(bytes, {maxBytes: 50});
    expect(byteResult.ok).toBe(false);
    expect(byteResult.error.code).toBe("processing_limit");
  });

  test("rejects invalid options or out-of-range maxBytes", () => {
    const jsonStr = JSON.stringify(fresh());
    expect(tryParsePortableRuneTree(jsonStr, {maxBytes: -1}).error.code).toBe("config_error");
    expect(tryParsePortableRuneTree(jsonStr, {unknownOpt: true}).error.code).toBe("config_error");
  });
});

test.each([
  ['field', 'fields', {id: 3, key: 'extra_field', type: 'str'}, 0],
  ['field', 'fields', {id: 3, key: 'extra_field', type: 'str'}, 1],
  ['rune', 'runes', {id: 2, name: 'extra_rune', parentIds: [0]}, 0]
])('reserved ID rejection isolates %s (%s, %j, ID %s)', (_kind, collection, declaration, reservedId) => {
  const input = fresh();
  input.runeSet[collection].push(declaration);
  // The declaration is otherwise loadable; only its ID changes in the negative control.
  expect(tryCreatePortableRuneTree(input).ok).toBe(true);
  declaration.id = reservedId;
  const before = structuredClone(input);
  rejected(input);
  expect(input).toEqual(before);
});
