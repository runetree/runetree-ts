// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test, vi} from "vitest";
import {RuneSet, tryCreateRuneSet, tryCreatePortableRuneSet, tryParsePortableRuneSet} from "../../src/index.ts";
import {Rune, assertRuneSetJD} from "../../src/extend.ts";
import fixture from "./minimal-document.fixture.json";
const fresh = () => structuredClone(fixture.runeSet);
const strict = set => [tryCreatePortableRuneSet(set), tryParsePortableRuneSet(JSON.stringify(set)),
  tryParsePortableRuneSet(new TextEncoder().encode(JSON.stringify(set)))];

test("strict standalone readers preserve supplied metadata and stabilize canonical export", () => {
  const set = fresh(), before = structuredClone(set);
  set.rtInfo.created = -1; set.rtInfo.modified = -2;
  set.lang = "fr-ca";
  const expected = new RuneSet(set).toRTJ();
  for (const result of strict(set)) {
    const loaded = result.unwrap();
    expect(loaded.toRTJ()).toEqual(expected);
    expect(Object.isFrozen(loaded)).toBe(true);
    expect(tryCreatePortableRuneSet(loaded.toRTJ()).unwrap().toRTJ()).toEqual(expected);
  }
  expect(set.fields).toEqual(before.fields);
  expect(set.lang).toBe("fr-ca");
});

test.each(["fields", "parentIds", "childIds", "extendIds"])("strict standalone ingestion rejects duplicate %s before normalization", key => {
  const set = fresh();
  set.runes = [{id: 1, name: "folder", fields: [2], parentIds: [0], childIds: [2]},
    {id: 2, name: "entry", extendIds: [1], parentIds: [1]}];
  const rune = set.runes[key === "extendIds" ? 1 : 0];
  rune[key].push(rune[key][0]);
  const before = structuredClone(set);
  for (const result of strict(set)) expect(result.ok).toBe(false);
  expect(() => assertRuneSetJD(set)).toThrow();
  expect(tryCreateRuneSet(set).ok).toBe(true); // explicit trusted-construction convenience
  expect(set).toEqual(before);
});

test("strict metadata rejects nil while trusted constructors retain placeholder initialization", () => {
  const set = fresh(); set.rtInfo.uniqId = "00000000-0000-0000-0000-000000000000";
  for (const result of strict(set)) expect(result.ok).toBe(false);
  expect(() => assertRuneSetJD(set)).toThrow();
  expect(tryCreateRuneSet(set).unwrap().rtInfo.uniqId).not.toBe(set.rtInfo.uniqId);
});

test.each([
  ["missing identity", s => {delete s.$id;}],
  ["old identity", s => {s.$id = "https://runetree.dev/schema/rune-set-schema.json";}],
  ["missing fields", s => {delete s.fields;}],
  ["missing runes", s => {delete s.runes;}],
  ["field id gap", s => {s.fields[0].id = 3; s.runes[0].fields = [3];}],
  ["missing target", s => {s.runes[0].fields = [9];}],
  ["unused cycle", s => {s.runes.push({id: 2, name: "derived", extendIds: [3]}, {id: 3, name: "other", extendIds: [2]});}],
  ["unused diamond", s => {s.runes.push({id: 2, name: "left", extendIds: [1]}, {id: 3, name: "right", extendIds: [1]}, {id: 4, name: "derived", extendIds: [2, 3]});}],
  ["mandatory expansion", s => {s.runes[0].parentIds = [0, 1]; s.runes[0].childIds = [1]; s.runes[0].minCount = 1;}],
  ["malformed metadata", s => {s.rtInfo.modified = 0.5;}],
  ["empty constraints", s => {s.fields[0].constraint = {};}]
])("strict standalone ingestion rejects %s", (_name, change) => {
  const set = fresh(); change(set);
  for (const result of strict(set)) expect(result.ok).toBe(false);
});

test("standalone schemas do not require their mandatory root records", () => {
  const set = fresh(); set.runes[0].minCount = 1;
  expect(tryCreatePortableRuneSet(set).ok).toBe(true);
  expect(() => assertRuneSetJD(set)).not.toThrow();
});

test.each(["$id", "rtIdx", "rtRootBase", "stave", "rune", "branches", "rtInfo"])(
  "standalone Rune rejects reserved name %s", name => {
    expect(() => new Rune({id: 1, name})).toThrow();
  }
);

test("standalone Rune keeps legal names and rejects unusable props", () => {
  expect(() => new Rune({id: 1, name: "toJSON"})).not.toThrow();
  expect(() => new Rune({id: 1, name: "entry", props: {toJSON: true}})).toThrow();
});

test.each(['{"aa":1,"aa":2}', '{"aa":1,"\\u0061a":2}'])("raw standalone reader detects decoded duplicate members: %s", text => {
  for (const input of [text, new TextEncoder().encode(text)]) {
    expect(tryParsePortableRuneSet(input)).toMatchObject({ok: false, error: {code: "duplicate_key", context: {rule: "json.duplicate-member"}}});
  }
});

test("standalone raw guards match document BOM, UTF-8, byte and options policies", () => {
  const text = JSON.stringify(fresh());
  expect(tryParsePortableRuneSet("\ufeff" + text).ok).toBe(true);
  expect(tryParsePortableRuneSet("\ufeff\ufeff" + text).error.context.rule).toBe("json.utf8");
  expect(tryParsePortableRuneSet(new Uint8Array([0xc3, 0x28])).error.context.rule).toBe("json.utf8");
  expect(tryParsePortableRuneSet("{").error.context.rule).toBe("json.syntax");
  expect(tryParsePortableRuneSet(text, {maxBytes: 1}).error.code).toBe("processing_limit");
  expect(tryParsePortableRuneSet(text, {maxBytes: -1}).error.code).toBe("config_error");
  expect(tryParsePortableRuneSet(text, {limits: {}}).error.code).toBe("config_error");
  const getter = vi.fn();
  const options = Object.defineProperty({}, "maxBytes", {get: getter, enumerable: true});
  expect(tryParsePortableRuneSet(text, options).error.code).toBe("config_error");
  const set = fresh(); Object.defineProperty(set, "fields", {get: getter, enumerable: true});
  expect(tryCreatePortableRuneSet(set).ok).toBe(false);
  expect(getter).not.toHaveBeenCalled();
});
