import {INTERNAL_CHILDREN} from "../../src/core/internal.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {builtinStructure} from "../../src/tree/structure.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, expect, test, vi} from 'vitest';
import {createEveryNode, planOnly} from '../restoration.fixture.mjs';
import {createInfoJD, INTERNAL_ADD_CHILD, RuneData, RuneTree} from '../../src/internal.ts';
import fixture from '../json/rtj/test-file-a.json';

class Node extends RuneData {
  prepareTitle(value) { return this.prepareSetKey('title', value); }
  commit(plan) { return this.commitPreparedMutation(plan); }
}
class Document extends RuneTree {
  factory;
  createDataNode(...args) { return this.factory ? this.factory(...args) : new Node(...args); }
  replace(input) { return this.prepareRestoreDocumentWithInsertions(input, createEveryNode(input)); }
  mixed(input, bindings) { return this.prepareRestoreDocumentWithInsertions(input, bindings); }
  restore(input, bindings) { return planOnly(this.prepareRestoreDocumentWithInsertions(input, bindings)); }
  commit(plan) { return this.commitPreparedRestoration(plan); }
  bindings() {
    const output = [], walk = nodes => nodes.forEach(node => {
      output.push({path: node.path, node}); walk(node.branches ?? []);
    });
    walk(this.data); return output;
  }
}
const unwrap = result => { if (!result.ok) throw result.error; return result.value; };
const input = () => {
  const value = structuredClone(fixture);
  value.data[0].branches = [value.data[0].branches[0]];
  value.data[0].branches[0].branches = [value.data[0].branches[0].branches[0]];
  return value;
};
const createBindings = target => {
  const output = [], walk = (nodes, prefix = '/') => nodes.forEach(node => {
    const path = prefix === '/' ? `/${node.stave}` : `${prefix}/${node.stave}`;
    output.push({path, create: true}); walk(node.branches ?? [], path);
  });
  walk(target.data); return output;
};

test.each(['own live', 'own detached', 'foreign live', 'foreign detached'])
('replacement rejects %s roots before adoption and preserves history and pending edits', kind => {
  const doc = new Document(input()), owner = kind.startsWith('foreign') ? new Document(input()) : doc,
    snapshot = owner[STORAGE_SNAPSHOT](), bindings = owner.bindings(), root = owner.data[0];
  if (kind.endsWith('detached')) unwrap(owner.deleteBranch("/" + root.stave));
  const before = doc[STORAGE_SNAPSHOT](), ownerBefore = owner[STORAGE_SNAPSHOT](), tree = root[STORAGE_SNAPSHOT](true),
    pending = unwrap(root.prepareTitle('Still valid')),
    history = unwrap(owner.restore(snapshot, bindings));
  doc.factory = () => root;
  expect(doc.replace(snapshot).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(owner[STORAGE_SNAPSHOT]()).toEqual(ownerBefore);
  expect(root[STORAGE_SNAPSHOT](true)).toEqual(tree);
  expect(root.parent).toBeNull();
  expect(root.index).toBe(0);
  expect(root[INTERNAL_CHILDREN][0].parent).toBe(root);
  // Ownership remains usable and pre-existing mutation versions have not advanced.
  expect(owner.restore(snapshot, bindings).ok).toBe(true);
  expect(root.commit(pending).ok).toBe(true);
  expect(owner.commit(history).ok).toBe(false); // The successful edit now makes history stale.
});

test.each(['replacement', 'mixed'])('%s rejects reuse of a nested live node without reparenting it', mode => {
  const doc = new Document(input()), before = doc[STORAGE_SNAPSHOT](), bindings = doc.bindings(),
    page = doc.data[0][INTERNAL_CHILDREN][0], pending = unwrap(page.prepareTitle('Pending'));
  doc.factory = (data, entity, parent) => data.rune === 2 ? page : new Node(data, entity, parent);
  const result = mode === 'replacement' ? doc.replace(before) : doc.mixed(before, createBindings(before));
  expect(result.ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(page.parent).toBe(doc.data[0]);
  expect(page.depth).toBe(1);
  expect(doc.restore(before, bindings).ok).toBe(true);
  expect(page.commit(pending).ok).toBe(true);
});

test.each(['replacement', 'mixed'].flatMap(mode =>
  ['wrong entity', 'wrong parent', 'children', 'changed values', 'mutated input', 'invalid instance', 'throw']
    .map(kind => [mode, kind])))
('%s rejects a factory with %s and preserves live state', (mode, kind) => {
  const doc = new Document(input()), before = doc[STORAGE_SNAPSHOT](), bindings = doc.bindings(), foreign = new Document(input());
  doc.factory = (data, entity, parent) => {
    if (kind === 'throw') throw new Error('Factory failure');
    if (kind === 'invalid instance') return {};
    if (kind === 'wrong entity') return new Node(data, foreign.runeSet.getRune(data.rune), parent);
    if (kind === 'wrong parent') return new Node(data, entity, doc.data[0]);
    if (kind === 'mutated input') data.title = 'Factory changed input';
    const node = new Node(data, entity, parent);
    if (kind === 'children') node[INTERNAL_ADD_CHILD](new Node(data.branches[0],
      entity.runeSet.getRune(data.branches[0].rune), node));
    if (kind === 'changed values') unwrap(node.setKey('title', 'Factory changed value'));
    return node;
  };
  expect((mode === 'replacement' ? doc.replace(before) : doc.mixed(before, createBindings(before))).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(doc.restore(before, bindings).ok).toBe(true);
});

test('replacement rejects a changed description, then commits fresh subclass identities and exact detached input once', () => {
  const doc = new Document(input()), oldNodes = doc.bindings().map(binding => binding.node),
    before = doc[STORAGE_SNAPSHOT](), target = structuredClone(before), pending = unwrap(oldNodes[0].prepareTitle('Pending'));
  const renamed = structuredClone(before); renamed.runeSet.rtInfo.name = 'replacement';
  expect(doc.replace(renamed).ok).toBe(false); expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  target.lang = 'fr';
  const expected = structuredClone(target), prepared = unwrap(doc.replace(target));
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(Object.isFrozen(prepared.bindings)).toBe(true);
  for (const binding of prepared.bindings) {
    expect(binding.node).toBeInstanceOf(Node);
    expect(oldNodes).not.toContain(binding.node);
    expect(Object.isFrozen(binding)).toBe(true);
  }
  target.data[0].title = 'External edit';
  const factory = vi.spyOn(doc, 'createDataNode'), validate = vi.spyOn(builtinStructure, 'assertData');
  unwrap(doc.commit(prepared.plan));
  expect(factory).not.toHaveBeenCalled(); expect(validate).not.toHaveBeenCalled();
  factory.mockRestore(); validate.mockRestore();
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(expected);
  expect(doc.data[0][INTERNAL_CHILDREN][0].parent).toBe(doc.data[0]);
  expect(doc.data[0][INTERNAL_CHILDREN][0][INTERNAL_CHILDREN][0].depth).toBe(2);
  expect(oldNodes[0].parent).toBeNull();
  expect(oldNodes[0].commit(pending).ok).toBe(false);
  expect(doc.restore(expected, prepared.bindings).ok).toBe(true);
  expect(doc.commit(prepared.plan).ok).toBe(false);
  expect(doc.commit({kind: 'restoration'}).ok).toBe(false);
});

test.each(['candidate', 'live', 'foreign owner'])('replacement handles %s plan invalidation', change => {
  const doc = new Document(input()), before = doc[STORAGE_SNAPSHOT](), prepared = unwrap(doc.replace(before));
  if (change === 'candidate') unwrap(prepared.bindings.at(-1).node.setKey('title', 'Candidate edit'));
  if (change === 'live') unwrap(doc.data[0].setKey('title', 'Live edit'));
  const current = doc[STORAGE_SNAPSHOT]();
  if (change === 'foreign owner') {
    expect(new Document(input()).commit(prepared.plan).ok).toBe(false);
    expect(doc.commit(prepared.plan).ok).toBe(true);
  } else {
    expect(doc.commit(prepared.plan).ok).toBe(false);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(current);
  }
});

test.each(['replacement', 'mixed'])('%s supports empty documents and multiple roots', mode => {
  const doc = new Document(input()), empty = doc[STORAGE_SNAPSHOT](); empty.data = [];
  const prepare = target => unwrap(mode === 'replacement' ? doc.replace(target) : doc.mixed(target, createBindings(target)));
  unwrap(doc.commit(prepare(empty).plan)); expect(doc[STORAGE_SNAPSHOT]()).toEqual(empty);
  const target = structuredClone(empty);
  target.data = ['first', 'second'].map(sdKey => ({rune: 1, stave: sdKey, title: sdKey}));
  const prepared = prepare(target); unwrap(doc.commit(prepared.plan));
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(target);
  expect(doc.data.map(node => node.index)).toEqual([0, 1]);
  expect(doc.restore(target, prepared.bindings).ok).toBe(true);
});

test('mixed restoration moves a retained child under a created parent and supports exact undo/redo', () => {
  const doc = new Document(input()), before = doc[STORAGE_SNAPSHOT](), original = doc.bindings(), root = doc.data[0],
    oldPage = root[INTERNAL_CHILDREN][0], article = oldPage[INTERNAL_CHILDREN][0], target = structuredClone(before);
  target.data[0].branches = [{rune: 2, stave: 'new_page', title: 'New page', branches: [article[STORAGE_SNAPSHOT](true)]}];
  const requests = [{path: '/home', node: root}, {path: '/home/new_page', create: true},
    {path: '/home/new_page/article1', node: article}], prepared = unwrap(doc.mixed(target, requests));
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  const expected = structuredClone(target); target.data[0].title = 'External edit';
  const factory = vi.spyOn(doc, 'createDataNode'), validate = vi.spyOn(builtinStructure, 'assertData');
  unwrap(doc.commit(prepared.plan));
  expect(factory).not.toHaveBeenCalled(); expect(validate).not.toHaveBeenCalled();
  factory.mockRestore(); validate.mockRestore();
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(expected);
  expect(root[INTERNAL_CHILDREN][0]).toBeInstanceOf(Node);
  expect(root[INTERNAL_CHILDREN][0][INTERNAL_CHILDREN][0]).toBe(article);
  expect(article.parent).toBe(root[INTERNAL_CHILDREN][0]); expect(article.depth).toBe(2);
  expect(oldPage.parent).toBeNull(); expect(oldPage[INTERNAL_CHILDREN]).toEqual([]);
  unwrap(doc.commit(unwrap(doc.restore(before, original)))); expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  unwrap(doc.commit(unwrap(doc.restore(expected, prepared.bindings)))); expect(doc[STORAGE_SNAPSHOT]()).toEqual(expected);
  expect(doc.commit(prepared.plan).ok).toBe(false);
});

test.each(['missing', 'duplicate', 'unused', 'both', 'neither', 'false create', 'bad path', 'foreign', 'wrong entity'])
('mixed restoration rejects %s bindings atomically', kind => {
  const doc = new Document(input()), before = doc[STORAGE_SNAPSHOT](), bindings = doc.bindings(), requests = createBindings(before),
    pending = unwrap(doc.data[0].prepareTitle('Pending'));
  if (kind === 'missing') requests.pop();
  if (kind === 'duplicate') requests.push(requests[0]);
  if (kind === 'unused') requests.push({path: '/absent', create: true});
  if (kind === 'both') requests[0].node = doc.data[0];
  if (kind === 'neither') delete requests[0].create;
  if (kind === 'false create') requests[0].create = false;
  if (kind === 'bad path') requests[0].path = 0;
  if (kind === 'foreign') requests[0] = {path: '/home', node: new Document(input()).data[0]};
  if (kind === 'wrong entity') requests[0] = {path: '/home', node: doc.data[0][INTERNAL_CHILDREN][0]};
  expect(doc.mixed(before, requests).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(doc.restore(before, bindings).ok).toBe(true);
  expect(doc.data[0].commit(pending).ok).toBe(true);
});

test.each(['candidate', 'live', 'factory side effect', 'invalid target'])('mixed restoration rejects %s changes', kind => {
  const doc = new Document(input()), before = doc[STORAGE_SNAPSHOT](), requests = createBindings(before);
  if (kind === 'factory side effect') doc.factory = (...args) => {
    unwrap(doc.data[0].setKey('title', 'Callback edit')); return new Node(...args);
  };
  const target = structuredClone(before);
  if (kind === 'invalid target') target.data[0].title = null;
  const result = doc.mixed(target, requests);
  if (kind === 'factory side effect' || kind === 'invalid target') expect(result.ok).toBe(false);
  else {
    const prepared = unwrap(result);
    unwrap((kind === 'candidate' ? prepared.bindings.at(-1).node : doc.data[0]).setKey('title', 'Newer'));
    const current = doc[STORAGE_SNAPSHOT](); expect(doc.commit(prepared.plan).ok).toBe(false);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(current);
  }
  if (kind === 'invalid target') expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test('mixed restoration creates a root around retained descendants without changing state during preparation', () => {
  const doc = new Document(input()), before = doc[STORAGE_SNAPSHOT](), page = doc.data[0][INTERNAL_CHILDREN][0],
    article = page[INTERNAL_CHILDREN][0], target = structuredClone(before);
  target.data[0].stave = 'new_root';
  const prepared = unwrap(doc.mixed(target, [{path: '/new_root', create: true},
    {path: '/new_root/home_page1', node: page}, {path: '/new_root/home_page1/article1', node: article}]));
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before); expect(page.parent).toBe(doc.data[0]);
  unwrap(doc.commit(prepared.plan));
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(target);
  expect(doc.data[0][INTERNAL_CHILDREN][0]).toBe(page);
  expect(page.parent).toBe(doc.data[0]); expect(article.path).toBe('/new_root/home_page1/article1');
});

test.each(['replacement', 'mixed'])('%s preserves recorded indexed metadata and timestamps', mode => {
  const value = input();
  Object.assign(value.runeSet.runes[1], {minCount: 0, maxCount: 0, childKeys: "indexed"});
  value.runeSet.runes[2].dataInfo = true;
  value.data[0].branches[0].branches[0].stave = "rtIdx0";
  const doc = new Document(value), before = doc[STORAGE_SNAPSHOT](), target = structuredClone(before),
    root = doc.data[0], page = root[INTERNAL_CHILDREN][0], original = page[INTERNAL_CHILDREN][0];
  target.data[0].branches[0].branches.push({rune: 3, stave: 'rtIdx1', title: 'Second',
    rtInfo: createInfoJD("rtIdx1", true)});
  const requests = [{path: '/home', node: root}, {path: '/home/home_page1', node: page},
    {path: '/home/home_page1/rtIdx0', node: original}, {path: '/home/home_page1/rtIdx1', create: true}];
  const prepared = unwrap(mode === 'replacement' ? doc.replace(target) : doc.mixed(target, requests));
  vi.advanceTimersByTime(1000); unwrap(doc.commit(prepared.plan));
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(target);
  const children = doc.data[0][INTERNAL_CHILDREN][0][INTERNAL_CHILDREN];
  expect(children.map(node => node.stave)).toEqual(["rtIdx0", "rtIdx1"]);
  expect(children.map(node => node.index)).toEqual([0, 1]);
  expect(children.map(node => node.rtInfo)).toEqual(target.data[0].branches[0].branches.map(node => node.rtInfo));
  expect(doc.restore(target, prepared.bindings).ok).toBe(true);
});

test('replacement rejects invalid targets and detects factory edits to the live document', () => {
  const doc = new Document(input()), before = doc[STORAGE_SNAPSHOT](), invalid = structuredClone(before);
  invalid.data[0].title = null;
  expect(doc.replace(invalid).ok).toBe(false); expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  doc.factory = (...args) => { unwrap(doc.data[0].setKey('title', 'Callback edit')); return new Node(...args); };
  expect(doc.replace(before).ok).toBe(false);
  expect(doc.data[0].getKey('title').value).toBe('Callback edit');
});
