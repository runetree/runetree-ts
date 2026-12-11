import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {DEFAULT_PROCESSING_LIMITS} from "../../src/io/processing-limits.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, expect, test, vi} from 'vitest';
import {planOnly} from '../restoration.fixture.mjs';
import {RuneData, RuneTree, RUNETREE_SCHEMA, createInfoJD} from '../../src/internal.ts';

class Node extends RuneData {
  createDataNode(...args) { return new Node(...args); }
  pending(value) { return this.prepareSetKey('title', value); }
  commit(plan) { return this.commitPreparedMutation(plan); }
}
class Document extends RuneTree {
  effects = [];
  createDataNode(...args) { return new Node(...args); }
  executeMutation(operation, prepare) {
    return super.executeMutation(operation, () => {
      const result = prepare();
      this.effects.push({operation, result});
      return result;
    });
  }
  prepare(operation, ...args) { return this['prepare' + operation[0].toUpperCase() + operation.slice(1)](...args); }
  commit(plan) { return this.commitPreparedMutation(plan); }
  restore(target, bindings) { return planOnly(this.prepareRestoreDocumentWithInsertions(target, bindings)); }
  commitRestore(plan) { return this.commitPreparedRestoration(plan); }
}
const unwrap = result => { if (!result.ok) throw result.error; return result.value; };
const get = (doc, path) => unwrap(doc.getBranch('/' + path));
const start = Date.parse('2026-10-14T12:00:00Z');
beforeEach(() => {  vi.setSystemTime(start); });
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
function bindings(doc) {
  const output = [], walk = nodes => nodes.forEach(node => {
    output.push({path: node.path, node}); walk(node.branches ?? []);
  });
  walk(doc.data); return output;
}
function reload(doc) { expect(new RuneTree(JSON.parse(JSON.stringify(doc)))[STORAGE_SNAPSHOT]()).toEqual(doc[STORAGE_SNAPSHOT]()); }
function effect(doc) { return doc.effects.at(-1).result.value; }

test('rename preserves live subtree identities, values and creation metadata and reports every changed path', () => {
  const doc = new Document(input()), node = get(doc, 'left/alpha'), leaf = get(doc, 'left/alpha/leaf'),
    before = doc[STORAGE_SNAPSHOT](), oldInfo = node.rtInfo;
  vi.setSystemTime(start + 1000);
  expect(doc.renameBranch('/left/alpha', 'renamed')).toEqual({ok: true, value: true});
  expect(get(doc, 'left/renamed')).toBe(node);
  expect(get(doc, 'left/renamed/leaf')).toBe(leaf);
  expect(node.data.title).toBe('alpha');
  expect(node.rtInfo).toEqual({...oldInfo, name: 'renamed', modified: start + 1000});
  expect(leaf.rtInfo.modified).toBe(start);
  expect(get(doc, 'left').rtInfo.modified).toBe(start + 1000);
  expect(get(doc, 'right').rtInfo.modified).toBe(start);
  expect(doc.rtInfo).toEqual({...before.rtInfo, modified: start + 1000});
  expect(effect(doc).structural.relocations.map(entry => entry.before.path)).toEqual(['/left/alpha', '/left/alpha/leaf']);
  expect(doc.effects).toHaveLength(1);
  reload(doc);
});

test('ordinary and root reorder use final positions and a single moveBranch boundary', () => {
  const doc = new Document(input()), first = get(doc, 'left/alpha');
  expect(doc.reorderBranch('/left/alpha', 2).value).toBe(true);
  expect(get(doc, 'left').getBranchStaves()).toEqual(['bravo', 'list', 'alpha']);
  expect(first.index).toBe(2);
  expect(effect(doc).operation).toBe('moveBranch');
  expect(effect(doc).structural.after).toEqual({path: '/left/alpha', parentPath: '/left', key: 'alpha', index: 2});
  expect(doc.reorderBranch('/left', 2).value).toBe(true);
  expect(doc.getRootStaves()).toEqual(['right', 'indexed', 'left']);
  expect(first.path).toBe('/left/alpha');
  expect(doc.effects).toHaveLength(2);
  reload(doc);
});

test('cross-parent moves retain objects, update both ancestor chains and adjust descendant depths', () => {
  const doc = new Document(input()), node = get(doc, 'left/alpha'), leaf = get(doc, 'left/alpha/leaf');
  vi.setSystemTime(start + 2000);
  expect(doc.moveBranch('/left/alpha', '/right', 0).value).toBe(true);
  expect(get(doc, 'right/alpha')).toBe(node);
  expect(get(doc, 'right/alpha/leaf')).toBe(leaf);
  expect(node.parent).toBe(get(doc, 'right'));
  expect([node.depth, leaf.depth]).toEqual([1, 2]);
  expect(get(doc, 'right').getBranchStaves()).toEqual(['alpha', 'charlie']);
  expect(effect(doc).metadata.map(entry => entry.path)).toEqual(['/left', '/left/alpha', '/right']);
  expect(doc.moveBranch('/right/alpha', '/').value).toBe(true);
  expect(get(doc, 'alpha')).toBe(node);
  expect([node.depth, leaf.depth]).toEqual([0, 1]);
  expect(node.parent).toBeNull();
  expect(doc.moveBranch('/alpha', '/left').value).toBe(true);
  expect(get(doc, 'left/alpha')).toBe(node);
  expect(doc.renameBranch('/right', 'other')).toEqual({ok: true, value: true});
  expect(get(doc, 'other/charlie').path).toBe('/other/charlie');
  reload(doc);
});

test('indexed reorder preserves identity while changing keys, descendants and metadata names', () => {
  const value = input();
  value.data[0].branches[2].branches[0].branches = [{rune: 2, stave: 'leaf', title: 'leaf'}];
  const doc = new Document(value), first = get(doc, 'left/list/rtIdx0'),
    second = get(doc, 'left/list/rtIdx1'), leaf = first.branches[0];
  expect(get(doc, 'left/list/0')).toBe(first);
  expect(doc.getBranch('/left/list/00').ok).toBe(false);
  expect(doc.getBranch('/left/0').ok).toBe(false);
  vi.setSystemTime(start + 500);
  expect(doc.reorderBranch('/left/list/0', 1).value).toBe(true);
  expect(get(doc, 'left/list/rtIdx1')).toBe(first);
  expect(get(doc, 'left/list/1/leaf')).toBe(leaf);
  expect(get(doc, 'left/list/rtIdx0')).toBe(second);
  expect(get(doc, 'left/list/0')).toBe(second);
  expect(leaf.path).toBe('/left/list/rtIdx1/leaf');
  expect(first.rtInfo.name).toBe("rtIdx1");
  expect(second.rtInfo.name).toBe("rtIdx0");
  // Contract re-indexing is not an edit of the shifted sibling; only the reordered record advances modified.
  expect(first.rtInfo.modified).toBe(start + 500);
  expect(second.rtInfo.modified).toBe(start);
  expect(first.data.title).toBe("rtIdx0");
  expect(effect(doc).structural.relocations).toHaveLength(3);
  reload(doc);
});

test('moves between indexed collections reindex both sides, including nested target parents', () => {
  const doc = new Document(input()), moved = get(doc, 'left/list/rtIdx0'),
    sourceSurvivor = get(doc, 'left/list/rtIdx1'), destinationSurvivor = get(doc, 'indexed/rtIdx0');
  expect(doc.moveBranch(moved.path, '/indexed', 0).value).toBe(true);
  expect(get(doc, 'indexed/rtIdx0')).toBe(moved);
  expect(get(doc, 'indexed/rtIdx1')).toBe(destinationSurvivor);
  expect(get(doc, 'left/list/rtIdx0')).toBe(sourceSurvivor);
  expect(doc.moveBranch(moved.path, '/right').value).toBe(true);
  expect(get(doc, 'right/rtIdx0')).toBe(moved);
  expect(get(doc, 'indexed/rtIdx0')).toBe(destinationSurvivor);
  expect(doc.moveBranch('/left/bravo', '/indexed', 0).value).toBe(true);
  expect(get(doc, 'indexed/rtIdx0').data.title).toBe('bravo');
  reload(doc);
});

test('destination paths refer to pre-edit identities even when source reindexing changes their paths', () => {
  const doc = new Document(input()), moved = get(doc, 'left/list/rtIdx0'), destination = get(doc, 'left/list/rtIdx1');
  expect(doc.moveBranch(moved.path, destination.path).value).toBe(true);
  expect(destination.path).toBe('/left/list/rtIdx0');
  expect(get(doc, 'left/list/rtIdx0/rtIdx0')).toBe(moved);
  expect(moved.parent).toBe(destination);
  reload(doc);
});

test.each([
  ['rename collision', doc => doc.renameBranch('/left/alpha', 'bravo')],
  ['root collision', doc => doc.renameBranch('/left', 'right')],
  ['invalid key', doc => doc.renameBranch('/left/alpha', 'bad/key')],
  ['indexed rename', doc => doc.renameBranch('/indexed/rtIdx0', 'named')],
  ['missing source', doc => doc.renameBranch('/missing', 'named')],
  ['cycle', doc => doc.moveBranch('/left', '/left/alpha/leaf')],
  ['self', doc => doc.moveBranch('/left', '/left')],
  ['illegal parent', doc => doc.moveBranch('/right', '/left/alpha')],
  ['illegal indexed entity', doc => doc.moveBranch('/right', '/indexed')],
  ['missing destination', doc => doc.moveBranch('/left/alpha', '/missing')],
  ['invalid path object', doc => doc.moveBranch({}, '/')],
  ['invalid parent object', doc => doc.moveBranch('/left/alpha', {})],
  ['negative position', doc => doc.moveBranch('/left/alpha', '/right', -1)],
  ['fractional position', doc => doc.moveBranch('/left/alpha', '/right', 0.5)],
  ['oversized position', doc => doc.moveBranch('/left/alpha', '/right', 2)],
  ['null position', doc => doc.moveBranch('/left/alpha', '/right', null)],
  ['missing reorder position', doc => doc.reorderBranch('/left/alpha')],
])('%s rejects without changing tree, metadata or pending mutation versions', (_name, command) => {
  const doc = new Document(input()), node = get(doc, 'left/alpha'), before = doc[STORAGE_SNAPSHOT](), pending = unwrap(node.pending('pending'));
  const result = command(doc);
  expect(result.ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(node.commit(pending).ok).toBe(true);
});

test('move collision preserves the source and final-tree validation enforces both collections cardinality', () => {
  const collision = input();
  collision.data[1].branches[0].stave = 'alpha';
  const doc = new Document(collision), before = doc[STORAGE_SNAPSHOT]();
  expect(doc.moveBranch('/left/alpha', '/right').ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  const value = input({maxCount:1});
  value.data[0].branches.splice(1, 1);
  value.data[0].branches[1].branches.splice(1, 1);
  const limited = new Document(value), original = limited[STORAGE_SNAPSHOT]();
  expect(limited.moveBranch('/left/alpha', '/right').ok).toBe(false);
  expect(limited[STORAGE_SNAPSHOT]()).toEqual(original);
});

test('required sibling reorder succeeds although delete/alphadd would reject its intermediate state', () => {
  const value = input({minCount:1});
  value.runeSet.runes[1].parentIds = [1, 3];
  delete value.runeSet.runes[1].childIds;
  delete value.data[0].branches[0].branches;
  const doc = new Document(value);
  expect(doc.deleteBranch('/right/charlie').ok).toBe(false);
  expect(doc.reorderBranch('/right/charlie', 0)).toEqual({ok: true, value: false});
  const before = doc[STORAGE_SNAPSHOT]();
  expect(doc.moveBranch('/right/charlie', '/left').ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(doc.reorderBranch('/left/alpha', 1).value).toBe(true);
});

test('detached nodes and foreign node objects cannot be adopted by structural commands', () => {
  const doc = new Document(input()), detached = unwrap(doc.deleteBranch('/left/alpha')),
    foreign = new Document(input()).data[0], before = doc[STORAGE_SNAPSHOT]();
  expect(doc.moveBranch('/left/alpha', '/right').ok).toBe(false);
  expect(doc.moveBranch(detached, '/right').ok).toBe(false);
  expect(doc.renameBranch(foreign, 'other').ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(detached.parent).toBeNull();
});

test('preparation is detached/frozen, commit is single-use, and no-op does not invalidate other pending edits', () => {
  const doc = new Document(input()), node = get(doc, 'left/alpha'), before = doc[STORAGE_SNAPSHOT](),
    pending = unwrap(node.pending('pending'));
  expect(doc.renameBranch('/left/alpha', 'alpha')).toEqual({ok: true, value: false});
  expect(doc.reorderBranch('/left/alpha', 0)).toEqual({ok: true, value: false});
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(effect(doc).metadata).toEqual([]);
  const plan = unwrap(doc.prepare('moveBranch', '/left/alpha', '/right', 0));
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(Object.isFrozen(plan.structural.relocations[0].after)).toBe(true);
  expect(JSON.parse(JSON.stringify(plan))).toEqual(plan);
  expect(doc.commit(plan)).toEqual({ok: true, value: true});
  const after = doc[STORAGE_SNAPSHOT]();
  expect(doc.commit(plan).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(after);
  expect(node.commit(pending).ok).toBe(false);
  const next = unwrap(node.pending('second'));
  expect(doc.reorderBranch('/right/alpha', 0).value).toBe(false);
  expect(node.commit(next).ok).toBe(true);
});

test.each(['field', 'root insert', 'nested insert', 'detach'])('%s edit makes a prepared structural command stale', kind => {
  const doc = new Document(input()), plan = unwrap(doc.prepare('moveBranch', '/left/alpha', '/right', 0));
  if (kind === 'field') unwrap(get(doc, 'indexed/rtIdx0').setKey('title', 'external'));
  if (kind === 'root insert') unwrap(doc.addBranch('/', {rune: 2, stave: 'extra', title: 'extra'}));
  if (kind === 'nested insert') unwrap(doc.addBranch('/right', {rune: 2, stave: 'extra', title: 'extra'}));
  if (kind === 'detach') unwrap(doc.deleteBranch('/left/alpha'));
  const before = doc[STORAGE_SNAPSHOT]();
  expect(doc.commit(plan).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test('identity bindings allow trusted restoration of the complete pre-move structure', () => {
  const doc = new Document(input()), before = doc[STORAGE_SNAPSHOT](), original = bindings(doc);
  unwrap(doc.moveBranch('/left/alpha', '/indexed', 0));
  unwrap(doc.renameBranch('/right', 'other'));
  const plan = unwrap(doc.restore(before, original));
  expect(doc.commitRestore(plan).ok).toBe(true);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  for (const {path, node} of original) expect(unwrap(doc.getBranch(path))).toBe(node);
});

test('a sequence of legal structural edits preserves storage, identity and reloadability', () => {
  const doc = new Document(input()), nodes = bindings(doc).map(binding => binding.node);
  for (let index = 0; index < 25; index++) {
    const path = index % 2 ? 'right/alpha' : 'left/alpha', destination = index % 2 ? 'left' : 'right';
    unwrap(doc.moveBranch('/' + path, '/' + destination, 0));
    unwrap(doc.reorderBranch('/left', index % 3));
    reload(doc);
    expect(new Set(bindings(doc).map(binding => binding.node))).toEqual(new Set(nodes));
  }
});

test('append moves are explicit final positions and empty parents accept existing nodes', () => {
  const doc = new Document(input()), moved = get(doc, 'left/alpha');
  expect(doc.moveBranch(moved.path, '/left').value).toBe(true);
  expect(get(doc, 'left').getBranchStaves()).toEqual(['bravo', 'list', 'alpha']);
  expect(doc.moveBranch(moved.path, '/left').value).toBe(false);
  expect(doc.moveBranch(moved.path, '/right/charlie', 0).value).toBe(true);
  expect(moved.parent).toBe(get(doc, 'right/charlie'));
  expect(moved.branches[0].depth).toBe(3);
  reload(doc);
});

test('moving beneath the depth limit rejects without mutating the source or destination', () => {
  const value = input(), root = {rune: 1, stave: 'deep_root', title: 'deep'}, path = ['deep_root'];
  let tail = root;
  for (let index = 1; index < DEFAULT_PROCESSING_LIMITS.maxDepth; index++) {
    const child = {rune: 1, stave: 'branch' + index, title: 'branch'};
    tail.branches = [child]; tail = child; path.push(child.stave);
  }
  value.data.push(root);
  const doc = new Document(value), before = doc[STORAGE_SNAPSHOT]();
  expect(doc.moveBranch('/left/alpha', path.join('/')).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test('shared ancestor metadata is emitted once and nodes without metadata stay without it', () => {
  const value = input();
  for (const entity of value.runeSet.runes) entity.dataInfo = false;
  const doc = new Document(value), original = bindings(doc);
  expect(doc.moveBranch('/left/alpha', '/left/bravo').value).toBe(true);
  expect(effect(doc).metadata).toEqual([]);
  for (const {node} of original) expect(node.rtInfo).toBeUndefined();
  reload(doc);
  const tracked = new Document(input());
  vi.setSystemTime(start + 1000);
  unwrap(tracked.moveBranch('/left/alpha', '/left/bravo'));
  const paths = effect(tracked).metadata.map(entry => entry.path);
  expect(paths.filter(path => path === '/left')).toHaveLength(1);
});

test.each(['right/charlie', 'indexed/rtIdx0'])('moving the last child at %s omits the empty source collection', path => {
  const doc = new Document(input()), source = get(doc, path), parent = source.parent;
  expect(doc.moveBranch('/' + path, '/left').value).toBe(true);
  expect(source.parent).toBe(get(doc, 'left'));
  expect(parent.branches).toEqual([]);
  expect(Object.hasOwn(parent[STORAGE_SNAPSHOT](true), "branches")).toBe(false);
  reload(doc);
});
