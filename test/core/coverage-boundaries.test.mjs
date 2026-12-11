// SPDX-License-Identifier: Apache-2.0
import {expect, test, vi} from "vitest";
import {RuneTree, RUNETREE_SCHEMA, RUNE_SET_SCHEMA, createInfoJD, tryCreatePortableRuneTree,
  tryParsePortableRuneTree} from "../../src/index.ts";
import {getBuiltinValidator} from "../../src/core/builtin-types.ts";

function document(type, value, constraint) {
  return {$id: RUNETREE_SCHEMA, rtInfo: createInfoJD("boundaries.rtj"), runeSet: {
    $id: RUNE_SET_SCHEMA, rtInfo: createInfoJD("boundaries"),
    fields: [{id: 2, key: "value", type, required: true, ...(constraint ? {constraint} : {})}],
    runes: [{id: 1, name: "entry", fields: [2]}]
  }, data: [{rune: 1, stave: "root", value}]};
}

test.each([
  ["bool", [false, true], [0, 1, "false", null]],
  ["numb", [-Number.MAX_VALUE, -Number.MIN_VALUE, -0, 0, Number.MIN_VALUE, Number.MAX_VALUE, 1.5],
    [NaN, Infinity, -Infinity, "0", false, null]],
  ["str", ["", "é", "e\u0301", "😀", "\u0000"], [0, false, null, "\ud800", "\udc00", "a\ud800b"]]
])("%s intrinsic boundaries agree with public loading and atomic writes", (type, passing, failing) => {
  const doc = new RuneTree(document(type, passing[0])), node = doc.data[0];
  for (const value of passing) {
    expect(tryCreatePortableRuneTree(document(type, value)).ok).toBe(true);
    expect(node.setKey("value", value).ok).toBe(true);
    const output = doc.toRTJ();
    // JSON's documented numeric normalization removes the sign bit of zero.
    expect(tryParsePortableRuneTree(JSON.stringify(output)).unwrap().toRTJ()).toEqual(JSON.parse(JSON.stringify(output)));
  }
  const before = doc.toRTJ(), batches = [];
  doc.subscribe(batch => batches.push(batch));
  for (const value of failing) {
    expect(tryCreatePortableRuneTree(document(type, value)).ok).toBe(false);
    expect(node.setKey("value", value).ok).toBe(false);
    expect(node.updateKeys({value}).ok).toBe(false);
    expect(doc.toRTJ()).toEqual(before);
    expect(doc.data[0]).toBe(node);
  }
  expect(batches).toEqual([]);
});

test.each(["ary-safe-int", "obj-safe-int"])("%s covers both unsafe endpoints and constrained counts", type => {
  const make = entries => type.startsWith("ary") ? entries : Object.fromEntries(entries.map((v,i) => [`key_${i}`,v]));
  const min = type.startsWith("ary") ? "minItems" : "minProperties";
  const max = type.startsWith("ary") ? "maxItems" : "maxProperties";
  const minimum = Number.MIN_SAFE_INTEGER, maximum = Number.MAX_SAFE_INTEGER;
  const input = document(type, make([minimum, maximum]), {[min]: 2, [max]: 2});
  const doc = new RuneTree(input), before = doc.toRTJ();
  expect(tryCreatePortableRuneTree(before).unwrap().toRTJ()).toEqual(before);
  for (const entries of [[minimum - 1,0], [0,maximum + 1], [0,0.5], [0,NaN], [0], [0,1,2]]) {
    const candidate = structuredClone(input); candidate.data[0].value = make(entries);
    expect(tryCreatePortableRuneTree(candidate).ok).toBe(false);
    expect(doc.data[0].setKey("value", make(entries)).ok).toBe(false);
    expect(doc.toRTJ()).toEqual(before);
  }
  expect(doc.data[0].setKey("value", make([0, -0])).ok).toBe(true);
});

test("safe integer uniqueness composes with count and compares signed zero equally", () => {
  const doc = new RuneTree(document("ary-safe-int", [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
    {minItems: 2, maxItems: 2, uniqueItems: true}));
  const before = doc.toRTJ();
  for (const value of [[0,-0], [1,1], [1], [1,2,3]]) {
    expect(doc.data[0].setKey("value", value).ok).toBe(false);
    expect(doc.toRTJ()).toEqual(before);
  }
  expect(doc.data[0].setKey("value", [-1,1]).ok).toBe(true);
});

test.each([["vec2",2], ["vec3",3], ["vec4",4]])("%s rejects nonordinary component shapes without invoking accessors", (type, width) => {
  const valid = Array(width).fill(0), getter = vi.fn(() => 0), validator = getBuiltinValidator(type);
  const accessor = Object.defineProperty([...valid], width - 1, {enumerable: true, get: getter});
  const hidden = Object.defineProperty([...valid], 0, {enumerable: false});
  const decorated = Object.assign([...valid], {extra: 0});
  const symbol = Object.assign([...valid], {[Symbol("extra")]: 0});
  for (const value of [accessor, hidden, decorated, symbol, Array(width), new Float64Array(valid)]) {
    expect(validator.isValue(value)).toBe(false);
    expect(tryCreatePortableRuneTree(document(type, value)).ok).toBe(false);
  }
  expect(getter).not.toHaveBeenCalled();
  expect(validator.isValue(valid)).toBe(true);
});

test("public byte loader rejects malformed UTF-8 inside otherwise valid JSON", () => {
  const text = JSON.stringify(document("str", "marker"));
  const prefix = new TextEncoder().encode(text.slice(0, text.indexOf("marker")));
  const suffix = new TextEncoder().encode(text.slice(text.indexOf("marker") + "marker".length));
  for (const invalid of [[0xc0,0xaf], [0xed,0xa0,0x80], [0xf4,0x90,0x80,0x80], [0x80], [0xe2,0x82]]) {
    const bytes = new Uint8Array([...prefix, ...invalid, ...suffix]);
    expect(tryParsePortableRuneTree(bytes).ok).toBe(false);
  }
  expect(tryParsePortableRuneTree(new TextEncoder().encode(text)).ok).toBe(true);
});
