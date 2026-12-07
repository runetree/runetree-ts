// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from 'vitest';
import {RuneSet, RuneTree, defineRuneSet, createInfoJD, RUNETREE_SCHEMA, RUNE_SET_SCHEMA,
  tryParsePortableRuneTree, tryCreatePortableRuneTree, tryValidatePortableRuneTree} from '../../src/index.ts';
import {resolveRuneSetRules} from '../../src/extend.ts';
import {createEveryNode} from '../restoration.fixture.mjs';
import {mutationGuard} from '../../src/tree/mutations.ts';
import {setIncrementalStructure} from '../../src/tree/structure.ts';
const unwrap = result => { if (!result.ok) throw result.error; return result.value; };
const definition = runes => new RuneSet({rtInfo: createInfoJD('structure'), fields: [], runes});
const node = (rune, stave, branches = []) => ({rune, stave, ...(branches.length ? {branches} : {})});
const document = (set, data = []) => ({ $id: RUNETREE_SCHEMA[0],
  rtInfo: createInfoJD('structure.rtj'), runeSet: set.toRTJ(), data});
const load = (set, data) => new RuneTree(document(set, data));
const leaves = (count, rune = 1, indexed = false) => Array.from({length: count}, (_, i) => node(rune, indexed ? `rtIdx${i}` : `entry_${i}`));

describe('Rune structural cardinality and layout axes', () => {
  for (const minCount of [0, 1]) for (const maxCount of [0, 1]) for (const childKeys of ['named', 'indexed']) {
    test(`${minCount}/${maxCount}/${childKeys} at roots and under parents`, () => {
      const extra = childKeys === 'indexed' ? {childIds: [2]} : {};
      const set = definition([{id: 1, name: 'entry', minCount, maxCount, childKeys, ...extra},
        ...(childKeys === 'indexed' ? [{id: 2, name: 'leaf', parentIds: [1]}] : [])]);
      for (const count of [0, 1, 2]) {
        const valid = (!minCount || count > 0) && (!maxCount || count < 2);
        expect(tryCreatePortableRuneTree(document(set, leaves(count))).ok).toBe(valid);
      }
      const nested = definition([{id: 1, name: 'parent', childIds: [2]},
        {id: 2, name: 'entry', parentIds: [1], minCount, maxCount, childKeys,
          ...(childKeys === 'indexed' ? {childIds: [3]} : {})},
        ...(childKeys === 'indexed' ? [{id: 3, name: 'leaf', parentIds: [2]}] : [])]);
      for (const count of [0, 1, 2]) {
        expect(tryCreatePortableRuneTree(document(nested, [node(1, 'parent', leaves(count, 2))])).ok)
          .toBe((!minCount || count > 0) && (!maxCount || count < 2));
      }
    });
  }
  test('default export omission, local inheritance and resolved values', () => {
    const set = definition([{id: 1, name: 'base', minCount: 1, maxCount: 1, childKeys: 'indexed', childIds: [3]},
      {id: 2, name: 'derived', extendIds: [1]}, {id: 3, name: 'leaf', parentIds: [1]}]);
    const derived = set.getRune(2);
    expect([derived.minCount, derived.maxCount, derived.childKeys]).toEqual([0, 0, 'named']);
    expect(set.toRTJ().runes[1]).not.toHaveProperty('minCount');
    expect(set.toRTJ().runes[1]).not.toHaveProperty('maxCount');
    expect(set.toRTJ().runes[1]).not.toHaveProperty('childKeys');
    expect(set.toRTJ().runes[0]).toMatchObject({minCount: 1, maxCount: 1, childKeys: 'indexed'});
    const rules = resolveRuneSetRules(set);
    expect(rules).not.toHaveProperty('formatVersion');
    expect(rules.runes[1]).toMatchObject({minCount: 0, maxCount: 0, childKeys: 'named'});
    const explicit = definition([{id: 1, name: 'entry', minCount: 0, maxCount: 0, childKeys: 'named'}]);
    expect(explicit.toRTJ().runes).toEqual(definition([{id: 1, name: 'entry'}]).toRTJ().runes);
  });
  test('strict builder properties and types; old rule has no alias', () => {
    for (const invalid of [{rule: 'zero_plus'}, {repeatble: true}, {minCount: null}, {maxCount: false}, {childKeys: 'other'}]) {
      expect(() => defineRuneSet('structure', [{entry: invalid}])).toThrow();
      expect(() => definition([{id: 1, name: 'entry', ...invalid}])).toThrow();
    }
    const set = defineRuneSet('structure', [{entry: {minCount: 1, maxCount: 1}}]);
    expect(set.toRTJ()).toMatchObject({ $id: RUNE_SET_SCHEMA});
    expect(set.toRTJ().runes[0]).toMatchObject({minCount: 1, maxCount: 1});
  });
  test('minCount roots reject empty construction, complete initial forest succeeds', () => {
    const set = definition([{id: 1, name: 'entry', minCount: 1}]);
    expect(() => new RuneTree(set)).toThrow();
    expect(load(set, leaves(1)).data).toHaveLength(1);
  });
});

describe('minCount cycles', () => {
  test('rejects minCount self-recursion and unused mandatory cycles deterministically', () => {
    expect(() => definition([{id: 1, name: 'entry', minCount: 1, parentIds: [0, 1], childIds: [1]}])).toThrow();
    expect(() => definition([{id: 1, name: 'entry', childIds: [2]},
      {id: 2, name: 'alpha', parentIds: [1, 3], childIds: [3], minCount: 1},
      {id: 3, name: 'bravo', parentIds: [2], childIds: [2], minCount: 1}])).toThrow();
  });
  test('accepts optional recursion and cycles with an optional edge', () => {
    const set = definition([{id: 1, name: 'alpha', parentIds: [0, 2], childIds: [2]},
      {id: 2, name: 'bravo', parentIds: [1], childIds: [1], minCount: 1}]);
    expect(load(set, [node(1, 'alpha', [node(2, 'bravo')])])).toBeDefined();
  });
});

describe('nested indexed lists and edits', () => {
  for (const rowRequired of [false, true]) for (const cellRequired of [false, true]) {
    test(`nested nonempty axes ${rowRequired}/${cellRequired}`, () => {
      const set = definition([{id: 1, name: 'board', minCount: 1, maxCount: 1, childKeys: 'indexed', childIds: [2]},
        {id: 2, name: 'row', minCount: Number(rowRequired), parentIds: [1], childKeys: 'indexed', childIds: [3]},
        {id: 3, name: 'cell', minCount: Number(cellRequired), parentIds: [2]}]);
      expect(tryCreatePortableRuneTree(document(set, [node(1, 'board')])).ok).toBe(!rowRequired);
      expect(tryCreatePortableRuneTree(document(set, [node(1, 'board', [node(2, 'rtIdx0')])])).ok).toBe(!cellRequired);
      const doc = load(set, [node(1, 'board', [node(2, 'rtIdx0', [node(3, 'rtIdx0')])])]);
      expect(unwrap(doc.getBranch('/board/0/0')).runeId).toBe(3);
      const before = doc.toRTJ(), unchanged = mutationGuard([doc, ...doc.data]);
      expect(doc.deleteBranch('/board/0/0').ok).toBe(!cellRequired);
      if (cellRequired) { expect(doc.toRTJ()).toEqual(before); expect(unchanged()).toBe(true); }
    });
  }
  test.each([true, false])('incremental/full mutation checks %s', incremental => {
    setIncrementalStructure(incremental);
    try {
      const set = definition([{id: 1, name: 'board', childKeys: 'indexed', childIds: [2]},
        {id: 2, name: 'row', parentIds: [1], minCount: 1, childKeys: 'indexed', childIds: [3]},
        {id: 3, name: 'cell', parentIds: [2]}]);
      const doc = load(set, [node(1, 'first', [node(2, 'rtIdx0'), node(2, 'rtIdx1')]), node(1, 'second', [node(2, 'rtIdx0')])]);
      expect(doc.renameBranch('/first/0', 'other').ok).toBe(false);
      expect(doc.reorderBranch('/first/0', 1).ok).toBe(true);
      expect(doc.moveBranch('/first/0', '/second').ok).toBe(true);
      expect(doc.data[0].branches[0].stave).toBe('rtIdx0');
      const before = doc.toRTJ(), unchanged = mutationGuard([doc, ...doc.data]);
      expect(doc.moveBranch('/first/0', '/second').ok).toBe(false);
      expect(doc.deleteBranch('/first/0').ok).toBe(false);
      expect(doc.toRTJ()).toEqual(before); expect(unchanged()).toBe(true);
    } finally { setIncrementalStructure(true); }
  });
  test('indexed Single Rune child is independent of indexing', () => {
    const set = definition([{id: 1, name: 'board', childKeys: 'indexed', childIds: [2]},
      {id: 2, name: 'row', parentIds: [1], maxCount: 1}]);
    const doc = load(set, [node(1, 'board', [node(2, 'rtIdx0')])]);
    expect(doc.data[0].addBranch(node(2, 'ignored')).ok).toBe(false);
    expect(() => definition([{id: 1, name: 'badlist', childKeys: 'indexed'}])).toThrow();
  });
});

describe('strict portable schema identity checks', () => {
  const fresh = () => document(definition([{id: 1, name: 'entry'}]), leaves(1));
  const edits = [
    d => { delete d.$id; }, d => { d.$id = 'urn:unsupported'; },
    d => { delete d.runeSet.$id; }, d => { d.runeSet.$id = 'urn:unsupported-set'; },
    d => { d.runeSet.runes[0].rule = 'zero_plus'; },
    d => { d.formatVersion = 2; }, d => { d.runeSet.formatVersion = 2; }
  ];
  test.each(edits.map((edit,i) => [i,edit]))('rejects marker/declaration mismatch %s through all portable paths', (_, edit) => {
    const doc = fresh(); edit(doc);
    expect(tryCreatePortableRuneTree(doc).ok).toBe(false);
    expect(tryParsePortableRuneTree(JSON.stringify(doc)).ok).toBe(false);
    expect(tryValidatePortableRuneTree(JSON.stringify(doc)).ok).toBe(false);
  });
  test('round trip preserves domain revision without instance format metadata', () => {
    const doc = fresh(); doc.runeSet.version = 17;
    const result = unwrap(tryParsePortableRuneTree(JSON.stringify(doc)));
    expect(result.toRTJ()).toMatchObject({runeSet: {$id: RUNE_SET_SCHEMA, version: 17}});
    expect(result.toRTJ()).not.toHaveProperty('formatVersion');
    expect(result.toRTJ().runeSet).not.toHaveProperty('formatVersion');
    expect(tryParsePortableRuneTree(JSON.stringify(result.toRTJ())).ok).toBe(true);
  });
});


class Restorable extends RuneTree {
  replace(target) { return this.prepareRestoreDocumentWithInsertions(target, createEveryNode(target)); }
  commit(plan) { return this.commitPreparedRestoration(plan); }
}
test('atomic final-topology replacement preserves Required Single Rune constraints and validates before publishing', () => {
  const set = definition([{id:1,name:'entry',minCount: 1,maxCount: 1}]);
  const doc = new Restorable(document(set, [node(1,'original')]));
  const batches = []; doc.subscribe(batch => batches.push(batch));
  const target = doc.toRTJ(); target.data = [node(1,'replacement')];
  const before = doc.toRTJ(), unchanged = mutationGuard([doc, ...doc.data]);
  const prepared = unwrap(doc.replace(target));
  expect(doc.toRTJ()).toEqual(before); expect(unchanged()).toBe(true);
  expect(doc.commit(prepared.plan).ok).toBe(true);
  expect(doc.data[0].stave).toBe('replacement');
  const invalid = doc.toRTJ(); invalid.data = [];
  expect(doc.replace(invalid).ok).toBe(false);
  const old = doc.toRTJ(); old.formatVersion = 1;
  expect(doc.replace(old).ok).toBe(false);
  expect(doc.data[0].stave).toBe('replacement');
  expect(batches).toHaveLength(1);
  expect(batches[0].revision).toBe(1);
});
test('domain version policies cannot waive schema identity checks', () => {
  const set = definition([{id:1,name:'entry'}]), doc = document(set, leaves(1));
  for (const expectMode of ['exact','enforce']) {
    expect(tryCreatePortableRuneTree(doc, {expect:set.toRTJ(),expectMode,versionPolicy:'ignore'}).ok).toBe(true);
    const invalid = structuredClone(doc); invalid.$id='urn:unsupported';
    expect(tryCreatePortableRuneTree(invalid, {expect:set.toRTJ(),expectMode,versionPolicy:'ignore'}).ok).toBe(false);
  }
});
test('global minCount constraints count actual IDs independently under each eligible parent', () => {
  const set = definition([{id:1,name:'first',childIds:[3]}, {id:2,name:'second',childIds:[3]},
    {id:3,name:'entry',parentIds:[1,2],minCount: 1}, {id:4,name:'derived',extendIds:[3],parentIds:[1]}]);
  expect(tryCreatePortableRuneTree(document(set,[node(1,'first',[node(3,'entry')]),node(2,'second')])).ok).toBe(false);
  expect(tryCreatePortableRuneTree(document(set,[node(1,'first',[node(3,'entry')]),node(2,'second',[node(3,'entry')])])).ok).toBe(true);
  expect(load(set,[]).data).toHaveLength(0);
});

test('derived Rune instances cannot satisfy an actual minCount base ID', () => {
  const set = definition([{id:1,name:'parent',childIds:[2,3]},
    {id:2,name:'base',parentIds:[1],minCount: 1},
    {id:3,name:'derived',parentIds:[1],extendIds:[2]}]);
  expect(tryCreatePortableRuneTree(document(set,[node(1,'parent',[node(3,'derived')])])).ok).toBe(false);
  expect(tryCreatePortableRuneTree(document(set,[node(1,'parent',[node(2,'base'),node(3,'derived')])])).ok).toBe(true);
});
test('standalone declarations reject conflicting markers before builder normalization', () => {
  const input = {$id:'urn:unsupported',rtInfo:createInfoJD('structure'),fields:[],runes:[{id:1,name:'entry'}]};
  expect(() => new RuneSet(input)).toThrow();
  expect(() => new RuneTree(input)).toThrow();
});
