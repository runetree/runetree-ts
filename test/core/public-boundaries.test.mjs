// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import {expect, test, vi} from 'vitest';
import {RuneTreeError, RuneTreeErrorCode, RuneSet, tryCreateRuneTree, tryCreatePortableRuneTree,
  tryLoadSchemaDocument, tryParseSchemaDocument, tryExtractSchemaDocument,
  tryInstantiateDataDocument, exportSchemaDocument, defineRuneSet} from '../../src/index.ts';
import {compareRuneSets} from '../../src/extend.ts';
import fixture from './minimal-document.fixture.json';
const fresh = () => structuredClone(fixture);
const unwrap = result => { expect(result.ok, result.error?.message).toBe(true); return result.value; };
const schemaInput = () => ({...fresh(), data: []});

test('schema parsing and extraction preserve custom budgets and do not mutate populated input', () => {
  const input = fresh(), before = structuredClone(input), text = JSON.stringify(schemaInput());
  const options = {limits: {maxTotalStringCodeUnits: 10000}};
  const parsed = unwrap(tryParseSchemaDocument(text, options));
  expect(exportSchemaDocument(parsed)).toEqual(schemaInput());
  expect(tryParseSchemaDocument(text, {limits: {maxTotalStringCodeUnits: 8}})).toMatchObject({ok: false, error: {code: 'processing_limit'}});
  const extracted = unwrap(tryExtractSchemaDocument(input, options));
  expect(exportSchemaDocument(extracted).data).toEqual([]);
  expect(input).toEqual(before);
  expect(tryExtractSchemaDocument(input, {limits: {maxRecords: 0}})).toMatchObject({ok: false, error: {code: 'processing_limit'}});
  expect(input).toEqual(before);
});

test.each([
  ['load', (schema, options) => tryLoadSchemaDocument(schemaInput(), options)],
  ['parse', (schema, options) => tryParseSchemaDocument(JSON.stringify(schemaInput()), options)],
  ['extract', (schema, options) => tryExtractSchemaDocument(fresh(), options)],
  ['instantiate', (schema, options) => tryInstantiateDataDocument(schema, fresh().data, options)]
])('schema %s rejects malformed options without executing getters or changing the handle', (_name, invoke) => {
  const schema = unwrap(tryLoadSchemaDocument(schemaInput())), before = exportSchemaDocument(schema);
  const getter = vi.fn(() => ({}));
  for (const options of [null, [], new Date(), {unknownOption: true},
    {[Symbol('extra')]: 1}, Object.defineProperty({}, 'limits', {value: {}, enumerable: false}),
    Object.defineProperty({}, 'limits', {get: getter, enumerable: true})]) {
    const result = invoke(schema, options);
    expect(result).toMatchObject({ok: false, error: {code: RuneTreeErrorCode.PROCESSING_LIMIT}});
    expect(exportSchemaDocument(schema)).toEqual(before);
  }
  expect(getter).not.toHaveBeenCalled();
});

test.each([null, {}, {document: {data: []}, runeSet: {}}])('schema operations reject invalid handle %j', schema => {
  expect(() => exportSchemaDocument(schema)).toThrow(/schema\.handle/);
  expect(tryInstantiateDataDocument(schema, [])).toMatchObject({ok: false, error: {code: 'invalid_jd'}});
});

test('uncloneable instantiation input returns a contextual failure and leaves a reusable schema intact', () => {
  const schema = unwrap(tryLoadSchemaDocument(schemaInput())), before = exportSchemaDocument(schema);
  const result = tryInstantiateDataDocument(schema, [{...fresh().data[0], title: () => 'uncloneable'}]);
  expect(result).toMatchObject({ok: false, error: {code: 'operation_failed', context: {operation: 'tryInstantiateDataDocument'}}});
  expect(result.error).toBeInstanceOf(RuneTreeError);
  expect(result.error.cause).toBeDefined();
  expect(exportSchemaDocument(schema)).toEqual(before);
  expect(tryInstantiateDataDocument(schema, fresh().data).ok).toBe(true);
});

test('reflection failures in schema options become result errors', () => {
  const {proxy, revoke} = Proxy.revocable({}, {}); revoke();
  const result = tryParseSchemaDocument(JSON.stringify(schemaInput()), proxy);
  expect(result).toMatchObject({ok: false, error: {code: 'operation_failed', context: {operation: 'tryParseSchemaDocument'}}});
  expect(result.error.cause).toBeInstanceOf(TypeError);
});

test('public enforce mode synthesizes missing envelope values while retaining supplied language and data', () => {
  const expected = new RuneSet(fresh().runeSet);
  const empty = unwrap(tryCreateRuneTree({}, {expect: expected, expectMode: 'enforce'}));
  expect(empty.toRTJ()).toMatchObject({$id: fixture.$id, data: [], rtInfo: {name: fixture.runeSet.rtInfo.name + '.rtj'}});
  const parts = Object.assign(Object.create(null), {data: fresh().data, lang: 'FR-ca'});
  const before = structuredClone(parts);
  const populated = unwrap(tryCreateRuneTree(parts, {expect: expected, expectMode: 'enforce'}));
  expect(populated.lang).toBe('fr-CA');
  expect(populated.toRTJ().data).toEqual(fixture.data);
  expect({...parts}).toEqual({...before});
  expect(compareRuneSets(expected, populated.runeSet)).toEqual({ok: true, value: {equal: true}});
});

test('public enforce mode still rejects foreign envelope and embedded schema identities', () => {
  const options = {expect: fresh().runeSet, expectMode: 'enforce'};
  for (const input of [{$id: 'urn:foreign'}, {runeSet: {$id: 'urn:foreign'}}]) {
    expect(tryCreateRuneTree(input, options)).toMatchObject({ok: false, error: {code: 'invalid_jd'}});
  }
  expect(tryCreateRuneTree({}, {expect: fresh().runeSet, versionPolicy: 'latest'}))
    .toMatchObject({ok: false, error: {code: 'config_error'}});
  expect(tryCreateRuneTree({}, {expect: [], expectMode: 'enforce'}))
    .toMatchObject({ok: false, error: {code: 'config_error'}});
});

test('public RuneSet comparison accepts runtime instances and reports rune differences using public paths', () => {
  const left = new RuneSet(fresh().runeSet), changed = fresh().runeSet;
  changed.runes[0].maxCount = 1;
  const right = new RuneSet(changed);
  expect(compareRuneSets(left, right)).toEqual({ok: true, value: {equal: false,
    path: ['runes', 'folder', 'maxCount'], expected: '(absent)', actual: '1'}});
  expect(compareRuneSets({}, right).ok).toBe(false);
});

test('builder composes multiple bases, retains empty-parent root defaults, and generates metadata', () => {
  const schema = defineRuneSet('derived_builder', [
    {BaseAlpha: {parents: [], fields: {title: {maxLength: 10}}}},
    {BaseBeta: {parents: [], fields: {enabled: 'bool'}}},
    {Entry: {extends: ['BaseBeta', 'BaseAlpha'], dataInfo: true}}
  ]);
  const definitions = schema.toRTJ().runes, entry = schema.getRune('Entry');
  expect(schema.getRune('BaseAlpha').parentIds).toEqual([0]);
  expect(schema.getRune('BaseBeta').parentIds).toEqual([0]);
  expect(definitions.find(r => r.name === 'Entry')).toMatchObject({extendIds: [1, 2], dataInfo: true});
  expect(schema.getField('title').type).toBe('str');
  const doc = unwrap(tryCreateRuneTree(schema));
  expect(doc.addData('/', {rune: entry.id, stave: 'derived', title: 'Derived', enabled: true}).ok).toBe(true);
  const saved = doc.toRTJ();
  expect(saved.data[0].rtInfo).toMatchObject({name: 'derived'});
  expect(saved.data[0].rtInfo.uniqId).toHaveLength(22);
  expect(tryCreatePortableRuneTree(saved).ok).toBe(true);
  const before = doc.toRTJ();
  expect(doc.data[0].setKey('title', 'longer than ten').ok).toBe(false);
  expect(doc.toRTJ()).toEqual(before);
});

test.each([null, [], 42, {Entry: null}])('builder rejects malformed rune entry %j', entry => {
  expect(() => defineRuneSet('invalid_builder', [entry])).toThrow(RuneTreeError);
});

test('RuneSet mismatch diagnostics bound long values while retaining the public property path', () => {
  const left = fresh().runeSet, right = fresh().runeSet;
  left.runes[0].props = {label: 'a'.repeat(200)};
  right.runes[0].props = {label: 'b'.repeat(200)};
  const before = structuredClone({left, right});
  const comparison = unwrap(compareRuneSets(left, right));
  expect(comparison).toMatchObject({equal: false, path: ['runes', 'folder', 'props', 'label']});
  for (const value of [comparison.expected, comparison.actual]) {
    expect(value).toHaveLength(120);
    expect(value.endsWith('...')).toBe(true);
  }
  expect({left, right}).toEqual(before);
});
