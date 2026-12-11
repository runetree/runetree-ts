// SPDX-License-Identifier: Apache-2.0
import {afterEach, expect, test, vi} from 'vitest';
import {RuneTree, tryCreateRuneSet, RUNETREE_SCHEMA, createInfoJD} from '../../src/index.ts';
import {STORAGE_SNAPSHOT} from '../../src/core/internal.ts';
import {setIncrementalStructure} from '../../src/tree/structure.ts';
import {processingUsage, measureProcessing, DEFAULT_PROCESSING_LIMITS} from '../../src/io/processing-limits.ts';
import {validateNativeStructuralTarget} from '../../src/tree/structural-validation.ts';
class Reference extends RuneTree {}
afterEach(() => { setIncrementalStructure(true); vi.useRealTimers(); });
const nodes = tree => { const result = []; const visit = list => list.forEach(n => {result.push(n); visit(n.branches ?? []);}); visit(tree.data); return result; };
const error = e => e ? {code:e.code, message:e.message, context:e.context, cause:error(e.cause)} : undefined;
function input(structure) {
  const item = key => ({rune: 2, stave: key, title: key});
  return { $id: RUNETREE_SCHEMA, rtInfo: createInfoJD('structure.json'), runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
    rtInfo: createInfoJD('structure'), fields: [{id: 2, key: 'title', type: 'str', required: true}], runes: [
      {id: 1, name: 'folder', parentIds: [0, 1], childIds: [1, 2, 3], fields: [2], dataInfo: true},
      {id: 2, name: 'entry', parentIds: [0, 1, 2, 3], childIds: [2], fields: [2], dataInfo: true,
        ...(structure ?? {})},
      {id: 3, name: 'list', parentIds: [0, 1], childIds: [2], fields: [2], dataInfo: true, childKeys: "indexed"},
    ]}, data: [
      {rune: 1, stave: 'left', title: 'left', branches: [
        {...item('alpha'), branches: [item('leaf')]}, item('bravo'),
        {rune: 3, stave: 'list', title: 'list', branches: [item("rtIdx0"), item("rtIdx1")]},
      ]},
      {rune: 1, stave: 'right', title: 'right', branches: [item('charlie')]},
      {rune: 3, stave: 'indexed', title: 'indexed', branches: [item("rtIdx0")]},
    ]};
}

function nativeTree(structure) {
  const wire = input(structure), tree = new RuneTree(tryCreateRuneSet(wire.runeSet).unwrap());
  const add = (records, path) => records.forEach(({branches, ...data}) => {
    const node = tree.addBranch(path, data).unwrap();
    if (branches) add(branches, node.path);
  });
  add(wire.data, '/');
  return tree;
}

test('native structural validation is eligible only for unchanged native surfaces', () => {
  const tree = nativeTree();
  const check = t => validateNativeStructuralTarget(t, nodes(t), t[STORAGE_SNAPSHOT](), t.runeSet, () => {});
  expect(check(tree)).toBe(true);
  expect(check(new Reference(input()))).toBe(false);
  tree.getBranch = tree.getBranch.bind(tree);
  expect(check(tree)).toBe(false);
});

test('native moves, renames, reorders and rejected transactions agree with constructor validation', () => {
  vi.setSystemTime(Date.parse('2026-12-07T12:00:00Z'));
  const native = nativeTree(), reference = new Reference(native[STORAGE_SNAPSHOT]());
  const original = [nodes(native), nodes(reference)], batches = [[], []];
  native.subscribe(batch => batches[0].push(batch));
  reference.subscribe(batch => batches[1].push(batch));
  const edits = [
    ['moveBranch', '/left/alpha', '/right', 0],
    ['renameBranch', '/right/alpha', 'renamed'],
    ['moveBranch', '/right/renamed', '/indexed', 0],
    ['reorderBranch', '/indexed/rtIdx0', 1],
    ['renameBranch', '/indexed/rtIdx0', 'illegal'],
    ['moveBranch', '/indexed', '/indexed/rtIdx1/leaf'],
    ['moveBranch', '/right/charlie', '/left/list', 1],
    ['reorderBranch', '/left', 2],
    ['moveBranch', '/missing', '/'],
    ['renameBranch', '/right', 'left'],
    ['reorderBranch', '/left/list/rtIdx0', 999],
  ];
  for (let round = 0; round < 5; round++) {
    for (const [method, ...args] of edits) {
      vi.setSystemTime(Date.now() + 1000);
      const before = native[STORAGE_SNAPSHOT]();
      const a = native[method](...args);
      setIncrementalStructure(false);
      const b = reference[method](...args);
      setIncrementalStructure(true);
      expect(a.ok).toBe(b.ok);
      if (!a.ok) { expect(error(a.error)).toEqual(error(b.error)); expect(native[STORAGE_SNAPSHOT]()).toEqual(before); }
      expect(native[STORAGE_SNAPSHOT]()).toEqual(reference[STORAGE_SNAPSHOT]());
      expect(batches[0].map(({revision, ...batch}) => batch)).toEqual(batches[1].map(({revision, ...batch}) => batch));
      expect(batches[0].map(batch => batch.revision - 11)).toEqual(batches[1].map(batch => batch.revision));
      for (const [i, tree] of [native, reference].entries()) {
        expect(new Set(nodes(tree))).toEqual(new Set(original[i]));
        for (const node of nodes(tree)) expect(tree.getBranch(node.path).unwrap()).toBe(node);
        const {levels, ...usage} = measureProcessing(tree[STORAGE_SNAPSHOT](), DEFAULT_PROCESSING_LIMITS, 'document');
        expect(processingUsage(tree)).toEqual(usage);
      }
    }
  }
  for (const tree of [native, reference]) {
    const before = tree[STORAGE_SNAPSHOT](), retained = nodes(tree);
    expect(tree.manage(draft => { draft.rename('/right', 'temporary'); draft.move('/temporary', '/missing'); }).ok).toBe(false);
    expect(tree[STORAGE_SNAPSHOT]()).toEqual(before);
    expect(nodes(tree)).toEqual(retained);
  }
});


test('native final-topology count refusal preserves diagnostic, data and identities', () => {
  const native = nativeTree({maxCount: 2}), reference = new Reference(native[STORAGE_SNAPSHOT]());
  const before = native[STORAGE_SNAPSHOT](), identities = nodes(native);
  const a = native.moveBranch('/right/charlie', '/left');
  const b = reference.moveBranch('/right/charlie', '/left');
  expect(a.ok).toBe(false);
  expect(error(a.error)).toEqual(error(b.error));
  expect(native[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(nodes(native)).toEqual(identities);
});
