// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, describe, expect, test} from "vitest";
import {RuneField, RuneTree} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

describe("RuneField validator binding and serialization", () => {


  test("defaults to an optional field and omits the default limiter on export", () => {
    const input = {id: 2, key: "title", type: "str"},
      item = new RuneField(input);
    expect(item.required).toBe(false);
    expect(item[STORAGE_SNAPSHOT]()).toEqual(input);
    expect(JSON.parse(JSON.stringify(item))).toEqual(item.toRTJ());
    expect(() => item.runeSet).toThrow(expect.objectContaining({
      name: "RuneTreeError", code: "missing_reference", message: expect.stringContaining("title")
    }));
  });

  test("binds a standalone item to a description and prevents reassignment", () => {
    const item = new RuneField({id: 2, key: "title", type: "str"}),
      description = new RuneTree(structuredClone(fixture)).runeSet;

    item.runeSet = description;
    expect(item.runeSet).toBe(description);
    expect(item.validator.isValue("Valid title")).toBe(true);
    expect(item.validator.isValue(42)).toBe(false);
    expect(() => { item.runeSet = description; }).toThrow(/field\.runeset\.override/);
  });

  test("preserves required-field metadata in independent exports", () => {
    const item = new RuneField(structuredClone(fixture.runeSet.fields[0])),
      exported = item[STORAGE_SNAPSHOT]();
    expect(exported.required).toBe(true);
    exported.key = "changed";
    expect(item.key).toBe("title");
    expect(item[STORAGE_SNAPSHOT]()).toEqual(fixture.runeSet.fields[0]);
  });
});
