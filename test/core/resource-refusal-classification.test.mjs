// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test, vi} from "vitest";
import {RuneTree, tryCreateRuneTree, tryCreatePortableRuneTree, tryParsePortableRuneTree,
  tryValidatePortableRuneTree, tryLoadSchemaDocument, tryParseSchemaDocument,
  tryExtractSchemaDocument, tryInstantiateDataDocument, RAW_MAX_BYTES_CEILING} from "../../src/index.ts";
import {DEFAULT_PROCESSING_LIMITS as defaults, resolveProcessingLimits, measureProcessing,
  snapshotSubmitted} from "../../src/io/processing-limits.ts";
import fixture from "./minimal-document.fixture.json";

const fresh = () => structuredClone(fixture);
const schemaInput = () => ({...fresh(), data: []});
const schema = () => tryLoadSchemaDocument(schemaInput()).unwrap();
const readers = [
  options => tryCreatePortableRuneTree(fresh(), options),
  options => tryParsePortableRuneTree(JSON.stringify(fresh()), options),
  options => tryValidatePortableRuneTree(JSON.stringify(fresh()), options),
  options => tryLoadSchemaDocument(schemaInput(), options),
  options => tryParseSchemaDocument(JSON.stringify(schemaInput()), options),
  options => tryExtractSchemaDocument(fresh(), options),
  options => tryInstantiateDataDocument(schema(), fresh().data, options)
];
const parsers = [tryParsePortableRuneTree, tryValidatePortableRuneTree, tryParseSchemaDocument];
function thrown(fn) {
  try { fn(); } catch (error) { return error; }
  throw new Error("Expected rejection");
}
function expectCode(result, code) {
  expect(result.ok).toBe(false);
  expect(result.error.code).toBe(code);
}

test.each([null, [], {unknown: true}, {maxDepth: -1}, {maxRecords: 0.5}, {maxDepth: 63},
  {maxValueNodes: NaN}, {maxStringCodeUnits: Infinity}])("invalid limits %j are configuration errors", limits => {
  expect(thrown(() => resolveProcessingLimits(limits)).code).toBe("config_error");
  for (const read of readers) expectCode(read({limits}), "config_error");
  expectCode(tryCreateRuneTree(fresh(), {limits}), "config_error");
});

test.each([null, [], new Date(0), {unknown: true}])("invalid option objects %j are configuration errors", options => {
  for (const read of readers) expectCode(read(options), "config_error");
});

test.each([-1, 0.5, NaN, Infinity, null, "100", RAW_MAX_BYTES_CEILING + 1])(
  "invalid maxBytes %j is not a resource refusal", maxBytes => {
    for (const read of parsers) {
      const result = read(JSON.stringify(schemaInput()), {maxBytes});
      expectCode(result, "config_error");
      expect(result.error.context.rule).toBe("limit.max-bytes.range");
    }
  }
);

test("option getters are rejected without execution, including nested limits before raw budget derivation", () => {
  const getter = vi.fn(() => 1);
  const top = Object.defineProperty({}, "limits", {get: getter, enumerable: true});
  const nested = {limits: Object.defineProperty({}, "maxTotalStringCodeUnits", {get: getter, enumerable: true})};
  for (const read of readers) {
    expectCode(read(top), "config_error");
    expectCode(read(nested), "config_error");
  }
  expect(getter).not.toHaveBeenCalled();
});

test("small sparse arrays are malformed data in parsed records and submitted batches", () => {
  for (const data of [new Array(1), [{...fresh().data[0], branches: new Array(1)}]]) {
    const result = tryCreatePortableRuneTree({...fresh(), data});
    expectCode(result, "data_structure");
    expect(result.error.context.rule).toBe("value.collection.sparse");
  }
  for (const run of [() => measureProcessing(new Array(1), defaults),
    () => snapshotSubmitted({value: new Array(1)}, defaults)]) {
    expect(thrown(run)).toMatchObject({code: "data_structure", context: {rule: "value.collection.sparse"}});
  }
  expect(thrown(() => snapshotSubmitted([1], defaults))).toMatchObject({code: "data_structure"});
});

test("sparse field edits reject atomically without a processing refusal", () => {
  const input = fresh();
  input.runeSet.fields[0] = {id: 2, key: "title", type: "ary-str"};
  input.data[0].title = ["kept"];
  const tree = new RuneTree(input), before = tree.toRTJ(), events = [];
  tree.subscribe(batch => events.push(batch));
  const result = tree.data[0].updateKeys({title: new Array(1)});
  expect(result.ok).toBe(false);
  expect(result.error.code).not.toBe("processing_limit");
  expect(result.error.cause).toMatchObject({code: "data_structure", context: {rule: "value.collection.sparse"}});
  expect(tree.toRTJ()).toEqual(before);
  expect(events).toEqual([]);
});

test.each(["nodes", "collection"])("oversized arrays hit the %s budget before reflection or getters", budget => {
  const limits = {...defaults, ...(budget === "nodes" ? {maxValueNodes: 8} : {maxCollectionEntries: 8})};
  for (const submit of [false, true]) {
    const ownKeys = vi.fn(() => { throw new Error("Must not enumerate"); });
    const getValue = vi.fn(() => { throw new Error("Must not read array members"); });
    const array = new Array(100);
    Object.defineProperty(array, "0", {get: getValue, enumerable: true});
    const proxy = new Proxy(array, {ownKeys});
    const error = thrown(() => submit ? snapshotSubmitted({value: proxy}, limits) : measureProcessing(proxy, limits));
    expect(error.code).toBe("processing_limit");
    expect(ownKeys).not.toHaveBeenCalled();
    expect(getValue).not.toHaveBeenCalled();
  }
});

test("dense boundary arrays pass and real byte, record and node overruns remain resource refusals", () => {
  expect(measureProcessing([1, 2], {...defaults, maxValueNodes: 3, maxCollectionEntries: 2}).nodes).toBe(3);
  expect(snapshotSubmitted({value: [1, 2]}, {...defaults, maxValueNodes: 4, maxCollectionEntries: 2}).value).toEqual([1, 2]);
  expectCode(tryCreatePortableRuneTree(fresh(), {limits: {maxRecords: 0}}), "processing_limit");
  expectCode(tryCreatePortableRuneTree(fresh(), {limits: {maxValueNodes: 1}}), "processing_limit");
  for (const read of parsers) expectCode(read(JSON.stringify(schemaInput()), {maxBytes: 0}), "processing_limit");
});
