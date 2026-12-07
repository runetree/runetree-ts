// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, describe, expect, test} from "vitest";
import {RuneTree, RuneData, INDEXED_STAVE_PREFIX, createInfoJD} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";


// The document's implicit root and the ordinary folder are not indexed.
// Only list (rune 2) indexes its direct record children (rune 3).
// Those records' leaf children (rune 4) retain ordinary application keys.
const record = (index, children) => ({rune: 3, stave: `${INDEXED_STAVE_PREFIX}${index}`,
  title: `Record ${index}`, ...(children ? {branches: children} : {})});
function input(records = [record(0), record(1), record(2)]) {
  const value = structuredClone(fixture);
  value.runeSet.runes = [
    {id: 1, name: "folder", fields: [2], parentIds: [0], childIds: [2, 3]},
    {id: 2, name: "list", fields: [2], parentIds: [1], childIds: [3],
      childKeys: "indexed"},
    {id: 3, name: "record", fields: [2], parentIds: [1, 2], childIds: [4]},
    {id: 4, name: "leaf", fields: [2], parentIds: [3]}
  ];
  value.data = [{rune: 1, stave: "ordinary_root", title: "Folder", branches: [
    {rune: 2, stave: "named_list", title: "List", branches: records},
    {rune: 3, stave: "ordinary_record", title: "Ordinary record"}
  ]}];
  return value;
}
const list = doc => doc.getBranch("/ordinary_root/named_list").value;
function expectReloadable(doc) {
  const exported = JSON.parse(JSON.stringify(doc[STORAGE_SNAPSHOT]()));
  expect(() => new RuneTree(exported)).not.toThrow();
  expect(new RuneTree(exported)[STORAGE_SNAPSHOT]()).toEqual(exported);
}

describe("sdj_index belongs to the marked entity's direct children", () => {
  test("ordinary document roots and siblings retain their application keys", () => {
    const doc = new RuneTree(input());
    expect(doc.getRootKeys()).toEqual(["ordinary_root"]);
    expect(doc.data[0].getBranchStaves()).toEqual(["named_list", "ordinary_record"]);
    expect(list(doc).getBranchStaves()).toEqual(["rtIdx0", "rtIdx1", "rtIdx2"]);
    expectReloadable(doc);
  });

  test("an indexed entity definition permits multiple mutually allowed child types", () => {
    const value = input();
    value.runeSet.runes[1].childIds = [3, 4];
    value.runeSet.runes[3].parentIds.push(2);
    expect(() => new RuneTree(value)).not.toThrow();
  });

  test("an indexed entity definition requires a child rune type", () => {
    const value = input();
    delete value.runeSet.runes[1].childIds;
    expect(() => new RuneTree(value)).toThrow();
  });

  test.each([
    ["application key", ["custom_record"]],
    ["nonzero starting index", ["rtIdx1"]],
    ["gap", ["rtIdx0", "rtIdx2"]],
    ["reversed order", ["rtIdx1", "rtIdx0"]]
  ])("construction rejects direct indexed children with %s", (_name, keys) => {
    const records = keys.map((stave, index) => ({...record(index), stave}));
    expect(() => new RuneTree(input(records))).toThrow();
  });

  test("normal grandchildren are not indexed by their grandparent", () => {
    const child = {rune: 4, stave: "ordinary_leaf", title: "Leaf"};
    const doc = new RuneTree(input([record(0, [child])]));
    expect(list(doc).getBranch(0).value.getBranchStaves()).toEqual(["ordinary_leaf"]);
    expectReloadable(doc);
  });

  test("structure validation checks the marked entity rather than its parent", () => {
    const doc = new RuneTree(input()), indexed = list(doc), proposed = indexed[STORAGE_SNAPSHOT](true);
    proposed.branches[0].stave = "custom_record";
    expect(indexed.runeDefinition.isStruct(proposed, doc.data[0][STORAGE_SNAPSHOT]())).toBe(false);
  });
});

describe("indexed edits preserve sequence and reloadability", () => {
  test("appending the next index succeeds", () => {
    const doc = new RuneTree(input());
    expect(list(doc).addBranch(record(3)).ok).toBe(true);
    expect(list(doc).getBranchStaves()).toEqual(["rtIdx0", "rtIdx1", "rtIdx2", "rtIdx3"]);
    expectReloadable(doc);
  });

  test.each(["application_key", "rtIdx4"])("append rejects out-of-sequence key %s atomically", stave => {
    const doc = new RuneTree(input()), before = doc[STORAGE_SNAPSHOT]();
    expect(list(doc).addBranch({...record(3), stave}).ok).toBe(false);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  });

  test("append rejects a different child entity type atomically", () => {
    const doc = new RuneTree(input()), before = doc[STORAGE_SNAPSHOT]();
    expect(list(doc).addBranch({rune: 4, stave: "rtIdx3", title: "Wrong type"}).ok).toBe(false);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  });

  test("adding an ordinary grandchild does not inherit its grandparent's indexing", () => {
    const doc = new RuneTree(input()), target = list(doc).getBranch(0).value;
    expect(target.addBranch({rune: 4, stave: "ordinary_leaf", title: "Leaf"}).ok).toBe(true);
    expect(target.getBranchStaves()).toEqual(["ordinary_leaf"]);
    expectReloadable(doc);
  });

  test("the same record entity under an ordinary parent accepts ordinary child keys", () => {
    const doc = new RuneTree(input()), target = doc.getBranch("/ordinary_root/ordinary_record").value;
    expect(target.addBranch({rune: 4, stave: "ordinary_leaf", title: "Leaf"}).ok).toBe(true);
    expect(target.getBranchStaves()).toEqual(["ordinary_leaf"]);
    expectReloadable(doc);
  });

  test.each([0, 1, 2])("deleting index %i renumbers survivors like an array", index => {
    const doc = new RuneTree(input()), target = list(doc);
    const survivors = target.branches.filter((_child, childIndex) => childIndex !== index);
    const result = target.deleteBranch(`${INDEXED_STAVE_PREFIX}${index}`);
    expect(result.ok).toBe(true);
    expect(target.getBranchStaves()).toEqual(["rtIdx0", "rtIdx1"]);
    expect(target.branches.map(child => child.index)).toEqual([0, 1]);
    target.branches.forEach((child, childIndex) => expect(child).toBe(survivors[childIndex]));
    expect(result.value.parent).toBeNull();
    expect(target.isValid()).toBe(true);
    expectReloadable(doc);
  });

  test("repeated deletion reaches an empty array and a new append starts at zero", () => {
    const doc = new RuneTree(input()), target = list(doc);
    for (let count = 3; count > 0; count--) {
      expect(target.deleteBranch("rtIdx0").ok).toBe(true);
      expect(target.getBranchStaves()).toEqual(Array.from({length: count - 1}, (_value, index) => `${INDEXED_STAVE_PREFIX}${index}`));
      expectReloadable(doc);
    }
    expect(target.addBranch(record(0)).ok).toBe(true);
    expectReloadable(doc);
  });

  test.each([true, false])("renumbering preserves identity, tracked metadata, and descendants with dataInfo %s", dataInfo => {
    const value = input([record(0), record(1, [{rune: 4, stave: "ordinary_leaf", title: "Leaf"}])]);
    value.runeSet.runes.forEach(entity => { entity.dataInfo = dataInfo; });
    value.data[0].branches[0].branches[1].rtInfo = createInfoJD("rtIdx1", true);
    const doc = new RuneTree(value), target = list(doc), survivor = target.getBranch(1).value;
    const descendant = survivor.getBranch(0).value, savedInfo = survivor.rtInfo;
    // Supplied metadata is only kept on runes that track it.
    if (!dataInfo) expect(savedInfo).toBeUndefined();
    expect(doc.deleteBranch(`/${target.path}/rtIdx0`).ok).toBe(true);
    expect(target.getBranch(0).value).toBe(survivor);
    expect(survivor.data.stave).toBe("rtIdx0");
    expect(survivor.getKey("stave").value).toBe("rtIdx0");
    expect(survivor.getKey("title").value).toBe("Record 1");
    expect(survivor.rtInfo).toEqual(dataInfo ? {...savedInfo, name: "rtIdx0"} : undefined);
    expect(descendant.parent).toBe(survivor);
    expect(descendant.path).toBe(`${target.path}/rtIdx0/ordinary_leaf`);
    expect(doc.getBranch("/" + descendant.path).value).toBe(descendant);
    expect(doc.getBranch(`/${target.path}/rtIdx1`).ok).toBe(false);
    expectReloadable(doc);
  });

  test("nested indexed entities maintain independent child sequences", () => {
    const value = input([record(0), record(1, [
      {rune: 4, stave: "rtIdx0", title: "First leaf"},
      {rune: 4, stave: "rtIdx1", title: "Second leaf"}
    ])]);
    Object.assign(value.runeSet.runes[2], {minCount: 0, maxCount: 0, childKeys: "indexed"});
    const doc = new RuneTree(value), outer = list(doc), inner = outer.getBranch(1).value;
    expect(inner.deleteBranch("rtIdx0").ok).toBe(true);
    expect(inner.getBranchStaves()).toEqual(["rtIdx0"]);
    expect(outer.getBranchStaves()).toEqual(["rtIdx0", "rtIdx1"]);
    expect(outer.deleteBranch("rtIdx0").ok).toBe(true);
    expect(inner.path).toBe(`${outer.path}/rtIdx0`);
    expect(inner.getBranch(0).value.path).toBe(`${inner.path}/rtIdx0`);
    expectReloadable(doc);
  });

  test("required-child cardinality still rejects removal of the last record atomically", () => {
    const value = input([record(0)]);
    Object.assign(value.runeSet.runes[2], {minCount: 1, maxCount: 0, childKeys: "named"});
    const doc = new RuneTree(value), before = doc[STORAGE_SNAPSHOT]();
    expect(list(doc).deleteBranch("rtIdx0").ok).toBe(false);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
    expectReloadable(doc);
  });
});

class PreparedNode extends RuneData {
  prepareRemoval(key) { return this.prepareDeleteBranch(key); }
  prepareAssignment(key, value) { return this.prepareSetKey(key, value); }
  commit(plan) { return this.commitPreparedMutation(plan); }
}
class PreparedDocument extends RuneTree {
  createDataNode(data, entity, parent) { return new PreparedNode(data, entity, parent); }
}

test("prepared indexed deletion captures renaming effects without changing live state", () => {
  const value = input([record(0), record(1, [{rune: 4, stave: "ordinary_leaf", title: "Leaf"}]), record(2)]);
  value.runeSet.runes.forEach(entity => { entity.dataInfo = true; });
  const doc = new PreparedDocument(value), target = list(doc), before = doc[STORAGE_SNAPSHOT]();
  const survivor = target.getBranch(1).value, descendant = survivor.getBranch(0).value;
  const pending = descendant.prepareAssignment("title", "Pending").value;
  const prepared = target.prepareRemoval("rtIdx0");
  expect(prepared.ok).toBe(true);
  const plan = prepared.value;
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(plan.reindexed).toEqual([1, 2].map(index => ({
    before: {path: `${target.path}/rtIdx${index}`, key: `rtIdx${index}`, index},
    after: {path: `${target.path}/rtIdx${index - 1}`, key: `rtIdx${index - 1}`, index: index - 1}
  })));
  expect(Object.isFrozen(plan.reindexed[0].after)).toBe(true);
  expect(plan.metadata).toEqual(expect.arrayContaining([
    {path: survivor.path, before: survivor.rtInfo, after: {...survivor.rtInfo, name: "rtIdx0"}}
  ]));
  expect(target.commit(plan).ok).toBe(true);
  expect(descendant.commit(pending).ok).toBe(false);
  expect(target.commit(plan).ok).toBe(false);
  expect(survivor.stave).toBe("rtIdx0");
  expectReloadable(doc);
});

test("a descendant edit makes a prepared indexed deletion stale without renaming", () => {
  const doc = new PreparedDocument(input()), target = list(doc);
  const plan = target.prepareRemoval("rtIdx0").value;
  expect(target.getBranch(1).value.setKey("title", "Intervening edit").ok).toBe(true);
  const before = doc[STORAGE_SNAPSHOT]();
  expect(target.commit(plan).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});
