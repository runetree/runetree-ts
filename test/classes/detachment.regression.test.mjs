// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {RuneTree} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

const start = Date.parse("2026-10-05T12:00:00Z");
beforeEach(() => {

  vi.setSystemTime(start);
});
function createDocument() {
  const input = structuredClone(fixture);
  for (const entity of input.runeSet.runes) entity.dataInfo = true;
  return new RuneTree(input);
}

function expectSubtree(node, parent, depth, path) {
  expect(node.parent).toBe(parent);
  expect(node.depth).toBe(depth);
  expect(node.path).toBe(path);
  for (const [index, child] of (node.branches ?? []).entries()) {
    expect(child.index).toBe(index);
    expectSubtree(child, node, depth + 1, `${path}/${child.stave}`);
  }
}

test.each([0, 1, 2])("removing child %s detaches its complete subtree and reindexes survivors", index => {
  const doc = createDocument(), root = doc.getBranch("/home").value;
  const children = root.branches, removed = children[index], before = removed[STORAGE_SNAPSHOT](true);
  const result = doc.deleteBranch(`/home/${removed.stave}`);
  expect(result).toEqual({ok: true, value: removed});
  expect(removed[STORAGE_SNAPSHOT](true)).toEqual(before);
  expect(removed.index).toBe(0);
  expectSubtree(removed, null, 0, "/" + removed.stave);
  const survivors = children.filter(child => child !== removed);
  expect(root.branches).toEqual(survivors);
  survivors.forEach((child, newIndex) => {
    expect(child.index).toBe(newIndex);
    expectSubtree(child, root, 1, `/home/${child.stave}`);
  });
  expect(doc.getBranch(`/home/${removed.stave}`).ok).toBe(false);
  expect(root.isValid()).toBe(true);
});

test("editing a removed descendant cannot modify its former document or siblings", () => {
  const doc = createDocument(), root = doc.getBranch("/home").value;
  const removed = root.getBranch(1).value;
  vi.advanceTimersByTime(1000);
  expect(doc.deleteBranch(`/home/${removed.stave}`).ok).toBe(true);
  const before = doc[STORAGE_SNAPSHOT](), parentInfo = root.rtInfo;
  vi.advanceTimersByTime(1000);
  expect(removed.getBranch(0).value.setKey("title", "Detached edit").ok).toBe(true);
  expect(removed.rtInfo.modified).toBe(start + 2000);
  expect(root.rtInfo).toEqual(parentInfo);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test("removing a middle root preserves descendant relationships and reindexes remaining roots", () => {
  const input = structuredClone(fixture);
  input.data = ["first_root", "middle_root", "last_root"].map(sdKey => ({...structuredClone(fixture.data[0]), stave: sdKey}));
  const doc = new RuneTree(input), roots = doc.data, removed = roots[1];
  const before = removed[STORAGE_SNAPSHOT](true);
  expect(doc.deleteBranch("/middle_root")).toEqual({ok: true, value: removed});
  expect(removed[STORAGE_SNAPSHOT](true)).toEqual(before);
  expect(removed.index).toBe(0);
  expectSubtree(removed, null, 0, "/middle_root");
  expect(doc.data).toEqual([roots[0], roots[2]]);
  doc.data.forEach((root, index) => {
    expect(root.index).toBe(index);
    expectSubtree(root, null, 0, "/" + root.stave);
  });
});

test("rejected removal preserves the required child's parent, index, path and depths", () => {
  const input = structuredClone(fixture);
  Object.assign(input.runeSet.runes[2], {minCount: 1, maxCount: 0, childKeys: "named"});
  for (const page of input.data[0].branches) page.branches = page.branches.slice(0, 1);
  const doc = new RuneTree(input), page = doc.getBranch("/home/home_page1").value;
  const article = page.getBranch(0).value, before = doc[STORAGE_SNAPSHOT]();
  expect(doc.deleteBranch(article.path).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(page.getBranch(0).value).toBe(article);
  expect(article.index).toBe(0);
  expectSubtree(article, page, 2, "/home/home_page1/article1");
});
