// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, expect, test, vi} from "vitest";
import {finalizeRuneSetDefinitions} from "../../src/runeset/rune-set-normalization.ts";
import {createBuiltinTypeRegistry, newBaseFields, resolveBuiltinType} from "../../src/core/builtin-types.ts";
import {RuneDefaultTypes} from "../../src/core/field-types.ts";
import fixture from "../json/rtj/test-file-a.json";

afterEach(() => { vi.restoreAllMocks();  });

function definition() {
  const input = structuredClone(fixture.runeSet);
  return input;
}

test("built-in assembly finalizes the supplied working copy in place", () => {
  const input = definition(), before = structuredClone(input);
  const working = structuredClone(input), actual = finalizeRuneSetDefinitions(working);
  expect(input).toEqual(before);
  expect(actual).toBe(working);
  actual.fields[0].key = "changed";
  expect(input).toEqual(before);
});

test("normalizes higher-ID inheritance with numeric precedence", () => {
  const input = definition();
  input.fields = [{id: 2, key: "title", type: "str"}];
  input.runes = [
    {id: 1, name: "derived", extendIds: [3, 2], fields: [2], props: {enabled: false}},
    {id: 2, name: "base_low", props: {priority: "low", enabled: true}},
    {id: 3, name: "base_high", fields: [2], props: {priority: "high"}},
  ];
  const result = finalizeRuneSetDefinitions(structuredClone(input));
  expect(result.fields[0].type).toBe("str");
  expect(result.runes[0].props).toEqual({priority: "high", enabled: false});
  expect(result.runes[0].fields).toEqual([]);
  expect(input.runes[0].extendIds).toEqual([3, 2]);
});

test.each(["unknown type", "duplicate", "gap", "missing item", "missing base", "cycle", "repeated ancestry", "malformed property map"])(
  "core assembly rejects %s", kind => {
    const input = definition();
    input.fields = [{id: 2, key: "title", type: "str"}];
    input.runes = [{id: 1, name: "first"}, {id: 2, name: "second"}, {id: 3, name: "third"}];
    if (kind === "unknown type") input.fields[0].type = "unknown";
    if (kind === "duplicate") input.runes[1].name = "first";
    if (kind === "gap") input.runes[2].id = 4;
    if (kind === "missing item") input.runes[0].fields = [3];
    if (kind === "missing base") input.runes[0].extendIds = [4];
    if (kind === "cycle") { input.runes[0].extendIds = [2]; input.runes[1].extendIds = [1]; }
    if (kind === "repeated ancestry") { input.runes[1].extendIds = [1]; input.runes[2].extendIds = [1, 2]; }
    if (kind === "malformed property map") input.runes[0].props = [];
    expect(() => finalizeRuneSetDefinitions(input)).toThrow();
  });

test("rejects forward-diamond repeated ancestry independently of ID order", () => {
  const input = definition();
  input.fields = [];
  input.runes = [
    {id: 1, name: "first", extendIds: [2, 3]},
    {id: 2, name: "second", extendIds: [3]},
    {id: 3, name: "third"},
  ];
  expect(() => finalizeRuneSetDefinitions(input)).toThrow();
});

test("fixed registry has no registration surface and retains native checker identity", () => {
  const first = createBuiltinTypeRegistry(), second = createBuiltinTypeRegistry();
  expect(Object.keys(first)).toEqual(["get"]);
  expect(Object.isFrozen(first)).toBe(true);
  for (const entry of RuneDefaultTypes) {
    expect(first.get(entry.item).isValue).toBe(entry.isValue);
    expect(first.get(entry.item)).not.toBe(second.get(entry.item));
    expect(resolveBuiltinType(entry.item)).toBe(entry.item);
  }
  for (const name of ["unknown", {}, undefined, "prototype"]) {
    expect(first.get(name)).toBeUndefined();
    expect(resolveBuiltinType(name)).toBeUndefined();
  }
  expect(resolveBuiltinType("string")).toBeUndefined();
});

test("base Item acquisition never shares writable system definitions", () => {
  const first = newBaseFields(), second = newBaseFields();
  expect(first).toEqual(second);
  first[0].type = "str";
  expect(second[0].type).toBe("rune");
  expect(newBaseFields()[0].type).toBe("rune");
});
