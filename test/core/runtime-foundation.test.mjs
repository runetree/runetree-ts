// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, expect, test, vi} from 'vitest';
import {RuneTree, RuneData, Rune, RuneField, createInfoJD, RUNETREE_SCHEMA} from '../../src/internal.ts';
import {runeField, editableRuneKeys, fieldValidator, registerRuneAccess, registerFieldAccess} from '../../src/runeset/rune-set-access.ts';
import {registerMutationCommit} from '../../src/tree/storage-commit.ts';
import {commitMutation} from '../../src/tree/mutations.ts';
import {resultOk} from '../../src/util/error.ts';

const unwrap = r => {if (!r.ok) throw r.error; return r.value;};
const input = () => ({ $id: RUNETREE_SCHEMA[0], rtInfo: createInfoJD('runtime.json'),
  runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", rtInfo: createInfoJD('runtime_description'), fields: [
    {id: 2, key: 'position', type: 'ary-num'}, {id: 3, key: 'speed', type: 'numb', constraint: {minimum: 0}}
  ], runes: [{id: 1, name: 'actor', fields: [2, 3], parentIds: [0, 1], childIds: [1], dataInfo: true}]},
  data: [{rune: 1, stave: 'actor_one', position: [1, 2, 3], speed: 1}]});
class PreparedNode extends RuneData {
  prepare(key, value) {return this.prepareSetKey(key, value);}
  commit(plan) {return this.commitPreparedMutation(plan);}
}
class PreparedDocument extends RuneTree {
  createDataNode(...args) {return new PreparedNode(...args);}
}
afterEach(() => {vi.restoreAllMocks(); });

test('internal reusable views cannot poison copied public maps or validator wrappers', () => {
  const doc = new RuneTree(input()), node = doc.data[0], entity = node.runeDefinition;
  const item = runeField(entity, 'speed'), publicMap = entity.fieldRefs, publicValidator = item.validator;
  delete publicMap.speed;
  publicValidator.isValue = () => true;
  expect(fieldValidator(item)).toBe(fieldValidator(item));
  expect(Object.isFrozen(fieldValidator(item))).toBe(true);
  expect(item.validator).not.toBe(item.validator);
  expect(node.setKey('speed', -1).ok).toBe(false);
  expect(node.setKey('speed', 2).ok).toBe(true);
  expect(editableRuneKeys(entity)).toEqual(['position', 'speed']);
  expect(Object.isFrozen(editableRuneKeys(entity))).toBe(true);
});

test('registration cannot replace an initialized built-in field or validator capability', () => {
  const node = new RuneTree(input()).data[0], entity = node.runeDefinition, item = runeField(entity, 'speed');
  registerRuneAccess(entity, {prototype: Rune.prototype,
    getter: Object.getOwnPropertyDescriptor(Rune.prototype, 'fieldRefs').get,
    field: () => undefined, keys: () => []});
  registerFieldAccess(item, {prototype: RuneField.prototype,
    getter: Object.getOwnPropertyDescriptor(RuneField.prototype, 'validator').get,
    validator: () => ({input: v => v, isValue: () => true})});
  expect(runeField(entity, 'speed')).toBe(item);
  expect(node.setKey('speed', -1).ok).toBe(false);
  expect(node.updateKeys({speed: 2}).ok).toBe(true);
});

test('wide keyed lookup preserves public-map detachment, constraints and unknown-key policy', () => {
  const source=input();
  for(let i=4;i<26;i++){
    source.runeSet.fields.push({id:i,key:`extra_${i}`,type:'numb'});
    source.runeSet.runes[0].fields.push(i);
  }
  const node=new RuneTree(source).data[0],copy=node.runeDefinition.fieldRefs;
  delete copy.speed;
  expect(node.setKey('speed',2).ok).toBe(true);
  expect(node.setKey('speed',-1).ok).toBe(false);
  expect(unwrap(node.getKey('speed'))).toBe(2);
  expect(node.updateKeys({speed:3,unknown:99}).ok).toBe(true);
  expect(node.data.speed).toBe(3);
  expect(node.data).not.toHaveProperty('unknown');
  expect(runeField(node.runeDefinition,'missing')).toBeUndefined();
});

test.each([2,24])('prototype getter overrides retain legacy dispatch with %i editable fields', width => {
  const source=input();
  for(let i=4;i<width+2;i++){
    source.runeSet.fields.push({id:i,key:`extra_${i}`,type:'numb'});
    source.runeSet.runes[0].fields.push(i);
  }
  const doc = new RuneTree(source), node = doc.data[0];
  const getter = Object.getOwnPropertyDescriptor(Rune.prototype, 'fieldRefs').get;
  const spy = vi.spyOn(Rune.prototype, 'fieldRefs', 'get').mockImplementation(function () {return getter.call(this);});
  expect(node.setKey('speed', 2).ok).toBe(true);
  expect(spy).toHaveBeenCalledTimes(2);
  spy.mockClear();
  expect(node.updateKeys({speed: 3}).ok).toBe(true);
  expect(spy).toHaveBeenCalledTimes(2);
  spy.mockImplementation(() => {throw Error('getter failure');});
  expect(() => node.setKey('speed', 4)).toThrow('getter failure');
});

test('validator getter overrides and changing output availability preserve legacy dispatch', () => {
  const doc = new RuneTree(input()), node = doc.data[0];
  const getter = Object.getOwnPropertyDescriptor(RuneField.prototype, 'validator').get;
  const spy = vi.spyOn(RuneField.prototype, 'validator', 'get').mockImplementation(function () {return getter.call(this);});
  expect(node.setKey('speed', 2).ok).toBe(true);
  expect(spy).toHaveBeenCalledTimes(2);
  spy.mockClear();
  expect(node.getKey('speed')).toEqual({ok: true, value: 2});
});

test('unknown structural implementations and subclasses do not acquire the built-in shortcut', () => {
  let reads = 0;
  const item = {validator: {isValue: () => false}}, external = {get fieldRefs() {reads++; return {speed: item};}};
  expect(runeField(external, 'speed')).toBe(item);
  expect(reads).toBe(2);
  expect(fieldValidator(item)).toBe(item.validator);
  class CustomItem extends RuneField {get validator() {reads++; return super.validator;}}
  const custom = new CustomItem({id: 3, key: 'speed', type: 'numb'});
  reads = 0;
  expect(fieldValidator(custom)).not.toBe(fieldValidator(custom));
  expect(reads).toBe(2);
});

test('private normalized values stay isolated before and after capability commit', () => {
  const doc = new PreparedDocument(input()), node = doc.data[0], caller = [4, 5, 6];
  const plan = unwrap(node.prepare('position', caller));
  caller[0] = 99;
  expect(() => {plan.after.position[0] = 88;}).toThrow();
  expect(node.commit(plan).ok).toBe(true);
  expect(node.commit(plan).ok).toBe(false);
  const exported = node.data; exported.position[0] = 77;
  expect(unwrap(node.getKey('position'))).toEqual([4, 5, 6]);
  expect(node.updateKeys({speed: -1, position: [9, 9, 9]}).ok).toBe(false);
  expect(unwrap(node.getKey('position'))).toEqual([4, 5, 6]);
});

test('batch commit keeps custom data getters detached and preserves their read count', () => {
  const retained=[];
  class CustomView extends RuneData {get data(){const copy=super.data;retained.push(copy);return copy;}}
  class CustomDocument extends RuneTree {createDataNode(...args){return new CustomView(...args);}}
  const node=new CustomDocument(input()).data[0];retained.length=0;
  expect(node.updateKeys({position:[4,5,6],speed:2}).ok).toBe(true);
  expect(retained).toHaveLength(2);
  for(const copy of retained){copy.position[0]=999;copy.speed=-123;}
  expect(unwrap(node.getKey('position'))).toEqual([4,5,6]);
  expect(unwrap(node.getKey('speed'))).toBe(2);
});

test('default batch snapshots can be committed privately without another structured clone', () => {
  const node=new RuneTree(input()).data[0],clone=vi.spyOn(globalThis,'structuredClone');
  expect(node.updateKeys({position:[4,5,6],speed:2}).ok).toBe(true);
  expect(clone).toHaveBeenCalledTimes(2);
  clone.mockRestore();
  const copy=node.data;copy.position[0]=999;
  expect(unwrap(node.getKey('position'))).toEqual([4,5,6]);
});

test('plan-bound storage authority is unforgeable by copy, single use and registered once', () => {
  const owner = {}, apply = vi.fn(() => resultOk(true)), guard = vi.fn(() => true);
  const plan = Object.freeze({operation: 'setKey', path: 'actor_one', changesData: true, metadata: [],
    after: {rune: 1, stave: 'actor_one', speed: 2}});
  expect(commitMutation(plan).ok).toBe(false);
  registerMutationCommit(owner, plan, plan, guard, apply);
  expect(()=>registerMutationCommit(owner, plan, plan,()=>true,()=>resultOk(false))).toThrow();
  expect(commitMutation({...plan}).ok).toBe(false);
  expect(commitMutation(plan).ok).toBe(true);
  expect(commitMutation(plan).ok).toBe(false);
  expect(apply).toHaveBeenCalledTimes(1);
  expect(guard).toHaveBeenCalledTimes(1);
});

test('a stale plan is consumed without running its write', () => {
  const apply = vi.fn(() => resultOk(true)), plan = Object.freeze({operation: 'setKey', path: '', changesData: false, metadata: []});
  registerMutationCommit({}, plan, plan, () => false, apply);
  expect(commitMutation(plan).ok).toBe(false);
  expect(commitMutation(plan).ok).toBe(false);
  expect(apply).not.toHaveBeenCalled();
});
