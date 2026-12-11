// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import {readFileSync} from 'node:fs';
import {expect, test} from 'vitest';
import {RuneTree, createInfoJD, tryCreatePortableRuneTree,
  tryParsePortableRuneTree, tryLoadSchemaDocument, tryCreateRuneSet} from '../../src/index.ts';
import {UUID} from '../../src/util/std-funcs.ts';
import {canonicalRuneSet} from '../fixtures/canonical-rune-set.mjs';

const fresh = () => JSON.parse(readFileSync(new URL('./minimal-document.fixture.json', import.meta.url), 'utf8'));
const maxTime = 8640000000000000;

test.each(['ary-num', 'obj-num'])('%s reloads raised-budget exports at and beyond the old cap', type => {
  const rules = canonicalRuneSet('collectionRules', [{id: 2, key: 'values', type, required: true,
    constraint: type === 'ary-num' ? {maxItems: 5000} : {maxProperties: 5000}}], [{id: 1, name: 'entry', fields: [2]}]);
  for (const count of [4096, 4097, 5000]) {
    const tree = new RuneTree(rules, {limits: {maxCollectionEntries: 5000}});
    const values = type === 'ary-num' ? Array(count).fill(1)
      : Object.fromEntries(Array.from({length: count}, (_, i) => ['key' + i, i]));
    tree.addBranch('/', {rune: 'entry', stave: 'entry', values}).unwrap();
    const input = tree.toRTJ();
    expect(tryParsePortableRuneTree(JSON.stringify(input), {limits: {maxCollectionEntries: 5000}}).unwrap().toRTJ()).toEqual(input);
    if (count > 4096) {
      const refused = tryCreatePortableRuneTree(input);
      expect(refused.ok).toBe(false);
      expect(refused.error.code).toBe('processing_limit');
    }
    const over = type === 'ary-num' ? [...values, 1] : {...values, extra: 1};
    if (count === 5000) expect(tree.data[0].setKey('values', over).ok).toBe(false);
  }
});

test.each([-maxTime, -1, 0, 1, maxTime])('metadata preserves Unix milliseconds %s in every role', time => {
  const doc = fresh(); doc.runeSet.runes[0].dataInfo = true;
  doc.data[0].rtInfo = createInfoJD(doc.data[0].stave, true);
  for (const info of [doc.rtInfo, doc.runeSet.rtInfo, doc.data[0].rtInfo]) {
    info.created = time; info.modified = time === 0 ? 0 : -time;
  }
  const result = tryParsePortableRuneTree(JSON.stringify(doc)).unwrap().toRTJ();
  expect(result.rtInfo).toEqual(doc.rtInfo);
  expect(result.runeSet.rtInfo).toEqual(doc.runeSet.rtInfo);
  expect(result.data[0].rtInfo).toEqual(doc.data[0].rtInfo);
  doc.data = [];
  expect(tryLoadSchemaDocument(doc).ok).toBe(true);
});

test.each([-maxTime - 1, maxTime + 1, 0.5, Infinity, NaN])('rejects out-of-domain metadata time %s', time => {
  for (const role of ['document', 'runeset', 'record']) {
    const doc = fresh(); doc.data[0].rtInfo = createInfoJD(doc.data[0].stave, true);
    const info = role === 'document' ? doc.rtInfo : role === 'runeset' ? doc.runeSet.rtInfo : doc.data[0].rtInfo;
    info.created = time;
    expect(tryCreatePortableRuneTree(doc).ok).toBe(false);
  }
});

test.each(['x', 'Reading list 📚', 'CON', 'folder/name', 'a.json', 'name: "quoted"'])('document display label %s round-trips and can be edited', name => {
  const doc = fresh(); doc.rtInfo.name = name;
  const tree = tryCreatePortableRuneTree(doc).unwrap();
  expect(tree.toRTJ().rtInfo.name).toBe(name);
  expect(tree.setNameLang(name + '!').ok).toBe(true);
  expect(tryParsePortableRuneTree(JSON.stringify(tree.toRTJ())).unwrap().rtInfo.name).toBe(name + '!');
});

test.each(['', '\ud800'])('invalid display label is rejected without changing the document', name => {
  const doc = fresh(); const tree = tryCreatePortableRuneTree(doc).unwrap(); const before = tree.toRTJ();
  expect(tree.setNameLang(name).ok).toBe(false);
  expect(tree.toRTJ()).toEqual(before);
  doc.rtInfo.name = name;
  expect(tryCreatePortableRuneTree(doc).ok).toBe(false);
});

test.each([false, true])('record metadata policy validates before persistence (dataInfo=%s)', dataInfo => {
  const doc = fresh(); doc.runeSet.runes[0].dataInfo = dataInfo;
  const info = createInfoJD(doc.data[0].stave, true); doc.data[0].rtInfo = info;
  expect(tryCreatePortableRuneTree(doc).unwrap().toRTJ().data[0].rtInfo).toEqual(dataInfo ? info : undefined);
  doc.data[0].rtInfo = {...info, name: 'different'};
  expect(tryCreatePortableRuneTree(doc).ok).toBe(false);
  // Canonical encoding alone is insufficient: these bits encode an unsupported UUID version.
  doc.data[0].rtInfo = {...info, uniqId: '_____________________w'};
  expect(tryCreatePortableRuneTree(doc).ok).toBe(false);
  doc.data[0].rtInfo = {...info, uniqId: UUID.GetEmpty(true)};
  expect(tryCreatePortableRuneTree(doc).ok).toBe(false);
  delete doc.data[0].rtInfo;
  // Stored files must carry metadata for tracked runes; readers never generate it.
  const omitted = tryCreatePortableRuneTree(doc);
  expect(omitted.ok).toBe(!dataInfo);
  if (dataInfo) {
    expect(omitted.error.context.rule).toBe('record.info.required');
    doc.data[0].rtInfo = info;
  }
  const output = tryCreatePortableRuneTree(doc).unwrap().toRTJ();
  expect(Boolean(output.data[0].rtInfo)).toBe(dataInfo);
  expect(tryCreatePortableRuneTree(output).unwrap().toRTJ()).toEqual(output);
});

test('system-oriented rune and stave fields take no constraint', () => {
  for (const [type, constraint] of [['rune', {minimum: 0}], ['rune', {enum: [1]}], ['stave', {maxLength: 8}],
    ['stave', {const: 'ab'}]]) {
    const doc = fresh(); doc.runeSet.fields = [{id: 2, key: 'system', type, constraint}];
    const result = tryCreatePortableRuneTree(doc);
    expect(result.ok).toBe(false);
  }
});

test('rune fields may list the implicit system fields 0 and 1 once; they are never emitted', () => {
  const doc = fresh(); doc.runeSet.runes[0].fields = [0, 1, ...(doc.runeSet.runes[0].fields ?? [])];
  const output = tryCreatePortableRuneTree(doc).unwrap().toRTJ();
  expect(output.runeSet.runes[0].fields ?? []).not.toContain(0);
  expect(output.runeSet.runes[0].fields ?? []).not.toContain(1);
  doc.runeSet.runes[0].fields = [0, 0];
  expect(tryCreatePortableRuneTree(doc).ok).toBe(false);
});

test('system-oriented types remain usable on user fields without reference semantics', () => {
  const doc = fresh(); doc.runeSet.fields = [{id: 2, key: 'customRune', type: 'rune'}, {id: 3, key: 'customStave', type: 'stave'}];
  doc.runeSet.runes[0].fields = [2, 3]; doc.data = [{rune: 1, stave: 'entry', customRune: -2, customStave: 'customKey'}];
  expect(tryCreatePortableRuneTree(doc).unwrap().toRTJ().data).toEqual(doc.data);
});

test('repeated ancestry stays illegal and property precedence is independent of base order', () => {
  const doc = fresh(); doc.data = []; doc.runeSet.runes = [
    {id: 1, name: 'baseOne', props: {color: 'one'}}, {id: 2, name: 'baseTwo', props: {color: 'two'}},
    {id: 3, name: 'derived', extendIds: [2, 1]}
  ];
  for (const bases of [[1, 2], [2, 1]]) {
    doc.runeSet.runes[2].extendIds = bases;
    expect(tryCreateRuneSet(doc.runeSet).unwrap().getRune(3).props.color).toBe('two');
  }
  doc.runeSet.runes[2].props = {color: 'own'};
  expect(tryCreateRuneSet(doc.runeSet).unwrap().getRune(3).props.color).toBe('own');
  doc.runeSet.runes[1].extendIds = [1];
  expect(tryCreateRuneSet(doc.runeSet).ok).toBe(false);
});
