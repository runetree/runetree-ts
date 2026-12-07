// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test, vi} from "vitest";
import {autoFailValidator, isArrayWithLen, isInfo, isRuneStoreValue,
  childTreeDepth, isInfoDate, isStrMin4} from "../../src/core/validators.ts";
import {createInfoJD} from "../../src/util/immutables.ts";
import {TIMESTAMP_MS_MAX} from "../../src/core/statics.ts";
import {RuneTreeErrorCode, RuneTreeError} from "../../src/util/error.ts";

describe("metadata and value helpers", () => {
  test("metadata accepts either key order and requires exactly four valid fields", () => {
    const info = createInfoJD("sample");
    expect(isInfo(info)).toBe(true);
    expect(isInfo(Object.fromEntries(Object.entries(info).reverse()))).toBe(true);
    expect(isInfo(createInfoJD("sample", true), true)).toBe(true);
    expect(isInfo({...info, extra: true})).toBe(false);
    for (const key of Object.keys(info)) {
      const missing = {...info};
      delete missing[key];
      expect(isInfo(missing)).toBe(false);
      expect(isInfo({...info, [key]: null})).toBe(false);
    }
    expect(isInfo({...info, uniqId: "invalid"})).toBe(false);
    expect(isInfo(null)).toBe(false);
  });
  test("legacy string helper and inclusive metadata timestamp bounds", () => {
    expect(isStrMin4("abc")).toBe(false);
    expect(isStrMin4("abcd")).toBe(true);
    expect(isInfoDate(-TIMESTAMP_MS_MAX - 1)).toBe(false);
    expect(isInfoDate(-TIMESTAMP_MS_MAX)).toBe(true);
    expect(isInfoDate(TIMESTAMP_MS_MAX)).toBe(true);
    expect(isInfoDate(TIMESTAMP_MS_MAX + 1)).toBe(false);
    expect(isInfoDate(String(TIMESTAMP_MS_MAX))).toBe(false);
  });
  test.each([0, false, [], {hello: "world"}])("recognizes JSON value %j", value => expect(isRuneStoreValue(value)).toBe(true));
  test("undefined is not a JSON value", () => expect(isRuneStoreValue(undefined)).toBe(false));
  test("recognizes string JSON values", () => expect(isRuneStoreValue("hello")).toBe(true));
  test("rejects functions as JSON values", () => expect(isRuneStoreValue(() => 1)).toBe(false));
});

describe("depth calculations", () => {
  test("returns the deepest branch and counts roots as depth one", () => {
    expect(childTreeDepth([])).toBe(0);
    expect(childTreeDepth([{}, {branches: []}])).toBe(1);
    const records = [{branches: [{}]}, {branches: [{branches: [{}]}]}];
    const original = structuredClone(records);
    expect(childTreeDepth(records)).toBe(3);
    expect(records).toEqual(original);
  });
});
