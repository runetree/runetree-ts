// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {createInfoJD, RUNETREE_SCHEMA} from "../../src/index.ts";
import {INTERNAL_CHILD_INDEX} from "../../src/core/internal.ts";
import {runWithStructuralAuthority} from "../../src/core/structural-authority.ts";
import {actions, assertLoadedData, load} from "./actions.mjs";

beforeEach(() => vi.setSystemTime(new Date("2030-01-01T00:00:00Z")));
afterEach(() => { vi.restoreAllMocks();  });

function input() {
  const leaf = (rune, stave) => ({rune, stave, title: "Value"});
  const parent = key => ({rune: 1, stave: key, title: "Parent", optional: 2, branches: [
    leaf(2, "alpha"), leaf(2, "bravo"),
    {rune: 3, stave: "list", title: "List", branches: [leaf(2, "rtIdx0"), leaf(2, "rtIdx1")]},
    leaf(4, "required_child"), leaf(5, "single_child")
  ]});
  return { $id: RUNETREE_SCHEMA[0], rtInfo: createInfoJD("harness.json"), runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
    rtInfo: createInfoJD("harness_description"), fields: [
      {id: 2, key: "title", type: "str", required: true, constraint: {minLength: 1}},
      {id: 3, key: "optional", type: "numb"}
    ], runes: [
      {id: 1, name: "folder", fields: [2, 3], childIds: [2, 3, 4, 5], dataInfo: true},
      {id: 2, name: "entry", fields: [2], parentIds: [1, 3], dataInfo: true},
      {id: 3, name: "indexed", fields: [2], parentIds: [1], childIds: [2], childKeys: "indexed", dataInfo: true},
      {id: 4, name: "mandatory", fields: [2], parentIds: [1], minCount: 1, dataInfo: true},
      {id: 5, name: "single", fields: [2], parentIds: [1], maxCount: 1, dataInfo: true}
    ]}, data: [parent("left"), parent("right")]};
}

// Corpus coverage can legitimately skip an action, but no action may go untested.
test.each(actions.map(action => [action.name, action]))("action contract: %s", (_name, action) => {
  const source = input(), before = structuredClone(source), doc = load(source), selected = action.select(doc);
  expect(selected, action.reason).toBeTruthy();
  action.run(doc, selected);
  expect(source).toEqual(before);
});

test("a successful result without applying the requested edit is detected", () => {
  const doc = load(input()), action = actions.find(action => action.name === "field edit: set"), selected = action.select(doc);
  vi.spyOn(selected.node, "setKey").mockReturnValue({ok: true, value: true});
  expect(() => action.run(doc, selected)).toThrow();
});

test("failure that corrupts stored data is detected", () => {
  const doc = load(input()), action = actions.find(action => action.name === "invalid field write and batch reject atomically"), selected = action.select(doc);
  const original = selected.node.setKey.bind(selected.node);
  vi.spyOn(selected.node, "setKey").mockImplementation(() => {
    original("title", "Corrupted");
    return {ok: false, error: new Error("failure after write")};
  });
  expect(() => action.run(doc, selected)).toThrow();
});

test("a fixed-value-only field is reported as ineligible for a distinct edit", () => {
  const source = input();
  source.runeSet.fields[0].constraint = {const: "Value"};
  source.data = [{rune: 2, stave: "root", title: "Value"}];
  source.runeSet.runes[1].parentIds = [0];
  // Avoid imposing required children on unused root folders.
  source.runeSet.runes = source.runeSet.runes.filter(entity => entity.id <= 2);
  source.runeSet.runes[0].childIds = [2];
  expect(actions.find(action => action.name === "field edit: set").select(load(source))).toBeUndefined();
});

test.each(["drop roots", "drop descendants", "change identity", "drop field", "change value", "reorder"])(
  "source oracle detects construction/export data loss: %s", fault => {
    const source = input(), doc = load(source), bad = doc.toRTJ();
    if (fault === "drop roots") bad.data = [];
    if (fault === "drop descendants") bad.data[0].branches = [];
    if (fault === "change identity") bad.data[0].stave = "different";
    if (fault === "drop field") delete bad.data[0].optional;
    if (fault === "change value") bad.data[0].optional = 99;
    if (fault === "reorder") bad.data.reverse();
    vi.spyOn(doc, "toRTJ").mockReturnValue(bad);
    expect(() => assertLoadedData(source, doc)).toThrow(/loaded exports must preserve source data/);
  }
);

test("source oracle detects an empty live tree even if its export claims the original data", () => {
  const source = input(), doc = load(source);
  vi.spyOn(doc, "data", "get").mockReturnValue([]);
  expect(() => assertLoadedData(source, doc)).toThrow(/live tree must preserve source data/);
});

test.each(["obj-num", "obj-str", "obj-bool"])("%s fields get real edits rather than a false eligibility skip", type => {
  const source = input(), value = type === "obj-num" ? 1 : type === "obj-bool" ? true : "original";
  source.runeSet.fields = [{id: 2, key: "record_value", type}];
  source.runeSet.runes = [{id: 1, name: "record_entity", fields: [2]}];
  source.data = [{rune: 1, stave: "root", record_value: {count: value}}];
  const doc = load(source), action = actions.find(action => action.name === "field edit: set"), selected = action.select(doc);
  expect(selected).toBeTruthy();
  expect(selected.value).not.toEqual(source.data[0].record_value);
  action.run(doc, selected);
  expect(doc.data[0].toRTJ().record_value).toEqual(selected.value);
});

test("reorder oracle rejects replacement objects even with correct exported data and deep equality", () => {
  const doc = load(input()), action = actions.find(action => action.name.startsWith("reorder siblings"));
  const selected = action.select(doc), original = [...doc.data];
  vi.spyOn(doc, "reorderBranch").mockImplementation(() => {
    const snapshot = doc.toRTJ(); snapshot.data.push(snapshot.data.shift());
    const replacement = load(snapshot), expected = [...original.slice(1), original[0]];
    runWithStructuralAuthority(() => {
      expected.forEach((node, index) => { node[INTERNAL_CHILD_INDEX] = index; });
    });
    // The former deep-equality assertion would accept these distinct objects.
    expect(replacement.data).toEqual(expected);
    expect(replacement.data[0]).not.toBe(expected[0]);
    vi.spyOn(doc, "data", "get").mockReturnValue(replacement.data);
    vi.spyOn(doc, "toRTJ").mockImplementation(() => replacement.toRTJ());
    return {ok: true, value: true};
  });
  expect(() => action.run(doc, selected)).toThrow(/toBe/);
});

const indexedCases = [
  ["clone child subtree and remove it", doc => doc.getBranch("/left/list/rtIdx0").value],
  ["remove existing subtree", doc => doc.getBranch("/left/list/rtIdx0").value],
  ["reorder siblings preserves live objects and values", doc => doc.getBranch("/left/list/rtIdx0").value],
  ["move subtree between compatible parents", doc => ({node: doc.getBranch("/left/alpha").value, parent: doc.getBranch("/right/list").value})],
  ["move subtree between compatible parents", doc => ({node: doc.getBranch("/left/list/rtIdx0").value, parent: doc.getBranch("/right").value})],
  ["move subtree between compatible parents", doc => ({node: doc.getBranch("/left/list/rtIdx0").value, parent: doc.getBranch("/right/list").value})]
];
test.each(indexedCases.map(([name, select], index) => [index, name, select]))(
  "explicit indexed branch %i: %s", (_index, name, select) => {
    const doc = load(input()), action = actions.find(action => action.name === name);
    action.run(doc, select(doc));
  }
);

test.each(indexedCases.map(([name, select], index) => [index, name, select]))(
  "indexed branch %i detects a successful result without the edit: %s", (_index, name, select) => {
    const doc = load(input()), action = actions.find(action => action.name === name), selected = select(doc);
    const target = name.startsWith("clone") ? selected.parent : doc;
    const method = name.startsWith("clone") ? "addBranch" : name.startsWith("remove") ? "deleteBranch"
      : name.startsWith("reorder") ? "reorderBranch" : "moveBranch";
    vi.spyOn(target, method).mockReturnValue({ok: true, value: method === "deleteBranch" ? selected : true});
    expect(() => action.run(doc, selected)).toThrow();
  }
);
