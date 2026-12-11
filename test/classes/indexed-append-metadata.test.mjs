// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from 'vitest';
import {RUNETREE_SCHEMA, RUNE_SET_SCHEMA, tryCreatePortableRuneTree} from '../../src/index.ts';

const info = name => ({name, uniqId: '12345678-1234-4234-8234-123456789abc', created: 0, modified: 0}),
  recordInfo = (name, uniqId = 'EjRWeBI0QjSCNBI0VniavA') => ({name, uniqId, created: 1, modified: 1}),
  ALL_ZERO = 'AAAAAAAAAAAAAAAAAAAAAA';

function tree(childKeys) {
  return tryCreatePortableRuneTree({$id: RUNETREE_SCHEMA, rtInfo: info('append'), runeSet: {$id: RUNE_SET_SCHEMA,
    rtInfo: info('append'), fields: [], runes: [{id: 1, name: 'list', childIds: [2], ...(childKeys ? {childKeys} : {})},
      {id: 2, name: 'item', parentIds: [1], dataInfo: true}]},
  data: [{rune: 1, stave: 'list'}]}).unwrap();
}

test.each([
  ['valid metadata', recordInfo('rtIdx0')],
  ['metadata named rtIdxN', recordInfo('rtIdxN')],
  ['all-zero identity', recordInfo('rtIdx0', ALL_ZERO)]
])('rtIdxN append under an indexed parent rejects %s', (_name, rtInfo) => {
  const doc = tree('indexed'), before = doc.toRTJ();
  for (const add of [() => doc.addBranch('/list', {rune: 2, stave: 'rtIdxN', rtInfo}),
    () => doc.getBranch('/list').value.addBranch({rune: 2, stave: 'rtIdxN', rtInfo}),
    () => doc.manage(draft => { draft.addBranch('/list', {rune: 2, stave: 'rtIdxN', rtInfo}); })]) {
    const result = add();
    expect(result.ok).toBe(false);
    expect(result.error.message).toContain('record.child.append-info');
    expect(doc.toRTJ()).toEqual(before);
  }
});

test('rtIdxN append without rtInfo creates metadata for the assigned stave', () => {
  const doc = tree('indexed'), node = doc.addBranch('/list', {rune: 2, stave: 'rtIdxN'}).unwrap();
  expect(node.stave).toBe('rtIdx0');
  expect(node.rtInfo.name).toBe('rtIdx0');
});

test('rtIdxN under a named parent is a literal stave that keeps supplied metadata', () => {
  const doc = tree(), rtInfo = recordInfo('rtIdxN'), node = doc.addBranch('/list', {rune: 2, stave: 'rtIdxN', rtInfo}).unwrap();
  expect(node.stave).toBe('rtIdxN');
  expect(node.rtInfo).toEqual(rtInfo);
});
