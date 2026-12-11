// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import Ajv from "ajv";
import {RuneData, RuneTree, createInfoJD, isStave, tryCreatePortableRuneTree, tryCreateRuneTree,
  tryParsePortableRuneTree, tryValidatePortableRuneTree} from "../../src/index.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import schema from "../../src/schema/runetree-schema.json";
import runeSetSchema from "../../src/schema/rune-set-schema.json";
import {canonicalRuneSet} from "../fixtures/canonical-rune-set.mjs";
import {createEveryNode} from "../restoration.fixture.mjs";

const validShape = new Ajv({strict: false}).addSchema(runeSetSchema).compile(schema);
const forbidden = ["$id", "rtIdx", "rtRootBase"];
const definition = (tracked = false, indexed = false) => canonicalRuneSet("stave_rules", [
  {id: 2, key: "reference", type: "stave"}
], [
  {id: 1, name: "folder", fields: [2], childIds: [2], dataInfo: tracked,
    ...(indexed ? {childKeys: "indexed"} : {})},
  {id: 2, name: "entry", fields: [2], parentIds: [1], dataInfo: tracked}
]);
function document(tracked = false, indexed = false) {
  const tree = new RuneTree(definition(tracked, indexed));
  tree.addBranch("/", {rune: 1, stave: "folder"}).unwrap();
  return tree;
}
class RestorableTree extends RuneTree {
  prepareState(target, bindings = createEveryNode(target)) {
    return this.prepareRestoreDocumentWithInsertions(target, bindings);
  }
}

test.each(forbidden)("%s rejects in files and construction, with or without supplied metadata", stave => {
  for (const tracked of [false, true]) {
    for (const supplied of [false, true]) {
      const input = document(tracked).toRTJ();
      input.data[0].stave = stave;
      delete input.data[0].rtInfo;
      if (supplied) input.data[0].rtInfo = createInfoJD(stave, true);
      const before = structuredClone(input), text = JSON.stringify(input);
      expect(validShape(input)).toBe(false);
      expect(tryValidatePortableRuneTree(text).ok).toBe(false);
      expect(tryCreatePortableRuneTree(input).ok).toBe(false);
      expect(tryParsePortableRuneTree(text).ok).toBe(false);
      expect(tryParsePortableRuneTree(new TextEncoder().encode(text)).ok).toBe(false);
      expect(tryCreateRuneTree(input).ok).toBe(false);
      expect(() => new RuneTree(input)).toThrow();
      expect(() => new RuneData(input.data[0], definition(tracked).getRune(1))).toThrow();
      expect(input).toEqual(before);
    }
  }
});

test.each(forbidden)("%s rejects nested adds, renames and draft edits atomically", stave => {
  const tree = document(true), root = tree.getBranch("/folder").unwrap();
  root.addBranch({rune: 2, stave: "child"}).unwrap();
  const before = tree.toRTJ(), child = tree.getBranch("/folder/child").unwrap(), events = [];
  tree.subscribe(batch => events.push(batch));
  const record = {rune: 2, stave, rtInfo: createInfoJD(stave, true)};
  expect(root.addBranch(record).ok).toBe(false);
  expect(tree.addBranch("/folder", record).ok).toBe(false);
  expect(tree.renameBranch("/folder/child", stave).ok).toBe(false);
  expect(tree.manage(draft => {
    draft.addBranch("/folder", {rune: 2, stave: "temporary"});
    draft.addBranch("/folder", record);
  }).ok).toBe(false);
  expect(tree.manage(draft => {
    draft.rename("/folder/child", "temporary");
    draft.rename("/folder/temporary", stave);
  }).ok).toBe(false);
  expect(tree.toRTJ()).toEqual(before);
  expect(tree.getBranch("/folder/child").unwrap()).toBe(child);
  expect(events).toEqual([]);
  const nested = structuredClone(before);
  nested.data[0].branches[0].stave = stave;
  nested.data[0].branches[0].rtInfo.name = stave;
  expect(tryParsePortableRuneTree(JSON.stringify(nested)).ok).toBe(false);
});

test.each(forbidden)("%s cannot enter through inserted or retained restoration", stave => {
  const tree = new RestorableTree(document(true).toRTJ()), root = tree.data[0];
  const before = tree[STORAGE_SNAPSHOT](), target = structuredClone(before);
  target.data[0].stave = stave;
  target.data[0].rtInfo.name = stave;
  expect(tree.prepareState(target).ok).toBe(false);
  expect(tree.prepareState(target, [{path: "/" + stave, node: root}]).ok).toBe(false);
  expect(tree[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(tree.data[0]).toBe(root);
});

test.each(forbidden)("%s is rejected as supplied record metadata even with a valid stave", name => {
  const input = document(true).toRTJ();
  input.data[0].rtInfo.name = name;
  expect(tryValidatePortableRuneTree(JSON.stringify(input)).ok).toBe(false);
  expect(tryCreatePortableRuneTree(input).ok).toBe(false);
  expect(tryCreateRuneTree(input).ok).toBe(false);
});

test.each(["stave", "rune", "branches", "rtInfo", "toJSON", "rtIdx0", "rtIdxN"])(
  "%s remains a valid named record stave with reloadable metadata", stave => {
    const tree = document(true);
    tree.renameBranch("/folder", stave).unwrap();
    tree.addBranch("/" + stave, {rune: 2, stave}).unwrap();
    const output = tree.toRTJ();
    expect(validShape(output)).toBe(true);
    expect(output.data[0].rtInfo.name).toBe(stave);
    expect(tryParsePortableRuneTree(JSON.stringify(output)).unwrap().toRTJ()).toEqual(output);
  }
);

test.each(forbidden)("user stave field %s retains its broader domain", reference => {
  expect(isStave(reference)).toBe(true);
  const tree = document();
  tree.data[0].setKey("reference", reference).unwrap();
  const output = tree.toRTJ();
  expect(tryParsePortableRuneTree(JSON.stringify(output)).unwrap().toRTJ()).toEqual(output);
});

test("indexed live append stays supported, while portable input requires a concrete index", () => {
  const tree = document(true, true);
  expect(tree.addBranch("/folder", {rune: 2, stave: "rtIdxN"}).unwrap().stave).toBe("rtIdx0");
  tree.manage(draft => draft.addBranch("/folder", {rune: 2, stave: "rtIdxN"})).unwrap();
  const output = tree.toRTJ();
  expect(output.data[0].branches.map(node => node.stave)).toEqual(["rtIdx0", "rtIdx1"]);
  expect(tryParsePortableRuneTree(JSON.stringify(output)).unwrap().toRTJ()).toEqual(output);
  output.data[0].branches[0].stave = "rtIdxN";
  output.data[0].branches[0].rtInfo.name = "rtIdxN";
  expect(tryCreatePortableRuneTree(output).ok).toBe(false);
});
