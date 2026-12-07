// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, describe, expect, test} from "vitest";
import {RuneSet, RuneTree} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

describe("RuneSet references and exported definitions", () => {
  let description;

  beforeEach(() => {

    description = new RuneTree(structuredClone(fixture)).runeSet;
  });


  test("resolves names and numeric IDs to the same objects", () => {
    expect(description.getRune("folder")).toBe(description.getRune(1));
    expect(description.getField("title")).toBe(description.getField(2));
    expect(description.getRune(0)).toBeUndefined();
    expect(description.getRune("missing")).toBeUndefined();
    expect(description.getField("missing")).toBeUndefined();
  });

  test("resolves requested reference lists while omitting missing definitions", () => {
    expect(description.getRuneRefs([1, 999, 2])).toEqual([
      description.getRune(1), description.getRune(2)
    ]);
    expect(description.getFieldRefs([2, 999, 3])).toEqual([
      description.getField(2), description.getField(3)
    ]);
    expect(description.getFieldsByRune("missing")).toEqual([]);
  });

  test("exports user definitions without generated system entries", () => {
    const exported = description[STORAGE_SNAPSHOT]();
    expect(exported.runes).toEqual(fixture.runeSet.runes);
    expect(exported.fields).toEqual(fixture.runeSet.fields);
    expect(JSON.parse(JSON.stringify(description))).toEqual(description.toRTJ());
    expect(RuneSet.isEqual(description, exported)).toBe(true);
    exported.fields[0].key = "changed";
    expect(description.getField(2).key).toBe("title");
    expect(RuneSet.isEqual(description, exported)).toBe(false);
  });
});
