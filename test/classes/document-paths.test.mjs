// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {expect, test} from 'vitest';
import {RuneTree} from '../../src/internal.ts';
import {RuneStructure} from '../../src/tree/structure.ts';
import fixture from '../json/rtj/test-file-a.json';

const make = () => new RuneTree(structuredClone(fixture));
const unwrap = result => { if (!result.ok) throw result.error; return result.value; };
const item = () => ({rune: 1, stave: 'extra', title: 'Extra'});

test.each(['.', '/'])('root lookup and child mutations with %s', root => {
  const doc = make();
  const roots = unwrap(doc.getBranch(root));
  expect(roots).toEqual(doc.data);
  roots.pop();
  expect(doc.data.length).toBe(fixture.data.length);
  expect(unwrap(new RuneStructure().dataByPath(doc, root))).toEqual(doc.data);
  expect(unwrap(doc.addBranch(root, item()))).toBe(unwrap(doc.getBranch('/extra')));
  expect(unwrap(doc.updateBranch('/extra', {...item(), title: 'Updated'}))).toBe(true);
  expect(unwrap(doc.getBranch('/extra')).data.title).toBe('Updated');
  expect(doc.updateBranch(root, {...item(), title: 'Updated'}).ok).toBe(false);
  expect(doc.updateBranch('/missing', {...item(), stave: 'missing'}).ok).toBe(false);
  const before = doc[STORAGE_SNAPSHOT]();
  for (const result of [doc.deleteBranch(root), doc.renameBranch(root, 'renamed'),
    doc.reorderBranch(root, 0), doc.moveBranch(root, '/home')]) expect(result.ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(unwrap(doc.deleteBranch('/extra')).stave).toBe('extra');
});

test('dot and slash node paths resolve identically; local references stay keys', () => {
  const doc = make();
  expect(unwrap(doc.getBranch('.home.home_page1'))).toBe(unwrap(doc.getBranch('/home/home_page1')));
  expect(unwrap(unwrap(doc.getBranch('/home')).getBranch('home_page1')))
    .toBe(unwrap(doc.getBranch('/home/home_page1')));
});

test.each(['', 'home', 'home/home_page1', '//home', '..home', '/home/', '.home..home_page1'])('invalid path %j cannot mutate', path => {
  const doc = make(), before = doc[STORAGE_SNAPSHOT]();
  for (const result of [doc.getBranch(path), doc.addBranch(path, item()),
    doc.updateBranch(path, item()), doc.deleteBranch(path), doc.renameBranch(path, 'renamed'),
    doc.moveBranch(path, '/'), doc.moveBranch('/home/home_page1', path), doc.reorderBranch(path, 0)]) {
    expect(result.ok).toBe(false);
  }
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test.each(['.', '/'])('structural paths normalize and allow root destination %s', root => {
  const doc = make();
  expect(unwrap(doc.addBranch('/home', item()))).toBe(unwrap(doc.getBranch('/home/extra')));
  const node = unwrap(doc.getBranch('.home.extra'));
  expect(unwrap(doc.renameBranch('.home.extra', 'renamed'))).toBe(true);
  expect(unwrap(doc.reorderBranch('.home.renamed', 0))).toBe(true);
  expect(unwrap(doc.moveBranch('.home.renamed', root))).toBe(true);
  expect(unwrap(doc.getBranch('/renamed'))).toBe(node);
  expect(unwrap(doc.reorderBranch('/renamed', 0))).toBe(true);
});

test('target updates snapshot input once and reject invalid input without mutation', () => {
  const doc = make(), before = doc[STORAGE_SNAPSHOT]();
  for (const value of [null, undefined, [], 'bad']) expect(doc.updateBranch('/home', value).ok).toBe(false);
  expect(doc.updateBranch('/', {title: 'Updated'}).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  let reads = 0;
  const patch = {rune: 1, get stave() { reads++; return 'home'; }, title: 'Updated'};
  expect(unwrap(doc.updateBranch('.home', patch))).toBe(true);
  expect(reads).toBe(1);
});
