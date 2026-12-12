// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from "vitest";
import {createInfoJD, RuneTreeErrorCode, RUNE_SET_SCHEMA, RUNETREE_SCHEMA, tryCreateRuneTree} from "../../src/index.ts";

function indexedTree() {
  const tree = tryCreateRuneTree({$id: RUNETREE_SCHEMA, rtInfo: createInfoJD("reorder.rtj"),
    runeSet: {$id: RUNE_SET_SCHEMA, rtInfo: createInfoJD("reorder_schema"),
      fields: [{id: 2, key: "title", type: "str"}],
      runes: [{id: 1, name: "list", fields: [], childIds: [2], childKeys: "indexed"},
        {id: 2, name: "item", fields: [2], parentIds: [1]}]},
    data: []}).unwrap();
  tree.addBranch("/", {rune: "list", stave: "queue"}).unwrap();
  for (const title of ["a", "b", "c"]) {
    tree.addBranch("/queue", {rune: "item", stave: "rtIdxN", title}).unwrap();
  }
  return tree;
}

describe("reorderBranch index diagnostics", () => {
  test.each([-1, 1.5, 3, Number.NaN, 2 ** 53, undefined])("index %s fails with tree.reorder.index and max", (index) => {
    const tree = indexedTree(), before = JSON.stringify(tree.toRTJ());
    const result = tree.reorderBranch("/queue/rtIdx0", index);
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.OPERATION_ILLEGAL);
    expect(result.error.context).toMatchObject({rule: "tree.reorder.index", args: {max: 2},
      operation: "reorderBranch", path: ["/queue/rtIdx0"]});
    expect(JSON.stringify(tree.toRTJ())).toBe(before);
  });

  test("draft reorder throws the same rule", () => {
    const tree = indexedTree(), result = tree.manage((draft) => draft.reorder("/queue/rtIdx1", 9));
    expect(result.ok).toBe(false);
    expect(result.error.context).toMatchObject({rule: "tree.reorder.index", args: {max: 2}});
  });

  test("valid bounds still reorder", () => {
    const tree = indexedTree();
    expect(tree.reorderBranch("/queue/rtIdx0", 2).unwrap()).toBe(true);
    expect(tree.getBranch("/queue").unwrap().branches.map((node) => node.data.title)).toEqual(["b", "c", "a"]);
  });

  test("moveBranch keeps tree.move.index", () => {
    const result = indexedTree().moveBranch("/queue/rtIdx0", "/queue", 7);
    expect(result.error.context).toMatchObject({rule: "tree.move.index", args: {max: 2}, path: ["/queue"]});
  });
});
