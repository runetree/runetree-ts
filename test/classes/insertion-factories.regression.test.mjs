// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {INTERNAL_CHILDREN} from "../../src/core/internal.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, expect, test} from 'vitest';
import {planOnly} from '../restoration.fixture.mjs';
import {INTERNAL_ADD_CHILD, INTERNAL_PARENT_REF, RuneData, RuneTree} from '../../src/internal.ts';
import fixture from '../json/rtj/test-file-a.json';

const unwrap = result => { if (!result.ok) throw result.error; return result.value; };
class Node extends RuneData {
  factory;
  createDataNode(...args) { return this.factory ? this.factory(...args) : new Node(...args); }
  prepareChild(data) { return this.prepareAddBranch(data); }
  prepareTitle(value) { return this.prepareSetKey('title', value); }
  commit(plan) { return this.commitPreparedMutation(plan); }
}
class Document extends RuneTree {
  factory;
  createDataNode(...args) { return this.factory ? this.factory(...args) : new Node(...args); }
  prepareRoot(data) { return this.prepareAddRoot(data); }
  commit(plan) { return this.commitPreparedMutation(plan); }
  bindings() {
    const out = [], walk = nodes => nodes.forEach(node => {
      out.push({path: node.path, node}); walk(node.branches ?? []);
    });
    walk(this.data); return out;
  }
  restore(target, bindings) { return planOnly(this.prepareRestoreDocumentWithInsertions(target, bindings)); }
}
function input(empty = false) {
  const value = structuredClone(fixture);
  value.data = empty ? [] : [{rune: 1, stave: 'home', title: 'Original'}];
  return value;
}
const page = () => ({rune: 2, stave: 'page_new', title: 'Page', branches: [
  {rune: 3, stave: 'article_new', title: 'Article'}]});

test.each(['live', 'detached'])('root insertion rejects a foreign %s node and preserves ownership/plans', kind => {
  const source = new Document(input()), target = new Document(input(true)), root = source.data[0];
  const saved = source[STORAGE_SNAPSHOT](), bindings = source.bindings();
  if (kind === 'detached') unwrap(source.deleteBranch('/home'));
  const before = source[STORAGE_SNAPSHOT](), pending = unwrap(root.prepareTitle('Pending'));
  target.factory = () => root;
  expect(target.addBranch('/', root[STORAGE_SNAPSHOT](true)).ok).toBe(false);
  expect(target.data).toEqual([]);
  expect(source[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(source.restore(saved, bindings).ok).toBe(true);
  expect(root.commit(pending).ok).toBe(true);
});

test.each(['root', 'nested'])('%s insertion rejects malformed factory results before adoption', mode => {
  const doc = new Document(input()), root = doc.data[0], foreign = new Document(input());
  const data = mode === 'root' ? {rune: 1, stave: 'other_root', title: 'Other'} : page();
  const owner = mode === 'root' ? doc : root;
  const insert = () => mode === 'root' ? doc.addBranch('/', data) : root.addBranch(data);
  for (const kind of ['wrong entity', 'wrong parent', 'children', 'changed fields', 'invalid', 'throw']) {
    owner.factory = (value, entity, parent) => {
      if (kind === 'invalid') return {};
      if (kind === 'throw') throw new Error('factory failure');
      const node = new Node(kind === 'changed fields' ? {...value, title: 'Changed'} : value,
        kind === 'wrong entity' ? foreign.runeSet.getRune(value.rune) : entity,
        kind === 'wrong parent' ? foreign.data[0] : parent);
      if (kind === 'children') node[INTERNAL_ADD_CHILD](new Node({rune: mode === 'root' ? 2 : 3,
        stave: 'prebuilt', title: 'Prebuilt'}, doc.runeSet.getRune(mode === 'root' ? 2 : 3), node));
      return node;
    };
    const before = doc[STORAGE_SNAPSHOT](), pending = unwrap(root.prepareTitle('Pending'));
    expect(insert().ok, kind).toBe(false);
    expect(doc[STORAGE_SNAPSHOT](), kind).toEqual(before);
    expect(root.commit(pending).ok, kind).toBe(true);
  }
});

test('nested insertion rejects foreign children without stealing restoration ownership', () => {
  const sourceInput = input(); sourceInput.data[0].branches = [page()];
  const source = new Document(sourceInput), target = new Document(input()), child = source.data[0][INTERNAL_CHILDREN][0];
  const saved = source[STORAGE_SNAPSHOT](), bindings = source.bindings(), before = target[STORAGE_SNAPSHOT]();
  target.data[0].factory = () => child;
  expect(target.data[0].addBranch(child[STORAGE_SNAPSHOT](true)).ok).toBe(false);
  expect(target[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(child.parent).toBe(source.data[0]);
  expect(source.restore(saved, bindings).ok).toBe(true);
});

test.each(['root', 'nested'])('%s candidate and descendant edits invalidate insertion plans', mode => {
  for (const descendant of [false, true]) {
    const doc = new Document(input()), root = doc.data[0], retained = [];
    const factory = (data, entity, parent) => {
      const node = new Node(data, entity, parent); retained.push(node); node.factory = factory; return node;
    };
    doc.factory = factory; root.factory = factory;
    const data = mode === 'root' ? {rune: 1, stave: 'other_root', title: 'Other', branches: [page()]} : page();
    const owner = mode === 'root' ? doc : root, before = doc[STORAGE_SNAPSHOT]();
    const plan = unwrap(mode === 'root' ? doc.prepareRoot(data) : root.prepareChild(data));
    const candidate = descendant ? retained.at(-1) : retained[0];
    unwrap(candidate.setKey('title', 'Changed after preparation'));
    expect(owner.commit(plan).ok).toBe(false);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
    expect(owner.commit(plan).ok).toBe(false);
  }
});

test.each(['root', 'nested'])('%s unedited candidate commits exactly its captured effect', mode => {
  const doc = new Document(input()), root = doc.data[0];
  const data = mode === 'root' ? {rune: 1, stave: 'other_root', title: 'Other', branches: [page()]} : page();
  const owner = mode === 'root' ? doc : root;
  const plan = unwrap(mode === 'root' ? doc.prepareRoot(data) : root.prepareChild(data));
  unwrap(owner.commit(plan));
  const inserted = mode === 'root' ? doc.data.at(-1) : root[INTERNAL_CHILDREN].at(-1);
  expect(inserted[STORAGE_SNAPSHOT](true)).toEqual(plan.after);
  expect(owner.commit(plan).ok).toBe(false);
  expect(new RuneTree(doc[STORAGE_SNAPSHOT]())[STORAGE_SNAPSHOT]()).toEqual(doc[STORAGE_SNAPSHOT]());
});

test('ordinary factories allow generated metadata and preserve supplied metadata', () => {
  const value = input(); value.runeSet.runes.forEach(entity => { entity.dataInfo = true; });
  const doc = new Document(value);
  const fresh = {rune: 1, stave: 'other_root', title: 'Other'};
  unwrap(doc.addBranch('/', fresh));
  expect(doc.data[1].rtInfo.name).toBe('other_root');
  const saved = doc.data[1][STORAGE_SNAPSHOT](); saved.stave = 'copied_root'; saved.rtInfo.name = 'copied_root';
  unwrap(doc.addBranch('/', saved));
  expect(doc.data[2].rtInfo).toEqual(saved.rtInfo);
  doc.factory = (data, entity, parent) => new Node({...data, rtInfo: {...data.rtInfo, name: 'altered'}}, entity, parent);
  const before = doc[STORAGE_SNAPSHOT](); saved.stave = 'rejected_root';
  expect(doc.addBranch('/', saved).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test('initial construction rejects factory reuse before changing the original ownership', () => {
  const source = new Document(input()), root = source.data[0], saved = source[STORAGE_SNAPSHOT](), bindings = source.bindings();
  class ReusingDocument extends RuneTree { createDataNode() { return root; } }
  expect(() => new ReusingDocument(input())).toThrow();
  expect(source[STORAGE_SNAPSHOT]()).toEqual(saved);
  expect(source.restore(saved, bindings).ok).toBe(true);
});

test('nested factories cannot reuse an adopted detached standalone node', () => {
  const doc = new Document(input()), entity = doc.runeSet.getRune(2);
  const standalone = new Node({rune: 1, stave: 'solo', title: 'Solo'}, doc.runeSet.getRune(1));
  let retained;
  standalone.factory = (data, ref, parent) => {
    if (!retained) retained = new Node(data, ref, parent);
    return retained;
  };
  unwrap(standalone.addBranch({rune: 2, stave: 'page_new', title: 'Page'}));
  unwrap(standalone.deleteBranch('page_new'));
  const other = new Node({rune: 1, stave: 'other', title: 'Other'}, doc.runeSet.getRune(1));
  other.factory = () => { retained[INTERNAL_PARENT_REF] = other; return retained; };
  expect(other.addBranch({rune: entity.id, stave: 'page_new', title: 'Page'}).ok).toBe(false);
  expect(other[INTERNAL_CHILDREN] ?? []).toEqual([]);
});
