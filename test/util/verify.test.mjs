// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from "vitest";
import {
  initInfo, cloneJsonExact, keyIdMatch, validateObjKeys, assertArrayProp, assertFuncProp,
  assertObjProp, hasSeqIds, hasUniqKeys
} from "../../src/util/verify.ts";
import {createStubInfoJD, createInfoJD} from "../../src/util/immutables.ts";
import {UUID} from "../../src/util/std-funcs.ts";

describe("key validation", () => {
  test("validateObjKeys consumes matched keys and rejects mismatched validator counts", () => {
    const keys = ["title"];
    expect(validateObjKeys(keys, {title: "sample"}, [(value) => typeof value === "string"]).ok).toBe(true);
    expect(keys).toEqual(["title"]);
    expect(validateObjKeys(["title"], {}, [() => true, () => true])).toMatchObject({ok: false, error: {message: expect.stringMatching(/internal\.verify\.validators/)}});
    expect(validateObjKeys(["title"], {title: "sample"}, [() => false])).toMatchObject({ok: false});
  });

  test.each([{other: "value"}, {other: undefined}, {title: undefined}])(
    "validateObjKeys reports unknown or missing values in %j", (input) => {
      expect(validateObjKeys(["title"], input)).toMatchObject({ok: false});
    }
  );

  test("validateObjKeys rejects extra keys even when every expected key was found", () => {
    expect(validateObjKeys(["title"], {title: "sample", extra: "unexpected"})).toMatchObject({ok: false});
  });

  test.each([false, 0, ""])("validateObjKeys accepts a present falsy value when its validator accepts it: %j", (value) => {
    expect(validateObjKeys(["field"], {field: value}, [(anyvalue) => true]).ok).toBe(true);
  });

  test("validateObjKeys associates each validator with its original key after earlier keys match", () => {
    expect(validateObjKeys(["title", "count"], {title: "sample", count: 2}, [
      (value) => typeof value === "string", (value) => typeof value === "number"
    ]).ok).toBe(true);
  });

  test("hasSeqIds checks contiguous entity IDs independent of order", () => {
    expect(hasSeqIds([{id: 2}, {id: 1}])).toBe(true);
    expect(hasSeqIds([{id: 1}, {id: 3}])).toBe(false);
    expect(hasSeqIds([{id: 1}, {id: 1}])).toBe(false);
    expect(hasSeqIds([])).toBe(true);
  });

  test("hasSeqIds accepts item IDs beginning after the two reserved system IDs", () => {
    expect(hasSeqIds([{id: 2}, {id: 3}], true)).toBe(true);
  });

  test("hasSeqIds rejects non-contiguous item IDs or gaps", () => {
    expect(hasSeqIds([{id: 2}, {id: 4}], true)).toBe(false);
    expect(hasSeqIds([{id: 3}, {id: 4}], true)).toBe(false);
    expect(hasSeqIds([{id: 2}, {id: 2}], true)).toBe(false);
  });

  test("hasUniqKeys distinguishes key-only uniqueness from definition uniqueness", () => {
    const records = [{rune: 1, stave: "first"}, {rune: 1, stave: "second"}];
    expect(hasUniqKeys(records)).toBe(false);
    expect(hasUniqKeys(records, true)).toBe(true);
    expect(hasUniqKeys([{rune: 1, stave: "same"}, {rune: 2, stave: "same"}], true)).toBe(false);
    expect(hasUniqKeys([{rune: 1, stave: "first"}, {rune: 2, stave: "second"}])).toBe(true);
    expect(hasUniqKeys([])).toBe(true);
    expect(hasUniqKeys([records[0]])).toBe(true);
    expect(hasUniqKeys(undefined)).toBe(false);
  });

  test("keyIdMatch requires both key and ID to match", () => {
    const record = {id: 0, key: "root"};
    expect(keyIdMatch(record, {...record})).toBe(true);
    expect(keyIdMatch(record, {...record, id: 1})).toBe(false);
    expect(keyIdMatch(record, {...record, key: "other"})).toBe(false);
  });
});

describe("metadata reset", () => {
  test("initInfo regenerates a blank identity and timestamps in place", () => {
    const info = {...createStubInfoJD("sample"), created: 1, modified: 2};
    expect(initInfo(info)).toBe(info);
    expect(info).toMatchObject({name: "sample", created: Date.now(), modified: Date.now()});
    expect(UUID.isId(info.uniqId)).toBe(true);
    expect(info.uniqId).not.toBe(UUID.GetEmpty());
  });

  test("initInfo leaves existing identities and timestamps unchanged", () => {
    const info = createInfoJD("sample"), before = {...info};
    expect(initInfo(info)).toBe(info);
    expect(info).toEqual(before);
  });

  test("initInfo preserves compact identifier format for data metadata", () => {
    const info = initInfo(createStubInfoJD("sample", true), true);
    expect(UUID.isDataId(info.uniqId)).toBe(true);
  });
});

describe("optional interface members", () => {
  test.each([
    ["object", assertObjProp, {}, "wrong"],
    ["array", assertArrayProp, [], {}],
    ["function", assertFuncProp, () => true, "wrong"]
  ])("verifies an optional %s member", (_name, verify, valid, invalid) => {
    expect(() => verify({}, "member", "Example")).not.toThrow();
    expect(() => verify({member: valid}, "member", "Example")).not.toThrow();
    expect(() => verify({member: invalid}, "member", "Example")).toThrow(/Example.*member/);
    expect(() => verify({member: null}, "member", "Example")).toThrow();
  });
});

describe("JSON-safe cloning", () => {
  test("cloneJsonExact produces independent nested JSON values", () => {
    const input = {values: [false, 0, "", null, {text: "sample"}]}, result = cloneJsonExact(input);
    expect(result).toEqual(input);
    expect(result.values).not.toBe(input.values);
    result.values[4].text = "changed";
    expect(input.values[4].text).toBe("sample");
  });

  test.each([undefined, 1n, {missing: undefined}, {number: NaN}, {number: Infinity}, {callback: () => true}])(
    "cloneJsonExact rejects values JSON cannot preserve", (value) => {
      expect(() => cloneJsonExact(value, "sample")).toThrow(/json\.copy|json\.data-loss/);
    }
  );

  test("cloneJsonExact reports cyclic input with the original cause", () => {
    const input = {};
    input.self = input;
    let error;
    try {
      cloneJsonExact(input, "cyclic");
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toMatch(/json\.copy/);
    expect(error.cause).toBeInstanceOf(TypeError);
  });
});
