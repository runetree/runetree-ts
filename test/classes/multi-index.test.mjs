// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from 'vitest';
import {RuneTree} from '../../src/internal.ts';
import {STORAGE_SNAPSHOT} from '../../src/core/internal.ts';
import fixture from '../json/rtj/test-file-a.json';
import Ajv from 'ajv';
import schema from '../../src/schema/rune-set-schema.json';
import {tryCreatePortableRuneTree, tryParsePortableRuneTree} from '../../src/index.ts';

function input(children = []) {
  const jd = structuredClone(fixture);
  jd.runeSet.runes = [
    {id: 1, name: 'list', fields: [2], childIds: [2, 3], childKeys: 'indexed', parentIds: [0]},
    {id: 2, name: 'paragraph', fields: [2], parentIds: [1]},
    {id: 3, name: 'image', fields: [2], parentIds: [1]}
  ];
  jd.data = [{rune: 1, stave: 'list', title: 'List', branches: children}];
  return jd;
}
const child = (rune, stave) => ({rune, stave, title: String(rune)});
const list = doc => doc.getBranch('/list').value;
const snapshot = doc => doc[STORAGE_SNAPSHOT]();

describe('mixed indexed children and live append', () => {
  test('direct, document and sequential draft adds own inputs and return canonical identities', () => {
    const doc = new RuneTree(input()), supplied = child(2, 'rtIdxN');
    expect(list(doc).addBranch(supplied).ok).toBe(true);
    expect(supplied.stave).toBe('rtIdxN');
    expect(doc.addBranch('/list', child(3, 'rtIdxN')).ok).toBe(true);
    const result = doc.manage(draft => {
      expect(draft.addBranch('/list', child(2, 'rtIdxN')).stave).toBe('rtIdx2');
      expect(draft.addBranch('/list', child(3, 'rtIdxN')).stave).toBe('rtIdx3');
    });
    expect(result.ok).toBe(true);
    expect(list(doc).branches.map(x => x.runeId)).toEqual([2, 3, 2, 3]);
    expect(list(doc).getBranchStaves()).toEqual(['rtIdx0', 'rtIdx1', 'rtIdx2', 'rtIdx3']);
    expect(doc.getBranch('/list/1').value.runeId).toBe(3);
    expect(new RuneTree(snapshot(doc))[STORAGE_SNAPSHOT]()).toEqual(snapshot(doc));
  });
  test('per-type minimum and maximum remain independent and failed adds consume no position', () => {
    const jd = input([child(2, 'rtIdx0')]);
    Object.assign(jd.runeSet.runes[1], {minCount: 1, maxCount: 1});
    Object.assign(jd.runeSet.runes[2], {maxCount: 2});
    const doc = new RuneTree(jd), before = snapshot(doc);
    expect(list(doc).addBranch(child(2, 'rtIdxN')).ok).toBe(false);
    expect(list(doc).deleteBranch('rtIdx0').ok).toBe(false);
    expect(snapshot(doc)).toEqual(before);
    expect(list(doc).addBranch(child(3, 'rtIdxN')).ok).toBe(true);
    expect(list(doc).addBranch(child(3, 'rtIdxN')).ok).toBe(true);
    expect(list(doc).addBranch(child(3, 'rtIdxN')).ok).toBe(false);
    expect(list(doc).getBranchStaves()).toEqual(['rtIdx0', 'rtIdx1', 'rtIdx2']);
  });
  test('removal reindexes across types and rollback restores retained identities', () => {
    const doc = new RuneTree(input([child(2, 'rtIdx0'), child(3, 'rtIdx1'), child(2, 'rtIdx2')]));
    const retained = list(doc).branches[1];
    expect(list(doc).deleteBranch('rtIdx0').ok).toBe(true);
    expect(list(doc).branches[0]).toBe(retained);
    expect(retained.stave).toBe('rtIdx0');
    const before = snapshot(doc);
    expect(doc.manage(draft => {
      draft.addBranch('/list', child(3, 'rtIdxN'));
      throw Error('rollback');
    }).ok).toBe(false);
    expect(snapshot(doc)).toEqual(before);
    expect(list(doc).branches[0]).toBe(retained);
  });
  test('portable construction and nested additions do not expand the token', () => {
    expect(() => new RuneTree(input([child(2, 'rtIdxN')]))).toThrow();
    const doc = new RuneTree(input());
    expect(doc.addBranch('/', {...input([child(2, 'rtIdxN')]).data[0], stave: 'other'}).ok).toBe(false);
    expect(list(doc).getBranch('rtIdxN').ok).toBe(false);
    expect(list(doc).addBranch(child(2, 'rtIdx0')).ok).toBe(true);
    expect(list(doc).updateBranch('rtIdxN', child(2, 'rtIdxN')).ok).toBe(false);
    expect(list(doc).addBranch(child(3, 'rtIdxN')).ok).toBe(true);
    expect(list(doc).updateBranch(0, {title: 'updated by index'}).ok).toBe(true);
    expect(list(doc).getBranch(0).value.getKey('title').value).toBe('updated by index');
    const removed = list(doc).deleteBranch(0);
    expect(removed.ok).toBe(true);
    expect(removed.value.stave).toBe('rtIdx0');
    expect(list(doc).getBranchStaves()).toEqual(['rtIdx0']);
    expect(list(doc).getBranch(0).value.isRune('image')).toBe(true);
    expect(list(doc).deleteBranch(-1).ok).toBe(false);
    expect(list(doc).deleteBranch(1.5).ok).toBe(false);
    expect(list(doc).deleteBranch(5).ok).toBe(false);
  });
  test('named parents retain the literal token', () => {
    const jd = input();
    delete jd.runeSet.runes[0].childKeys;
    const doc = new RuneTree(jd);
    expect(list(doc).addBranch(child(3, 'rtIdxN')).ok).toBe(true);
    expect(list(doc).getBranch('rtIdxN').value.stave).toBe('rtIdxN');
    expect(new RuneTree(snapshot(doc))[STORAGE_SNAPSHOT]()).toEqual(snapshot(doc));
  });
  test('processing-budget rejection preserves state and the next append position', () => {
    const doc = new RuneTree(input(), {limits: {maxRecords: 2}});
    expect(list(doc).addBranch(child(2, 'rtIdxN')).ok).toBe(true);
    const before = snapshot(doc);
    expect(list(doc).addBranch(child(3, 'rtIdxN')).ok).toBe(false);
    expect(snapshot(doc)).toEqual(before);
    expect(list(doc).deleteBranch('rtIdx0').ok).toBe(true);
    expect(list(doc).addBranch(child(3, 'rtIdxN')).ok).toBe(true);
    expect(list(doc).getBranchStaves()).toEqual(['rtIdx0']);
  });
  test.each([[], [2, 2], [2, 9]])('invalid child declarations %j remain invalid', ids => {
    const jd = input(); jd.runeSet.runes[0].childIds = ids;
    expect(() => new RuneTree(jd)).toThrow();
  });
  test('parent permissions and global continuity remain authoritative', () => {
    const jd = input([child(3, 'rtIdx0')]);
    jd.runeSet.runes[2].parentIds = [2];
    expect(() => new RuneTree(jd)).toThrow();
    expect(() => new RuneTree(input([child(2, 'rtIdx0'), child(3, 'rtIdx2')]))).toThrow();
  });
  test('schema shape, raw readers and normalized stored values are separate checks', () => {
    const jd = input([child(2, 'rtIdx0'), child(3, 'rtIdx1'), child(2, 'rtIdx2')]);
    const validate = new Ajv({strict: false}).compile(schema);
    expect(validate(jd.runeSet)).toBe(true);
    expect(tryCreatePortableRuneTree(jd).ok).toBe(true);
    const parsed = tryParsePortableRuneTree(JSON.stringify(jd));
    expect(parsed.ok).toBe(true);
    expect(list(parsed.value).branches.map(x => [x.runeId, x.stave, x.getKey('title').value]))
      .toEqual([[2, 'rtIdx0', '2'], [3, 'rtIdx1', '3'], [2, 'rtIdx2', '2']]);
    jd.runeSet.runes[0].childIds = [];
    expect(validate(jd.runeSet)).toBe(false);
  });
  test('reorder and cross-parent moves preserve mixed identities and canonical effects', () => {
    const jd = input([child(2, 'rtIdx0'), child(3, 'rtIdx1')]);
    jd.data.push({...jd.data[0], stave: 'other', branches: []});
    const doc = new RuneTree(jd), image = list(doc).branches[1], events = [];
    doc.subscribe(batch => events.push(batch));
    expect(doc.reorderBranch('/list/rtIdx1', 0).ok).toBe(true);
    expect(list(doc).branches[0]).toBe(image);
    expect(doc.moveBranch('/list/rtIdx0', '/other').ok).toBe(true);
    expect(doc.getBranch('/other/rtIdx0').value).toBe(image);
    expect(list(doc).getBranchStaves()).toEqual(['rtIdx0']);
    expect(list(doc).addBranch(child(3, 'rtIdxN')).ok).toBe(true);
    expect(JSON.stringify(events)).not.toContain('rtIdxN');
    const count = events.length;
    expect(list(doc).addBranch(child(1, 'rtIdxN')).ok).toBe(false);
    expect(events).toHaveLength(count);
  });
});
