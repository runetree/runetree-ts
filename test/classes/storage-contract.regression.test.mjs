// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {INTERNAL_CHILDREN} from "../../src/core/internal.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {RuneTree, RuneTreeError, isRuneStoreValue} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";


function createDocument(convert = value => value) {
  const input = structuredClone(fixture);
  input.runeSet.fields.push({id: 4, key: "custom_value", type: "obj-str"});
  for (const entity of input.runeSet.runes) entity.fields.push(4);
  return new RuneTree(input);
}

const edits = [
  ["setKey", (doc, value) => doc.data[0].branches[0].setKey("custom_value", value)],
  ["updateKeys merge", (doc, value) => doc.data[0].branches[0].updateKeys({custom_value: value})],
  ["updateKeys overwrite", (doc, value) => doc.data[0].branches[0].updateKeys({title: "Changed", custom_value: value}, true)],
  ["updateChild", (doc, value) => doc.data[0].updateBranch("home_page1", {stave: "home_page1", rune: 2, custom_value: value})],
  ["document updateBranch", (doc, value) => doc.updateBranch("/home/home_page1", {stave: "home_page1", rune: 2, custom_value: value})]
];

function cyclicArray() { const value = []; value.push(value); return value; }
const invalidValues = [
  ["Infinity", () => Infinity], ["NaN", () => NaN],
  ["null member", () => ({entry: null})],
  ["undefined member", () => ({entry: undefined})],
  ["sparse array", () => Array(2)], ["cyclic array", cyclicArray]
];

for (const [operation, edit] of edits) {
  test.each(invalidValues)(`${operation} preserves an already populated field when rejecting %s`, (_name, makeValue) => {
    const doc = createDocument(), target = doc.data[0][INTERNAL_CHILDREN][0];
    const original = {entries: "keep"};
    expect(target.setKey("custom_value", original).ok).toBe(true);
    // An overwrite must also preserve unrelated optional fields on failure.
    expect(target.setKey("htmlText", "Keep this content").ok).toBe(true);
    const before = doc[STORAGE_SNAPSHOT]();
    vi.advanceTimersByTime(1000);
    let result;
    expect(() => { result = edit(doc, makeValue()); }).not.toThrow();
    expect.soft(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBeInstanceOf(RuneTreeError);
    expect.soft(target.data).toHaveProperty("custom_value", original);
    expect.soft(target.getKey("custom_value")).toEqual({ok: true, value: original});
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  });

  test(`${operation} still permits intentional deletion of a populated optional field`, () => {
    const doc = createDocument(), target = doc.data[0][INTERNAL_CHILDREN][0];
    expect(target.setKey("custom_value", {entry: "Remove explicitly"}).ok).toBe(true);
    expect(edit(doc, undefined).ok).toBe(true);
    expect(target.data).not.toHaveProperty("custom_value");
  });

  test.each(invalidValues)(`${operation} rejects %s atomically`, (_name, makeValue) => {
    const doc = createDocument(), before = doc[STORAGE_SNAPSHOT]();
    vi.advanceTimersByTime(1000);
    let result;
    expect(() => { result = edit(doc, makeValue()); }).not.toThrow();
    expect.soft(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBeInstanceOf(RuneTreeError);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  });

  test(`${operation} accepts valid values and preserves a JSON round trip`, () => {
    const doc = createDocument();
    expect(edit(doc, {entries: "isValue"}).ok).toBe(true);
    const exported = doc[STORAGE_SNAPSHOT]();
    expect(JSON.parse(JSON.stringify(doc[STORAGE_SNAPSHOT]()))).toEqual(exported);
    expect(new RuneTree(JSON.parse(JSON.stringify(doc[STORAGE_SNAPSHOT]())))[STORAGE_SNAPSHOT]()).toEqual(exported);
  });
}

test.each(invalidValues)("storage validator rejects %s without throwing", (_name, makeValue) => {
  let valid;
  expect(() => { valid = isRuneStoreValue(makeValue()); }).not.toThrow();
  expect(valid).toBe(false);
});

test("shared references without a cycle remain valid", () => {
  const shared = {value: "isValue"};
  expect(isRuneStoreValue([shared, shared])).toBe(true);
});

test.each(["root", "nested"])("%s insertion rejects cyclic children through Result", location => {
  const doc = createDocument(), before = doc[STORAGE_SNAPSHOT]();
  const child = {rune: 1, stave: "cyclic_folder", title: "Cycle"};
  child.branches = [child];
  vi.advanceTimersByTime(1000);
  let result;
  expect(() => {
    result = location === "root" ? doc.addBranch("/", child) : doc.data[0].addBranch(child);
  }).not.toThrow();
  expect(result.ok).toBe(false);
  expect(result.error).toBeInstanceOf(RuneTreeError);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test("invalid storage diagnostics do not incorrectly report a reserved key", () => {
  const result = createDocument().data[0].setKey("custom_value", Infinity);
  expect(result.ok).toBe(false);
  expect(result.error.message).not.toMatch(/reserved/i);
});
