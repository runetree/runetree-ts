// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {test, expect} from "vitest";
import {RuneTree, createInfoJD, RUNE_SET_SCHEMA} from "../../src/index.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {processingUsage, measureProcessing, DEFAULT_PROCESSING_LIMITS} from "../../src/io/processing-limits.ts";

test("review: incremental usage matches full measurement across mixed edits", () => {
  const tree = new RuneTree({$id: RUNE_SET_SCHEMA, rtInfo: createInfoJD("review_budget"),
    fields: [{id: 2, key: "label", type: "str"}, {id: 3, key: "values", type: "ary-str"}],
    runes: [
      {id: 1, name: "folder", parentIds: [0, 1], childIds: [1, 2], fields: [2, 3], dataInfo: true},
      {id: 2, name: "entry", parentIds: [0, 1], fields: [2, 3], dataInfo: true}
    ]});
  let seed = 1234567;
  const random = n => {seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n;};
  for (let step = 0; step < 250; step++) {
    const nodes = tree.filter(() => true), node = nodes[random(nodes.length)], operation = random(9);
    if (operation === 0 || !node) tree.addBranch("/", {rune: 1, stave: `root${step}`});
    else if (operation === 1) node.setKey("label", "x".repeat(random(12)));
    else if (operation === 2) node.updateKeys({values: ["a".repeat(random(8)), "bb"]});
    else if (operation === 3) tree.deleteBranch(node.path);
    else if (operation === 4) tree.renameBranch(node.path, `renamed${step}`);
    else if (operation === 5) tree.moveBranch(node.path, "/");
    else if (operation === 6) node.addBranch({rune: 2, stave: `child${step}`});
    else if (operation === 7) tree.manage(draft => {draft.set(node.path, "label", "rollback"); throw Error("abort");});
    else tree.setNameLang(`review${step}.rtj`, step % 2 ? "fr" : "en");
    const {records, nodes: count, strings, depth} = measureProcessing(tree[STORAGE_SNAPSHOT](), DEFAULT_PROCESSING_LIMITS, "document");
    expect(processingUsage(tree), `step ${step}, operation ${operation}`).toEqual({records, nodes: count, strings, depth});
  }
});
