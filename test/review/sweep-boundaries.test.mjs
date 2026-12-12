// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {test, expect, vi} from "vitest";
import {RuneSet, createInfoJD, RUNE_SET_SCHEMA, RUNETREE_SCHEMA, tryCreateRuneTree, tryCreatePortableRuneTree, tryParsePortableRuneTree} from "../../src/index.ts";
import {compareRuneSets} from "../../src/extend.ts";

const definition = () => ({$id: RUNE_SET_SCHEMA, rtInfo: createInfoJD("sweep_schema"), version: 1,
  fields: [], runes: [{id: 1, name: "folder", childIds: [2]}, {id: 2, name: "entry", parentIds: [1]}]});

test("an unknown parent rune fails all public placement validators", () => {
  const set = new RuneSet(definition()), rune = set.getRune("entry"), record = {rune: 2, stave: "entry"};
  expect(rune.isStruct(record)).toBe(false);
  const missing = {rune: 63, stave: "missing"};
  expect(rune.validateStruct(record, missing)).toMatchObject({ok: false,
    error: {code: "data_structure", context: {rule: "structure.parent.unknown"}}});
  expect(rune.isStruct(record, missing)).toBe(false);
  expect(() => rune.assertStruct(record, missing)).toThrow("structure.parent.unknown");
  expect(rune.validateStruct(record, {rune: 1, stave: "folder"})).toMatchObject({ok: true, value: true});
  expect(rune.isStruct(record, {rune: 0, stave: "rtRootBase"})).toBe(false);
  expect(set.getRune("folder").isStruct({rune: 1, stave: "folder"})).toBe(true);
});

test.each([async () => false, async () => true, () => "false", () => 1, () => undefined])(
  "version predicates must return a synchronous boolean (%s)", versionPolicy => {
  const expected = definition(), actual = structuredClone(expected);
  actual.version = 2;
  const document = {$id: RUNETREE_SCHEMA, rtInfo: createInfoJD("sweep.rtj"), runeSet: actual, data: []};
  expect(tryCreatePortableRuneTree(document, {expect: expected, versionPolicy: () => false}).ok).toBe(false);
  for (const result of [tryCreatePortableRuneTree(document, {expect: expected, versionPolicy}),
    tryCreateRuneTree(document, {expect: expected, versionPolicy}),
    tryParsePortableRuneTree(JSON.stringify(document), {expect: expected, versionPolicy}),
    compareRuneSets(expected, actual, {versionPolicy})]) {
    expect(result).toMatchObject({ok: false, error: {code: "config_error", context: {rule: "options.version-policy.result"}}});
  }
  expect(compareRuneSets(expected, actual, {versionPolicy: () => true})).toMatchObject({ok: true, value: {equal: true}});
});

test.each([{expect: undefined, expectMode: "enforce"}, {expectMode: "enforce"}, {expect: undefined},
  {versionPolicy: "ignore"}, {expectMode: undefined}, {versionPolicy: undefined}])(
  "portable loaders reject expectation options without expect (%j)", options => {
  const document = {$id: RUNETREE_SCHEMA, rtInfo: createInfoJD("sweep.rtj"), runeSet: definition(), data: []};
  expect(tryCreateRuneTree(document, options).ok).toBe(false);
  expect(tryCreatePortableRuneTree(document, options)).toMatchObject({ok: false, error: {code: "config_error"}});
  expect(tryParsePortableRuneTree(JSON.stringify(document), options)).toMatchObject({ok: false, error: {code: "config_error"}});
  expect(tryCreatePortableRuneTree(document, {}).ok).toBe(true);
});

test("version predicate failures return errors and rejected promises are handled", async () => {
  vi.useRealTimers();
  const expected = definition(), actual = {...expected, version: 2},
    document = {$id: RUNETREE_SCHEMA, rtInfo: createInfoJD("sweep.rtj"), runeSet: actual, data: []};
  const cause = Error("predicate failed");
  for (const versionPolicy of [() => {throw cause;}, async () => {throw cause;}]) {
    expect(compareRuneSets(expected, actual, {versionPolicy})).toMatchObject({ok: false, error: {code: "config_error"}});
    expect(tryCreateRuneTree(document, {expect: expected, versionPolicy})).toMatchObject({ok: false, error: {code: "config_error"}});
  }
  await new Promise(resolve => setImmediate(resolve));
});
