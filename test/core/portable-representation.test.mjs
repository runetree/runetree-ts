// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import {expect, test} from "vitest";
import {tryValidatePortableRuneTree, tryParsePortableRuneTree, createInfoJD, RUNETREE_SCHEMA, RUNE_SET_SCHEMA} from "../../src/index.ts";

const fresh = () => ({
   $id: RUNETREE_SCHEMA[0], rtInfo: createInfoJD("portable.rtj"),
  runeSet: { $id: RUNE_SET_SCHEMA, rtInfo: createInfoJD("description"), fields: [{id: 2, key: "value", type: "numb"}],
    runes: [{id: 1, name: "entry", fields: [2]}]},
  data: [{rune: 1, stave: "entry", value: 1}]
});
const check = doc => tryValidatePortableRuneTree(JSON.stringify(doc));

test.each([
  ["dangling field", doc => { doc.runeSet.runes[0].fields = [9]; }],
  ["invalid stored field type", doc => { doc.data[0].value = "not a number"; }],
  ["duplicate record identity", doc => { doc.data.push({...doc.data[0]}); }],
  ["dangling record rune", doc => { doc.data[0].rune = 9; }],
])("representation accepts %s while live loading rejects it", (_name, edit) => {
  const doc = fresh(); edit(doc);
  expect(check(doc).ok).toBe(true);
  expect(tryParsePortableRuneTree(JSON.stringify(doc)).ok).toBe(false);
});

test.each([
  ["unknown field property", doc => { doc.runeSet.fields[0].extra = true; }],
  ["duplicate references", doc => { doc.runeSet.runes[0].fields = [2, 2]; }],
  ["type alias", doc => { doc.runeSet.fields[0].type = "number"; }],
  ["unsafe structural id", doc => { doc.data[0].rune = 2 ** 53; }],
  ["unpaired surrogate", doc => { doc.data[0].value = "\ud800"; }],
  ["stored null", doc => { doc.data[0].value = null; }],
  ["bad declaration constraint", doc => { doc.runeSet.fields[0].constraint = {multipleOf: 0}; }],
  ["oversized reference array", doc => { doc.runeSet.runes[0].extendIds = Array.from({length: 9}, (_, i) => i + 1); }],
])("representation rejects %s", (_name, edit) => {
  const doc = fresh(); edit(doc);
  expect(check(doc).ok).toBe(false);
});

test("duplicate decoded property names reject in both representation and live raw readers", () => {
  const text = JSON.stringify(fresh()).replace('"value":1', '"value":1,"val\\u0075e":2');
  expect(tryValidatePortableRuneTree(text).ok).toBe(false);
  expect(tryParsePortableRuneTree(text).ok).toBe(false);
});

test("binary64 data is distinct from safe structural ids, and signed zero exports as zero", () => {
  const text = JSON.stringify(fresh()).replace('"value":1', '"value":9007199254740993');
  const result = tryValidatePortableRuneTree(text);
  expect(result.ok).toBe(true);
  expect(result.value.data[0].value).toBe(9007199254740992);
  expect(tryValidatePortableRuneTree(text.replace('9007199254740993', '1e400')).ok).toBe(false);
  const underflow = tryValidatePortableRuneTree(text.replace('9007199254740993', '-1e-400'));
  expect(underflow.ok).toBe(true);
  expect(JSON.stringify(underflow.value)).toContain('"value":0');
});

test("BOM, byte/processing policies, and owned JSON results", () => {
  const text = JSON.stringify(fresh());
  const once = tryValidatePortableRuneTree(new TextEncoder().encode("\ufeff" + text));
  expect(once.ok).toBe(true);
  expect(tryValidatePortableRuneTree("\ufeff\ufeff" + text).ok).toBe(false);
  expect(tryValidatePortableRuneTree(" \ufeff" + text).ok).toBe(false);
  expect(tryValidatePortableRuneTree(text, {maxBytes: 1}).ok).toBe(false);
  expect(tryValidatePortableRuneTree(text, {limits: {maxRecords: 0}}).ok).toBe(false);
  expect(tryValidatePortableRuneTree(text, {expect: {}}).ok).toBe(false);
  once.value.data[0].value = 999;
  expect(tryValidatePortableRuneTree(text).value.data[0].value).toBe(1);
});

test.each([
  ['empty document metadata name', doc => {doc.rtInfo.name = '';}, ['rtInfo', 'name']],
  ['invalid document language', doc => {doc.lang = 'en--US';}, ['lang']],
  ['invalid RuneSet language', doc => {doc.runeSet.lang = 'en--US';}, ['runeSet', 'lang']],
  ['nonboolean field required', doc => {doc.runeSet.fields[0].required = 1;}, ['runeSet', 'fields', 0, 'required']],
  ['nonboolean metadata flag', doc => {doc.runeSet.runes[0].dataInfo = 1;}, ['runeSet', 'runes', 0, 'dataInfo']],
  ['contradictory rune counts', doc => {Object.assign(doc.runeSet.runes[0], {minCount: 2, maxCount: 1});}, ['runeSet', 'runes', 0]],
  ['invalid child key policy', doc => {doc.runeSet.runes[0].childKeys = 'other';}, ['runeSet', 'runes', 0, 'childKeys']],
  ['too many props', doc => {doc.runeSet.runes[0].props = Object.fromEntries(Array.from({length: 33}, (_, i) => ['prop_' + i, i]));}, ['runeSet', 'runes', 0, 'props']],
  ['nested prop value', doc => {doc.runeSet.runes[0].props = {label: {nested: true}};}, ['runeSet', 'runes', 0, 'props', 'label']],
  ['oversized prop string', doc => {doc.runeSet.runes[0].props = {label: 'x'.repeat(257)};}, ['runeSet', 'runes', 0, 'props', 'label']],
  ['reserved application field', doc => {doc.data[0].fields = true;}, ['data', 0, 'fields']],
  ['excessive application nesting', doc => {doc.data[0].value = [[[1]]];}, ['data', 0, 'value']]
])('portable representation identifies the exact path for %s without changing input', (_name, edit, path) => {
  const doc = fresh();
  expect(check(doc).ok).toBe(true);
  edit(doc);
  const before = structuredClone(doc), result = check(doc);
  expect(result).toMatchObject({ok: false, error: {code: 'invalid_jd', context: {path}}});
  expect(doc).toEqual(before);
});

test('portable props accept the inclusive count/string boundaries and preserve scalar values', () => {
  const doc = fresh(), props = Object.fromEntries(Array.from({length: 32}, (_, i) => ['prop_' + i, i]));
  Object.assign(props, {prop_0: '\u{1f600}'.repeat(256), prop_1: false, prop_2: ''});
  doc.runeSet.runes[0].props = props;
  const result = check(doc);
  expect(result.ok).toBe(true);
  expect(result.value.runeSet.runes[0].props).toEqual(props);
  expect(tryParsePortableRuneTree(JSON.stringify(doc)).ok).toBe(true);
});
