// SPDX-License-Identifier: Apache-2.0
import {expect, test, vi} from "vitest";
import {RuneTree, RUNETREE_SCHEMA, RUNE_SET_SCHEMA, createInfoJD, tryCreatePortableRuneTree,
  tryParsePortableRuneTree} from "../../src/index.ts";
import {measureProcessing, DEFAULT_PROCESSING_LIMITS} from "../../src/io/processing-limits.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";

function document(value = "a", type = "str") {
  return {$id: RUNETREE_SCHEMA, rtInfo: createInfoJD("budget.rtj"), runeSet: {
    $id: RUNE_SET_SCHEMA, rtInfo: createInfoJD("budget_boundaries"),
    fields: [{id: 2, key: "value", type}],
    runes: [{id: 1, name: "entry", fields: [2], parentIds: [0,1], childIds: [1]}]
  }, data: [{rune: 1, stave: "root", value}]};
}

test.each(["maxValueNodes", "maxTotalStringCodeUnits"])("%s accepts exact submitted totals and refuses one below", key => {
  // Include normalized defaults such as lang, which consume the final live-state budget.
  const input = new RuneTree(document("😀"))[STORAGE_SNAPSHOT](), usage = measureProcessing(input, DEFAULT_PROCESSING_LIMITS, "document");
  const total = key === "maxValueNodes" ? usage.nodes : usage.strings;
  for (const delta of [-1,0,1]) {
    const options = {limits: {[key]: total + delta}};
    const result = tryCreatePortableRuneTree(input, options);
    expect(result.ok, `${key}, delta=${delta}, ${result.error?.message}, ${result.error?.cause?.message}`).toBe(delta >= 0);
    expect(tryParsePortableRuneTree(JSON.stringify(input), options).ok).toBe(delta >= 0);
  }
  // Confirm these small fixtures exercise both aggregate counters, not a zero allowance.
  expect(usage.nodes).toBeGreaterThan(1);
  expect(usage.strings).toBeGreaterThan(2);
});

test.each(["maxRecords", "maxDepth"])("%s accepts below and at boundary and refuses growth atomically", key => {
  for (const count of [1,2,3]) {
    const input = document();
    if (key === "maxRecords") input.data = Array.from({length: count}, (_,i) => ({rune: 1, stave: `root_${i}`, value: "a"}));
    else {
      let tail = input.data[0];
      for (let i=1; i<count; i++) { tail.branches = [{rune: 1, stave: `child_${i}`, value: "a"}]; tail = tail.branches[0]; }
    }
    expect(tryCreatePortableRuneTree(input, {limits: {[key]: 2}}).ok).toBe(count <= 2);
  }
  const doc = new RuneTree(document(), {limits: {[key]: 1}});
  const before = doc.toRTJ(), root = doc.data[0], batches = [];
  doc.subscribe(batch => batches.push(batch));
  expect(root.addBranch({rune: 1, stave: "child", value: "a"}).ok).toBe(false);
  expect(doc.toRTJ()).toEqual(before);
  expect(doc.data[0]).toBe(root);
  expect(batches).toEqual([]);
});

test.each(["ary-num", "obj-num"])("%s collection policy covers below at and above plus atomic rejection", type => {
  const make = n => type.startsWith("ary") ? Array(n).fill(0) : Object.fromEntries(Array.from({length:n}, (_,i) => [`key_${i}`,0]));
  for (const size of [1,2,3]) expect(tryCreatePortableRuneTree(document(make(size), type),
    {limits: {maxCollectionEntries: 2}}).ok).toBe(size <= 2);
  const doc = new RuneTree(document(make(2), type), {limits: {maxCollectionEntries: 2}}), before = doc.toRTJ();
  expect(doc.data[0].setKey("value", make(3)).ok).toBe(false);
  expect(doc.toRTJ()).toEqual(before);
});

test("string policy uses UTF-16 units at both sides of a supplementary character boundary", () => {
  const doc = new RuneTree(document(), {limits: {maxStringCodeUnits: 128}});
  for (const size of [127,128,129]) {
    const value = "😀".repeat(63) + "a".repeat(size - 126), before = doc.toRTJ();
    expect(value.length).toBe(size);
    expect(tryCreatePortableRuneTree(document(value), {limits: {maxStringCodeUnits: 128}}).ok).toBe(size <= 128);
    expect(doc.data[0].setKey("value", value).ok).toBe(size <= 128);
    if (size > 128) expect(doc.toRTJ()).toEqual(before);
  }
});

test("raw byte policy counts UTF-8 bytes including BOM and refuses before JSON.parse", () => {
  const text = "\ufeff" + JSON.stringify(document("😀")), bytes = new TextEncoder().encode(text);
  expect(bytes.length).toBeGreaterThan(text.length);
  for (const input of [text, bytes]) for (const allowance of [bytes.length - 1, bytes.length, bytes.length + 1]) {
    expect(tryParsePortableRuneTree(input, {maxBytes: allowance}).ok).toBe(allowance >= bytes.length);
  }
  const parse = vi.spyOn(JSON, "parse");
  try {
    expect(tryParsePortableRuneTree(bytes, {maxBytes: bytes.length - 1}).ok).toBe(false);
    expect(parse).not.toHaveBeenCalled();
  } finally { parse.mockRestore(); }
});
