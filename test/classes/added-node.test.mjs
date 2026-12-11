// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from 'vitest';
import {RuneTree, RuneData} from '../../src/index.ts';
import {canonicalRuneSet} from '../fixtures/canonical-rune-set.mjs';

const rules = () => canonicalRuneSet("addedNodes", [
  {id: 2, key: "done", type: "bool", required: true},
  {id: 3, key: "title", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
  {id: 4, key: "url", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}}
], [
  {id: 1, name: "list", fields: [3], childIds: [2, 3], childKeys: "indexed"},
  {id: 2, name: "picture", parentIds: [1], fields: [4]},
  {id: 3, name: "task", parentIds: [1], fields: [2]}
]);

describe('add operations return committed nodes', () => {
  test('root and mixed indexed children return the actual nodes with numeric snapshots', () => {
    const tree = new RuneTree(rules());
    const batches = [];
    tree.subscribe(batch => batches.push(batch));
    const list = tree.addBranch('/', {rune: 'list', stave: 'weekend', title: 'Weekend'}).unwrap();
    expect(list).toBe(tree.getBranch('/weekend').unwrap());
    const task = tree.addBranch('/weekend', {rune: 'task', stave: 'rtIdxN', done: false}).unwrap();
    const picture = list.addBranch({rune: 'picture', stave: 'rtIdxN', url: 'photo.png'}).unwrap();
    expect(task).toBe(list.getBranch(0).unwrap());
    expect(picture).toBe(list.getBranch(1).unwrap());
    expect(picture.stave).toBe('rtIdx1');
    expect(typeof task.toRTJ().rune).toBe('number');
    expect(batches).toHaveLength(3);
    tree.reorderBranch('/weekend/rtIdx1', 0).unwrap();
    expect(picture).toBe(list.getBranch(0).unwrap());
    expect(task.stave).toBe('rtIdx1');
    task.setKey('done', true).unwrap();
    expect(task.getKey('done').unwrap()).toBe(true);
  });

  test('rejection preserves data and emits no commit; rollback does not publish draft nodes', () => {
    const tree = new RuneTree(rules());
    const list = tree.addBranch('/', {rune: 'list', stave: 'weekend', title: 'Weekend'}).unwrap();
    const before = JSON.stringify(tree.toRTJ());
    const batches = [];
    tree.subscribe(batch => batches.push(batch));
    expect(list.addBranch({rune: 'task', stave: 'rtIdxN', done: 'no'}).ok).toBe(false);
    expect(tree.manage(draft => {
      draft.addBranch('/weekend', {rune: 'task', stave: 'rtIdxN', done: false});
      draft.set('/weekend/rtIdx0', 'done', 'no');
    }).ok).toBe(false);
    expect(JSON.stringify(tree.toRTJ())).toBe(before);
    expect(batches).toEqual([]);
  });

  test('reentrant observers cannot change which inserted object is returned', () => {
    const tree = new RuneTree(rules());
    const list = tree.addBranch('/', {rune: 'list', stave: 'weekend', title: 'Weekend'}).unwrap();
    let inserted;
    const off = tree.subscribe(() => {
      if (!inserted) {
        inserted = list.getBranch(0).unwrap();
        tree.deleteBranch('/weekend/rtIdx0').unwrap();
      }
    });
    const returned = list.addBranch({rune: 'task', stave: 'rtIdxN', done: false}).unwrap();
    off();
    expect(returned).toBe(inserted);
    expect(list.branches).toEqual([]);
    expect(returned.parent).toBeNull();
  });

  test('drafts return nodes directly and custom factories retain subclasses', () => {
    class CustomNode extends RuneData {
      createDataNode(data, rune, parent) {return new CustomNode(data, rune, parent);}
    }
    class CustomTree extends RuneTree {
      createDataNode(data, rune, parent) {return new CustomNode(data, rune, parent);}
    }
    const tree = new CustomTree(rules());
    const list = tree.addBranch('/', {rune: 'list', stave: 'weekend', title: 'Weekend'}).unwrap();
    expect(list).toBeInstanceOf(CustomNode);
    let task;
    const batches = [];
    tree.subscribe(batch => batches.push(batch));
    tree.manage(draft => {
      task = draft.addBranch('/weekend', {rune: 'task', stave: 'rtIdxN', done: false});
      task.setKey('done', true).unwrap();
    }).unwrap();
    expect(task).toBeInstanceOf(CustomNode);
    expect(task).toBe(list.getBranch(0).unwrap());
    expect(batches).toHaveLength(1);
    expect(batches[0].kind).toBe('transaction');
  });
});
