// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {defineRuneSet, RuneTree} from "../../src/index.ts";

// /aa (A) -> a1 (hit), ab (hit) -> b1 (hit); /zz (hit). Pre-order: aa, a1, ab, b1, zz.
function createTree() {
  const runes = defineRuneSet("queryRunes", [
    {folder: {branches: ["folder", "file"], parents: ["root", "folder"], fields: {name: "str"}}},
    {file: {parents: ["folder"], fields: {name: "str"}}},
  ]), tree = new RuneTree(runes);
  tree.addData("/", {rune: "folder", stave: "aa", name: "A"}).unwrap();
  tree.addData("/aa", {rune: "file", stave: "a1", name: "hit"}).unwrap();
  tree.addData("/aa", {rune: "folder", stave: "ab", name: "hit"}).unwrap();
  tree.addData("/aa/ab", {rune: "file", stave: "b1", name: "hit"}).unwrap();
  tree.addData("/", {rune: "folder", stave: "zz", name: "hit"}).unwrap();
  return tree;
}
const isHit = (node) => node.getKey("name").value === "hit";

test("find returns the first match in pre-order, the order filter uses", () => {
  const tree = createTree(), branch = tree.getBranch("/aa").unwrap();
  expect(tree.filter(isHit).map((node) => node.stave)).toEqual(["a1", "ab", "b1", "zz"]);
  expect(tree.find(isHit).stave).toBe("a1");
  expect(tree.find((node) => node.isRune("file")).stave).toBe("a1");
  expect(branch.find(isHit).stave).toBe("a1");
  expect(branch.find((node) => node.stave === "aa").stave).toBe("aa");
  expect(tree.find(isHit)).toBe(tree.filter(isHit)[0]);
});

test("find stops calling the predicate after the first match", () => {
  const tree = createTree(), seen = [];
  tree.find((node) => {
    seen.push(node.stave);
    return isHit(node);
  });
  expect(seen).toEqual(["aa", "a1"]);
  expect(tree.find(() => false)).toBeUndefined();
});
