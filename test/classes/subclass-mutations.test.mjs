// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, expect, test, vi} from 'vitest';
import {RuneTree, RuneData} from '../../src/internal.ts';
import {RuneTree as PublicRuneTree} from '../../src/index.ts';
import fixture from '../json/rtj/test-file-a.json';

const delivered = [];
const start = Date.parse('2026-10-08T12:00:00Z');
class ExtensionNode extends RuneData {
  createDataNode(data, entity, parent) { return new ExtensionNode(data, entity, parent); }
  executeMutation(operation, prepare) {
    const result = super.executeMutation(operation, prepare);
    delivered.push({operation, result, path: this.path});
    return result;
  }
  prepareEdit(operation, ...args) {
    return this['prepare' + operation[0].toUpperCase() + operation.slice(1)](...args);
  }
  commit(plan) { return this.commitPreparedMutation(plan); }
}
class ExtensionDocument extends RuneTree {
  createDataNode(data, entity, parent) { return new ExtensionNode(data, entity, parent); }
  executeMutation(operation, prepare) {
    const result = super.executeMutation(operation, prepare);
    delivered.push({operation, result, path: ''});
    return result;
  }
  prepareRoot(data) { return this.prepareAddRoot(data); }
  prepareRemoval(key) { return this.prepareDeleteRoot(key); }
  prepareName(name, lang) { return this.prepareSetNameLang(name, lang); }
  commit(plan) { return this.commitPreparedMutation(plan); }
}
beforeEach(() => {

  delivered.length = 0;
  vi.setSystemTime(start);
});
function makeDocument() {
  const input = structuredClone(fixture);
  for (const entity of input.runeSet.runes) entity.dataInfo = true;
  input.data[0].branches[0].branches[0].htmlText = 'Optional';
  return new ExtensionDocument(input);
}
const node = doc => doc.getBranch('/home/home_page1/article1').value;
const unwrap = result => { if (!result.ok) throw result.error; return result.value; };

test('factories preserve subclasses at load time and throughout root and nested additions', () => {
  const doc = makeDocument();
  const walk = children => children.forEach(child => {
    expect(child).toBeInstanceOf(ExtensionNode);
    walk(child.branches ?? []);
  });
  walk(doc.data);
  expect(delivered).toEqual([]);
  const subtree = {rune: 2, stave: 'new_page', title: 'New', branches: [
    {rune: 3, stave: 'new_article', title: 'Article'}]};
  expect(doc.addBranch('/home', subtree).ok).toBe(true);
  expect(doc.addBranch('/', {rune: 1, stave: 'other_root', title: 'Other', branches: [subtree]}).ok).toBe(true);
  walk(doc.data);
  expect(delivered.map(entry => entry.operation)).toEqual(['addChild', 'addChild']);
});

test.each([
  ['setKey', ['title', 'Prepared']],
  ['deleteKey', ['htmlText']],
  ['updateKeys', [{title: 'Prepared'}]],
  ['addBranch', [{rune: 3, stave: 'prepared_child', title: 'Prepared'}]],
  ['deleteBranch', ['article1']]
])('%s preparation leaves values and all timestamps untouched until commit', (operation, args) => {
  const doc = makeDocument(), target = ['addBranch', 'deleteBranch'].includes(operation)
    ? doc.getBranch('/home/home_page1').value : node(doc);
  const before = doc[STORAGE_SNAPSHOT]();
  vi.setSystemTime(start + 1000);
  const plan = unwrap(target.prepareEdit(operation, ...args));
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(delivered).toEqual([]);
  expect(plan.metadata.length).toBeGreaterThan(0);
  expect(Object.isFrozen(plan)).toBe(true);
  expect(target.commit(plan).ok).toBe(true);
  expect(target.rtInfo.modified).toBe(start + 1000);
  expect(doc.rtInfo).toEqual({...before.rtInfo, modified: start + 1000});
  const committed = doc[STORAGE_SNAPSHOT]();
  expect(target.commit(plan).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(committed);
});

test('discarding an uncommitted plan preserves live state', () => {
  const doc = makeDocument(), target = node(doc), before = doc[STORAGE_SNAPSHOT]();
  const plan = unwrap(target.prepareEdit('setKey', 'title', 'Prepared'));
  expect(plan.after.title).toBe('Prepared');
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test('stale plans reject without overwriting subsequent edits', () => {
  const doc = makeDocument(), target = node(doc);
  const plan = unwrap(target.prepareEdit('setKey', 'title', 'Prepared'));
  target.setKey('title', 'Intervening edit');
  const before = doc[STORAGE_SNAPSHOT]();
  expect(target.commit(plan).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test('detaching a root invalidates a descendant plan', () => {
  const doc = makeDocument(), target = node(doc);
  const plan = unwrap(target.prepareEdit('setKey', 'title', 'Prepared'));
  doc.deleteBranch('/home');
  expect(target.commit(plan).ok).toBe(false);
});

test.each([
  doc => doc.updateBranch('/home/home_page1/article1', {rune: 3, stave: 'article1', title: 'Updated'}),
  doc => doc.getBranch('/home/home_page1').value.updateBranch('article1', {rune: 3, stave: 'article1', title: 'Updated'}),
  doc => node(doc).setKey('htmlText', undefined),
  doc => doc.deleteBranch('/home/home_page1/article1')
])('delegated public edits cross one complete mutation boundary', edit => {
  const doc = makeDocument();
  expect(edit(doc).ok).toBe(true);
  expect(delivered).toHaveLength(1);
});

test('failed edits are visible to the boundary without creating a prepared mutation', () => {
  const doc = makeDocument(), before = doc[STORAGE_SNAPSHOT]();
  expect(node(doc).setKey('title', 42).ok).toBe(false);
  expect(delivered).toHaveLength(1);
  expect(delivered[0].result.ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test('no-op plans distinguish field equality from successful method results', () => {
  const doc = makeDocument(), target = node(doc);
  target.deleteKey('htmlText');
  const absent = unwrap(target.prepareEdit('deleteKey', 'htmlText'));
  expect(absent.changesData).toBe(false);
  expect(absent.metadata).toEqual([]);
  expect(target.commit(absent)).toEqual({ok: true, value: false});
  const equal = unwrap(target.prepareEdit('setKey', 'title', target.data.title));
  expect(equal.changesData).toBe(false);
  expect(equal.metadata.length).toBeGreaterThan(0);
  expect(target.commit(equal)).toEqual({ok: true, value: true});
});

test('root and document metadata preparations remain detached and carry insertion positions', () => {
  const doc = makeDocument(), before = doc[STORAGE_SNAPSHOT]();
  const root = unwrap(doc.prepareRoot({rune: 1, stave: 'new_root', title: 'New'}));
  expect(root.index).toBe(1);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(doc.commit(root).ok).toBe(true);
  const removal = unwrap(doc.prepareRemoval('new_root'));
  expect(removal.index).toBe(1);
  expect(doc.commit(removal).ok).toBe(true);
  const rename = unwrap(doc.prepareName('renamed.json', 'FR'));
  expect(doc.rtInfo.name).toBe(before.rtInfo.name);
  expect(doc.commit(rename).ok).toBe(true);
  expect(doc.lang).toBe('fr');
});

test('a root plan becomes stale when descendants change', () => {
  const doc = makeDocument();
  const plan = unwrap(doc.prepareRemoval('home'));
  node(doc).setKey('title', 'Changed');
  expect(doc.commit(plan).ok).toBe(false);
  expect(doc.data).toHaveLength(1);
});

test('internal collection traversal cannot splice the live child array', () => {
  const doc = makeDocument(), parent = doc.getBranch('/home/home_page1').value;
  const length = parent.branches.length;
  expect(parent).not.toHaveProperty('$sdChildren');
  parent.branches.splice(0);
  expect(parent.branches).toHaveLength(length);
});

test('competing child additions cannot reuse the same prepared insertion position', () => {
  const doc = makeDocument(), parent = doc.getBranch('/home/home_page1').value;
  const first = unwrap(parent.prepareEdit('addBranch', {rune: 3, stave: 'first', title: 'First'}));
  const second = unwrap(parent.prepareEdit('addBranch', {rune: 3, stave: 'second', title: 'Second'}));
  expect(parent.commit(first).ok).toBe(true);
  const before = doc[STORAGE_SNAPSHOT]();
  expect(parent.commit(second).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test('prepared child updates target the child and capture its normalized batch', () => {
  const doc = makeDocument(), parent = doc.getBranch('/home/home_page1').value;
  const input = {rune: 3, stave: 'article1', title: 'Prepared batch'};
  const before = doc[STORAGE_SNAPSHOT](), plan = unwrap(parent.prepareEdit('updateBranch', 'article1', input));
  input.title = 'Caller changed input';
  expect(plan.operation).toBe('updateKeys');
  expect(plan.path).toBe(node(doc).path);
  expect(plan.after.title).toBe('Prepared batch');
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(parent.commit(plan).ok).toBe(true);
  expect(node(doc).data.title).toBe('Prepared batch');
});

test.each([
  ['setKey', ['unknown', 'Invalid']],
  ['deleteKey', ['title']],
  ['updateKeys', [{rune: 999, stave: 'article1', title: 'Invalid'}]],
  ['addBranch', [{rune: 3, stave: 'article1', title: 'Duplicate'}]],
  ['deleteBranch', ['missing']],
  ['updateBranch', ['missing', {rune: 3, stave: 'missing', title: 'Invalid'}]],
  ['updateBranch', ['article1', undefined]]
])('%s failed preparation leaves data, metadata, and pending plans unchanged', (operation, args) => {
  const doc = makeDocument(), target = node(doc), parent = doc.getBranch('/home/home_page1').value;
  const pending = unwrap(target.prepareEdit('setKey', 'title', 'Still valid'));
  const before = doc[STORAGE_SNAPSHOT](), structural = ['addBranch', 'deleteBranch', 'updateBranch'].includes(operation);
  expect((structural ? parent : target).prepareEdit(operation, ...args).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(delivered).toEqual([]);
  expect(target.commit(pending).ok).toBe(true);
});

test('root preparation detaches input and failed root/name preparations preserve pending plans', () => {
  const doc = makeDocument(), before = doc[STORAGE_SNAPSHOT](), input = {rune: 1, stave: 'detached', title: 'Original'};
  const plan = unwrap(doc.prepareRoot(input));
  input.title = 'Changed by caller';
  expect(plan.after.title).toBe('Original');
  expect(doc.prepareRoot({rune: 1, stave: 'home', title: 'Duplicate'}).ok).toBe(false);
  expect(doc.prepareRemoval('missing').ok).toBe(false);
  expect(doc.prepareName('').ok).toBe(false);
  expect(doc.prepareName('valid.json', 'invalid language').ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(doc.commit(plan).ok).toBe(true);
  expect(doc.getBranch('/detached').value.data.title).toBe('Original');
});

test('document rename consumes competing document plans', () => {
  const doc = makeDocument(), first = unwrap(doc.prepareName('first.json')),
    second = unwrap(doc.prepareName('second.json'));
  expect(doc.commit(first).ok).toBe(true);
  expect(doc.commit(second).ok).toBe(false);
  expect(doc.rtInfo.name).toBe('first.json');
});

test('child update without a key and invalid root identity return preparation failures', () => {
  const doc = makeDocument(), before = doc[STORAGE_SNAPSHOT](), parent = doc.getBranch('/home/home_page1').value;
  expect(parent.prepareEdit('updateBranch', undefined, {title: 'Missing identity'}).ok).toBe(false);
  expect(doc.prepareRoot({rune: 'invalid', stave: 'bad_root', title: 'Invalid'}).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test('metadata capture skips nodes without optional dataInfo', () => {
  const doc = new ExtensionDocument(structuredClone(fixture)), target = node(doc);
  const plan = unwrap(target.prepareEdit('setKey', 'title', 'Without metadata'));
  expect(plan.metadata).toEqual([]);
  expect(target.commit(plan).ok).toBe(true);
  expect(target.data.title).toBe('Without metadata');
});

test('committed deletion detaches the returned node and reindexes its surviving siblings', () => {
  const doc = makeDocument(), parent = doc.getBranch('/home/home_page1').value;
  const removed = node(doc), plan = unwrap(parent.prepareEdit('deleteBranch', 'article1'));
  expect(plan.before.stave).toBe('article1');
  expect(plan.after).toBeUndefined();
  expect(plan.index).toBe(0);
  expect(unwrap(parent.commit(plan))).toBe(removed);
  expect(removed.parent).toBeNull();
  expect(removed.index).toBe(0);
  expect(parent.branches.map(child => child.index)).toEqual([0, 1]);
});

test('failed public document edits cross one boundary without changing the document', () => {
  const doc = makeDocument(), before = doc[STORAGE_SNAPSHOT]();
  for (const edit of [() => doc.updateBranch('/missing', {rune: 3, stave: 'missing'}),
    () => doc.deleteBranch('/missing'), () => doc.setNameLang('')]) {
    delivered.length = 0;
    expect(edit().ok).toBe(false);
    expect(delivered).toHaveLength(1);
    expect(delivered[0].result.ok).toBe(false);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  }
});

test('public subclass root plans publish cached frozen lazy snapshots without freezing live data', () => {
  class PublicExtensionDocument extends PublicRuneTree {
    prepareRoot(data) { return this.prepareAddRoot(data); }
    prepareRemoval(key) { return this.prepareDeleteRoot(key); }
    commit(plan) { return this.commitPreparedMutation(plan); }
  }
  const doc = new PublicExtensionDocument(structuredClone(fixture)), before = doc[STORAGE_SNAPSHOT]();
  const addition = unwrap(doc.prepareRoot({rune: 1, stave: 'lazy_root', title: 'Lazy',
    branches: [{rune: 2, stave: 'lazy_page', title: 'Nested'}]}));
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  const after = addition.after;
  expect(after).toMatchObject({rune: 1, stave: 'lazy_root', title: 'Lazy',
    branches: [{rune: 2, stave: 'lazy_page', title: 'Nested'}]});
  expect(addition.after).toBe(after);
  expect(Object.isFrozen(after)).toBe(true);
  expect(Object.isFrozen(after.branches)).toBe(true);
  expect(Object.isFrozen(after.branches[0])).toBe(true);
  expect(() => { after.branches[0].title = 'Tampered'; }).toThrow(TypeError);
  expect(doc.commit(addition).ok).toBe(true);
  const live = unwrap(doc.getBranch('/lazy_root/lazy_page'));
  expect(live.setKey('title', 'Live edit').ok).toBe(true);
  expect(after.branches[0].title).toBe('Nested');
  const removal = unwrap(doc.prepareRemoval('lazy_root'));
  const removed = removal.before;
  expect(removal.before).toBe(removed);
  expect(removed.branches[0].title).toBe('Live edit');
  expect(Object.isFrozen(removed.branches[0])).toBe(true);
  expect(doc.commit(removal).ok).toBe(true);
  expect(doc.getBranch('/lazy_root').ok).toBe(false);
  expect(removed.branches[0].title).toBe('Live edit');
});
