// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import {assertStoredRuneSet, resolveStoredRuneSetRules} from "../../src/runeset/resolved-rules.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, expect, test, vi} from "vitest";
import * as api from "../../src/index.ts";
import * as extend from "../../src/extend.ts";
import {RuneSet, RuneTree, tryCreateRuneSet, tryCreateRuneTree} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";
afterEach(() => vi.restoreAllMocks());
const input = () => new RuneTree(structuredClone(fixture))[STORAGE_SNAPSHOT]();

test("resolved definition boundaries reject accessors before copying input", () => {
  for (const check of [assertStoredRuneSet, resolveStoredRuneSetRules]) {
    const jd = input().runeSet;
    let reads = 0;
    Object.defineProperty(jd, "lang", {enumerable: true, get() { reads += 1; return "en"; }});
    expect(() => check(jd)).toThrow();
    expect(reads).toBe(0);
  }
});

test("definition assertions and construction preserve omitted graph input", () => {
  const jd = {$id:api.RUNE_SET_SCHEMA,rtInfo: api.createInfoJD("empty_rules"), fields: []}, before = structuredClone(jd);
  assertStoredRuneSet(jd);
  expect(jd).toEqual(before);
  new RuneSet(jd);
  expect(jd).toEqual(before);
  resolveStoredRuneSetRules(jd);
  expect(jd).toEqual(before);
});
test("constructors and factories work without initialization or a shared global cache", () => {
  const jd = input(), first = new RuneTree(jd), second = new RuneTree(jd);
  expect(first.runeSet).not.toBe(second.runeSet);
  expect(first.runeSet[STORAGE_SNAPSHOT]()).toEqual(second.runeSet[STORAGE_SNAPSHOT]());
  expect(new RuneSet(jd.runeSet)[STORAGE_SNAPSHOT]()).toEqual(jd.runeSet);
  const result = tryCreateRuneSet(jd.runeSet);
  expect(result.ok).toBe(true);
  expect(Object.isFrozen(result.value)).toBe(true);
  for (const definition of [...result.value.runes, ...result.value.fields]) expect(Object.isFrozen(definition)).toBe(true);
});
test("explicit reuse shares immutable definitions and keeps data, metadata and reads independent", () => {
  const jd = input(), description = tryCreateRuneSet(jd.runeSet).value;
  const first = new RuneTree(jd, {runeSet: description}), second = tryCreateRuneTree(jd, {runeSet: description}).value;
  expect(first.runeSet).toBe(description); expect(second.runeSet).toBe(description);
  const before = second[STORAGE_SNAPSHOT](); expect(first.data[0].setKey("title", "changed").ok).toBe(true);
  expect(second[STORAGE_SNAPSHOT]()).toEqual(before);
  const exported = first.runeSet[STORAGE_SNAPSHOT](); exported.fields[0].key = "mutated";
  expect(second.runeSet[STORAGE_SNAPSHOT]()).toEqual(jd.runeSet);
});
test.each([
  jd => { jd.runeSet.lang = "fr"; },
  jd => { jd.runeSet.rtInfo.name = "different"; },
  jd => { jd.runeSet.rtInfo.modified += 1; },
  jd => { jd.runeSet.fields[0].constraint = {maxLength: 1}; },
  jd => { jd.runeSet.runes[0].dataInfo = true; }
])("reuse rejects semantic and metadata mismatches without changing either input", change => {
  const jd = input(), description = new RuneTree(jd).runeSet, original = description[STORAGE_SNAPSHOT]();
  change(jd); const before = structuredClone(jd);
  expect(tryCreateRuneTree(jd, {runeSet: description}).ok).toBe(false);
  expect(jd).toEqual(before); expect(description[STORAGE_SNAPSHOT]()).toEqual(original);
});
test("reuse compares normalized rules, including language casing", () => {
  const jd = input(), description = new RuneTree(jd).runeSet;
  jd.runeSet.lang = "EN";
  expect(new RuneTree(jd, {runeSet: description}).runeSet).toBe(description);
});
test("forged, subclassed, mutable and merely shallow-frozen definitions cannot be reused", () => {
  const jd = input(), valid = new RuneTree(jd).runeSet;
  class Custom extends RuneSet { [STORAGE_SNAPSHOT]() { return valid[STORAGE_SNAPSHOT](); } }
  const mutable = new RuneSet(jd.runeSet);
  for (const description of [{...valid, [STORAGE_SNAPSHOT]: () => valid[STORAGE_SNAPSHOT]()}, new Custom(jd.runeSet), mutable, Object.freeze(mutable)])
    expect(tryCreateRuneTree(jd, {runeSet: description}).ok).toBe(false);
});
test.each([RuneSet.prototype, extend.Rune.prototype, extend.RuneField.prototype])("prototype export overrides cannot qualify reuse", prototype => {
  const jd = input(), description = new RuneTree(jd).runeSet;
  const spy = vi.spyOn(prototype, STORAGE_SNAPSHOT);
  expect(tryCreateRuneTree(jd, {runeSet: description}).ok).toBe(false);
  expect(spy).not.toHaveBeenCalled();
  spy.mockRestore(); expect(tryCreateRuneTree(jd, {runeSet: description}).ok).toBe(true);
});
test("invalid options reject without invoking accessors", () => {
  const jd = input(), getter = vi.fn();
  for (const options of [null,
    Object.defineProperty({}, "runeSet", {enumerable: true, get: getter})])
    expect(tryCreateRuneTree(jd, options).ok).toBe(false);
  expect(getter).not.toHaveBeenCalled();
});
test.each([null, undefined, [], {}, 3, { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", fields: [], runes: []}])("Description factory captures invalid input %j as a Result", value => {
  expect(tryCreateRuneSet(value).ok).toBe(false);
});
test("resolved rules remain stable across unrelated construction", () => {
  const jd = input(), rules = resolveStoredRuneSetRules(jd.runeSet), before = rules.snapshot();
  new RuneTree(input()); expect(rules.snapshot()).toEqual(before);
  expect(rules.validator(2).isValue("hello")).toBe(true);
});
