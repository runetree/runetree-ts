// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, expect, test, vi} from "vitest";
import {preInputValidator, RuneTree} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

test.each(["text", 0, false, undefined, [], {}, {tags: "a"}].map(value => [value]))(
  "accepts ordinary primitive values and flat collections: %#", value => {
    expect(() => preInputValidator(value)).not.toThrow();
  });
test.each([null, NaN, Infinity, 1n, Symbol("value"), () => 1, new Date(), new Uint8Array([1]),
  {tags: ["a"]}, [{name: "Alice"}], {nested: {tags: []}}, [[[]]], {nested: undefined}, Array(1)].map(value => [value]))(
  "rejects unsupported or too-deep input: %#", value => {
    expect(() => preInputValidator(value)).toThrow();
  });
test.each(["array", "object"])("%s intrinsic input checks no longer impose the former 1000-entry budget", kind => {
  const build = size => kind === "array" ? Array(size).fill(0)
    : Object.fromEntries(Array.from({length: size}, (_, index) => [`key_${index}`, 0]));
  expect(() => preInputValidator(build(1000))).not.toThrow();
  expect(() => preInputValidator(build(1001))).not.toThrow();
  expect(() => preInputValidator({nested: build(1001)})).toThrow();
});
test("accessors are rejected without execution", () => {
  const getter = vi.fn(() => "value"), value = {};
  Object.defineProperty(value, "entry", {enumerable: true, get: getter});
  expect(() => preInputValidator(value)).toThrow();
  expect(getter).not.toHaveBeenCalled();
});
test("single and batch edits count depth from the Item value and reject atomically", () => {
  const input = structuredClone(fixture);
  const htmlText = input.runeSet.fields[1];
  htmlText.type = "obj-str";
  delete htmlText.constraint;
  const doc = new RuneTree(input), target = doc.getBranch("/home/home_page1/article1").value;
  for (const edit of [value => target.setKey("htmlText", value), value => target.updateKeys({htmlText: value})]) {
    expect(edit({tags: "a"}).ok).toBe(true);
    const before = doc[STORAGE_SNAPSHOT]();
    expect(edit({nested: {tags: []}}).ok).toBe(false);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  }
});
