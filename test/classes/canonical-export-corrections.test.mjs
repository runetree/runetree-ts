// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from 'vitest';
import {RuneSet, RuneTree, createInfoJD, RUNETREE_SCHEMA, RUNE_SET_SCHEMA,
  tryCreatePortableRuneTree, tryLoadSchemaDocument, exportSchemaDocument} from '../../src/index.ts';
import {compareRuneSets, Rune} from '../../src/extend.ts';
import {createEveryNode} from '../restoration.fixture.mjs';

const envelope = (runeSet, data = []) => ({$id: RUNETREE_SCHEMA,
  rtInfo: createInfoJD('canonicalDocument'), runeSet, data});
const branchRules = childKeys => new RuneSet({rtInfo: createInfoJD('branchRules'), fields: [
  {id: 2, key: 'values', type: 'ary-str'}
], runes: [
  {id: 1, name: 'folder', childKeys, childIds: [2], fields: [2]},
  {id: 2, name: 'item', parentIds: [1]},
]});
const inheritanceInput = () => ({$id: RUNE_SET_SCHEMA, rtInfo: createInfoJD('inheritedRules'), fields: [
  {id: 2, key: 'title', type: 'str', required: true, constraint: {minLength: 2}},
  {id: 3, key: 'extra', type: 'str'},
], runes: [
  {id: 1, name: 'base', fields: [2]},
  {id: 2, name: 'middle', extendIds: [1]},
  {id: 3, name: 'leaf', extendIds: [2], fields: [2, 3]},
]});
const leafExport = rules => rules.getRune('leaf').toRTJ();
const stable = tree => {
  const out = tree.toRTJ();
  expect(tryCreatePortableRuneTree(out).unwrap().toRTJ()).toEqual(out);
  return out;
};

describe('canonical empty record branches', () => {
  test.each(['named', 'indexed'])('last-child deletion omits branches immediately (%s)', childKeys => {
    const tree = new RuneTree(branchRules(childKeys));
    const parent = tree.addBranch('/', {rune: 'folder', stave: 'parent', values: []}).unwrap();
    const stave = childKeys === 'indexed' ? 'rtIdxN' : 'child';
    const child = parent.addBranch({rune: 'item', stave}).unwrap();
    expect(parent.toRTJ(true).branches).toHaveLength(1);
    expect(parent.toRTJ(false)).not.toHaveProperty('branches');
    tree.deleteBranch(child.path).unwrap();
    expect(parent.branches).toEqual([]);
    expect(parent.toRTJ(true)).not.toHaveProperty('branches');
    const out = stable(tree);
    expect(out.data[0]).not.toHaveProperty('branches');
    expect(out.data[0].values).toEqual([]);
    const explicit = structuredClone(out);
    explicit.data[0].branches = [];
    expect(new RuneTree(explicit).toRTJ()).toEqual(out);
  });

  test('move, transactions and rollback preserve canonical exports and child ordering', () => {
    const tree = new RuneTree(branchRules('named'));
    const left = tree.addBranch('/', {rune: 'folder', stave: 'left'}).unwrap();
    const right = tree.addBranch('/', {rune: 'folder', stave: 'right'}).unwrap();
    left.addBranch({rune: 'item', stave: 'first'}).unwrap();
    tree.moveBranch('/left/first', '/right').unwrap();
    expect(left.toRTJ(true)).not.toHaveProperty('branches');
    right.addBranch({rune: 'item', stave: 'second'}).unwrap();
    expect(right.toRTJ(true).branches.map(child => child.stave)).toEqual(['first', 'second']);
    const before = stable(tree);
    expect(tree.manage(draft => {
      draft.deleteBranch('/right/first');
      draft.deleteBranch('/right/second');
      draft.addBranch('/right', {rune: 'missing', stave: 'invalid'});
    }).ok).toBe(false);
    expect(tree.toRTJ()).toEqual(before);
    tree.manage(draft => {
      draft.deleteBranch('/right/first');
      draft.deleteBranch('/right/second');
    }).unwrap();
    expect(right.toRTJ(true)).not.toHaveProperty('branches');
    stable(tree);
  });

  test('ancestor export omits branches on an emptied nested parent', () => {
    const rules = new RuneSet({rtInfo: createInfoJD('nestedRules'), fields: [], runes: [
      {id: 1, name: 'folder', parentIds: [0, 1], childIds: [1]}
    ]});
    const tree = new RuneTree(rules);
    const root = tree.addBranch('/', {rune: 1, stave: 'root'}).unwrap();
    root.addBranch({rune: 1, stave: 'middle', branches: [{rune: 1, stave: 'leaf'}]}).unwrap();
    tree.deleteBranch('/root/middle/leaf').unwrap();
    expect(root.toRTJ(true).branches[0]).not.toHaveProperty('branches');
    stable(tree);
  });

  test('restoration round-trips populated and emptied parents', () => {
    class RestorableTree extends RuneTree {
      restore(document) {
        const {plan} = this.prepareRestoreDocumentWithInsertions(document, createEveryNode(document)).unwrap();
        return this.commitPreparedRestoration(plan);
      }
    }
    const tree = new RestorableTree(branchRules('named'));
    const parent = tree.addBranch('/', {rune: 1, stave: 'parent'}).unwrap();
    parent.addBranch({rune: 2, stave: 'child'}).unwrap();
    const populated = stable(tree);
    tree.deleteBranch('/parent/child').unwrap();
    const empty = stable(tree);
    tree.restore(populated).unwrap();
    expect(tree.toRTJ()).toEqual(populated);
    tree.restore(empty).unwrap();
    expect(stable(tree)).toEqual(empty);
    expect(tree.getBranch('/parent').unwrap().toRTJ(true)).not.toHaveProperty('branches');
  });
});

describe('canonical inherited field references', () => {
  test.each([false, true])('transitive fields omit redundant declarations (reversed IDs %s)', reverse => {
    const input = inheritanceInput();
    input.runes[1].fields = [2];
    if (reverse) {
      for (const rune of input.runes) {
        rune.id = 4 - rune.id;
        if (rune.extendIds) rune.extendIds = rune.extendIds.map(id => 4 - id);
      }
    }
    const original = structuredClone(input);
    const expected = new RuneSet(input).toRTJ();
    for (const runes of [input.runes, [...input.runes].reverse(), [input.runes[1], input.runes[2], input.runes[0]]]) {
      const rules = new RuneSet({...input, runes});
      expect(leafExport(rules).fields).toEqual([3]);
      expect(rules.getRune('middle').toRTJ()).not.toHaveProperty('fields');
      expect(rules.getFieldsByRune('leaf').map(field => field.id)).toEqual([0, 1, 2, 3]);
      expect(rules.toRTJ()).toEqual(expected);
      expect(new RuneSet(rules.toRTJ()).toRTJ()).toEqual(expected);
    }
    expect(input).toEqual(original);
  });

  test('independent bases union overlapping fields; only inherited fields omit fields entirely', () => {
    const input = inheritanceInput();
    input.runes[1] = {id: 2, name: 'other', fields: [2, 3]};
    input.runes[2].extendIds = [2, 1, 2];
    const rules = new RuneSet(input);
    expect(leafExport(rules)).not.toHaveProperty('fields');
    expect(leafExport(rules).extendIds).toEqual([1, 2]);
    expect(rules.getFieldsByRune('leaf').map(field => field.id)).toEqual([0, 1, 2, 3]);
  });

  test('standalone attached Runes use their RuneSet effective base fields', () => {
    const input = inheritanceInput(), rules = new RuneSet(input);
    expect(new Rune(input.runes[2], rules).toRTJ().fields).toEqual([3]);
    const attached = new Rune(input.runes[2]);
    attached.runeSet = rules;
    expect(attached.toRTJ()).toEqual(rules.getRune('leaf').toRTJ());
  });

  test('maximum-depth inheritance retains effective fields and exports no redundant references', () => {
    const input = inheritanceInput();
    input.runes = Array.from({length: 9}, (_, i) => ({id: i + 1, name: `rune${i}`, fields: [2],
      ...(i ? {extendIds: [i]} : {})}));
    const rules = new RuneSet(input), out = rules.toRTJ();
    expect(out.runes[0].fields).toEqual([2]);
    for (const rune of out.runes.slice(1)) expect(rune).not.toHaveProperty('fields');
    expect(rules.getFieldsByRune(9).map(field => field.id)).toEqual([0, 1, 2]);
    expect(new RuneSet(out).toRTJ()).toEqual(out);
  });

  test('canonical documents, schema documents, expectations and enforcement agree', () => {
    const input = inheritanceInput();
    const canonical = structuredClone(input);
    canonical.runes[2].fields = [3];
    expect(compareRuneSets(input, canonical).unwrap().equal).toBe(true);
    const document = envelope(input, [{rune: 3, stave: 'entry', title: 'Title', extra: 'Own'}]);
    const tree = tryCreatePortableRuneTree(document, {expect: canonical}).unwrap();
    const out = stable(tree);
    expect(out.runeSet.runes[2].fields).toEqual([3]);
    const record = tree.getBranch('/entry').unwrap();
    expect(record.deleteKey('title').ok).toBe(false);
    expect(record.setKey('title', 'x').ok).toBe(false);
    expect(record.setKey('title', 'Good').ok).toBe(true);
    const schema = exportSchemaDocument(tryLoadSchemaDocument(envelope(input)).unwrap());
    expect(schema.runeSet).toEqual(out.runeSet);
    expect(exportSchemaDocument(tryLoadSchemaDocument(schema).unwrap())).toEqual(schema);
  });

  test.each(['field', 'base', 'cycle', 'repeat', 'depth'])('invalid %s ancestry remains rejected', kind => {
    const input = inheritanceInput();
    if (kind === 'field') {
      input.runes[0].fields = [77]; input.runes[2].fields = [77, 3];
    } else if (kind === 'base') input.runes[1].extendIds = [4];
    else if (kind === 'cycle') input.runes[0].extendIds = [3];
    else if (kind === 'repeat') input.runes[2].extendIds = [1, 2];
    else input.runes = Array.from({length: 10}, (_, i) => ({id: i + 1, name: `rune${i}`,
      ...(i ? {extendIds: [i], fields: [2]} : {fields: [2]})}));
    const expectedRule = {field: 'runeset.ref.field', base: 'rune.extend.missing',
      cycle: 'rune.extend.cycle', repeat: 'rune.extend.repeat', depth: 'rune.extend.depth'}[kind];
    const rules = [];
    try { new RuneSet(input); } catch (error) {
      for (let cause = error; cause; cause = cause.cause) rules.push(cause.context?.rule);
    }
    expect(rules).toContain(expectedRule);
    expect(tryLoadSchemaDocument(envelope(input)).ok).toBe(false);
  });
});
