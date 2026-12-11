// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {createInfoJD, RUNETREE_SCHEMA} from "../../src/index.ts";
import {INTERNAL_CHILD_INDEX} from "../../src/core/internal.ts";
import {runWithStructuralAuthority} from "../../src/core/structural-authority.ts";
import {actions, assertLoadedData, load, targetIdentity} from "../qualification/actions.mjs";
import {planExample, registerExample, reportEntries} from "../qualification/registration.mjs";

beforeEach(() => vi.setSystemTime(new Date("2030-01-01T00:00:00Z")));
afterEach(() => { vi.restoreAllMocks();  });

test.each([undefined, null, false, 0, ""])("registration preserves arbitrary selector failure %j", failure => {
  const select = vi.fn(() => { throw failure; }), run = vi.fn();
  const plan = planExample(JSON.stringify(input()), "synthetic", [{name: "fault", select, run}]);
  const checks = [];
  registerExample(plan, (name, callback) => checks.push({name, callback}));
  expect(checks.map(c => c.name)).toEqual(["load validation", "fault"]);
  checks[0].callback();
  let caught;
  try { checks[1].callback(); } catch (error) { caught = error; }
  expect(caught).toBeInstanceOf(Error);
  expect(Object.hasOwn(caught, "cause")).toBe(true);
  expect(caught.cause).toBe(failure);
  expect(select).toHaveBeenCalledTimes(1);
  expect(run).not.toHaveBeenCalled();
  expect(plan.entries[0].status).toBe("failed");
});

function input() {
  // Every rune tracks metadata (dataInfo: true), so stored records carry rtInfo.
  const leaf = (rune, stave) => ({rune, stave, title: "Value", rtInfo: createInfoJD(stave, true)});
  const parent = key => ({rune: 1, stave: key, title: "Parent", optional: 2, rtInfo: createInfoJD(key, true), branches: [
    leaf(2, "alpha"), leaf(2, "bravo"),
    {rune: 3, stave: "list", title: "List", rtInfo: createInfoJD("list", true), branches: [leaf(2, "rtIdx0"), leaf(2, "rtIdx1")]},
    leaf(4, "required_child"), leaf(5, "single_child")
  ]});
  return { $id: RUNETREE_SCHEMA, rtInfo: createInfoJD("harness.json"), runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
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

function counted(minCount, maxCount, count, indexed = false) {
  const source = input();
  source.runeSet.runes = [
    {id: 1, name: "folder", fields: [2], childIds: [2], ...(indexed ? {childKeys: "indexed"} : {})},
    {id: 2, name: "entry", fields: [2], parentIds: [1], minCount, maxCount}
  ];
  source.data = [{rune: 1, stave: "root", title: "Value", branches:
    Array.from({length: count}, (_,i) => ({rune: 2, stave: indexed ? `rtIdx${i}` : `item_${i}`, title: "Value"}))}];
  return source;
}

test.each([false, true])("numeric cardinality selectors and operations (indexed=%s)", indexed => {
  const removal = actions.find(a => a.name === "remove existing subtree");
  const protectedAction = actions.find(a => a.name === "protected entity removal rejects atomically");
  const clone = actions.find(a => a.name === "clone child subtree and remove it");
  const maximum = actions.find(a => a.name === "single-instance entity rejects a second sibling");
  for (const [min, max, count] of [[0,0,1], [1,3,1], [2,3,2], [2,3,3]]) {
    const doc = load(counted(min, max, count, indexed));
    const childTargets = action => action.selectAll(doc).filter(n => n.parent);
    expect(childTargets(removal).length > 0).toBe(count > min);
    expect(childTargets(protectedAction).length > 0).toBe(min > 0 && count === min);
    expect(childTargets(clone).length > 0).toBe(max === 0 || count < max);
    expect(childTargets(maximum).length > 0).toBe(max > 0 && count === max);
    for (const action of [removal, protectedAction, clone, maximum]) {
      const fresh = load(counted(min, max, count, indexed));
      const target = action.selectAll(fresh).find(n => n.parent);
      if (target) action.run(fresh, target);
    }
  }
});

test("root count boundaries support finite spare capacity and protected minima", () => {
  const clone = actions.find(a => a.name === "clone root subtree and remove it");
  const removal = actions.find(a => a.name === "remove existing subtree");
  for (const count of [2, 3]) {
    const source = counted(2, 3, count);
    source.data = source.data[0].branches;
    source.runeSet.runes = [source.runeSet.runes[1]];
    source.runeSet.runes[0].id = 1;
    source.data.forEach(n => { n.rune = 1; });
    source.runeSet.runes[0].parentIds = [0];
    const doc = load(source);
    expect(clone.selectAll(doc).length > 0).toBe(count === 2);
    expect(removal.selectAll(doc).length > 0).toBe(count === 3);
    const action = count === 2 ? clone : removal;
    action.run(doc, action.select(doc));
  }
});

test("registration enumerates every editable field on every node and replays stable targets", () => {
  const action = actions.find(a => a.name === "field edit: set");
  const doc = load(input()), targets = action.selectAll(doc).map(targetIdentity);
  expect(targets).toContainEqual({path: "/left", field: "optional", destination: null});
  expect(targets).toContainEqual({path: "/right", field: "optional", destination: null});
  expect(new Set(targets.map(JSON.stringify)).size).toBe(targets.length);
  const plan = planExample(JSON.stringify(input()), "synthetic", [action]);
  const checks = [];
  registerExample(plan, (name, run) => checks.push({name, run}));
  expect(new Set(checks.map(c => c.name)).size).toBe(checks.length);
  checks.forEach(c => c.run());
  expect(reportEntries(plan).every(e => e.status === "passed")).toBe(true);
  expect(plan.entries.map(e => e.target)).toEqual(targets);
});

test("bounded search gaps cannot be counted as exclusions or passing qualification", () => {
  const source = counted(0,0,1);
  source.runeSet.fields[0] = {id: 2, key: "title", type: "str", constraint: {minLength: 6, maxLength: 6}};
  source.data[0].title = "123456";
  source.data[0].branches[0].title = "123456";
  // Every built-in string candidate for digits has the wrong length or is unchanged.
  const action = actions.find(a => a.name === "field edit: set");
  const plan = planExample(JSON.stringify(source), "synthetic", [action]);
  expect(plan.entries.some(e => e.status === "unresolved" && e.exclusionKind === "search_exhausted")).toBe(true);
  const checks = [];
  registerExample(plan, (_name, run) => checks.push(run));
  expect(() => checks.forEach(run => run())).toThrow(/Unresolved selection/);
});

test("const gaps are explicitly inapplicable, not bounded search failures", () => {
  const source = counted(0,0,1);
  source.runeSet.fields[0].constraint = {const: "Value"};
  const plan = planExample(JSON.stringify(source), "synthetic", [actions.find(a => a.name === "field edit: set")]);
  expect(plan.entries).toHaveLength(2);
  expect(plan.entries.every(e => e.status === "excluded" && e.exclusionKind === "not_applicable")).toBe(true);
});

test("move enumeration respects effective depth including subtree height", () => {
  const source = counted(0, 3, 2);
  source.runeSet.runes[0].parentIds = [0, 1];
  source.runeSet.runes[0].childIds = [1, 2];
  const chain = {rune: 1, stave: "deep_0", title: "Value"};
  let tail = chain;
  for (let i = 1; i < 34; i++) {
    const child = {rune: 1, stave: `deep_${i}`, title: "Value"};
    tail.branches = [child]; tail = child;
  }
  source.data.push(chain);
  const action = actions.find(a => a.name === "move subtree between compatible parents");
  for (const limit of [34, 35, 36]) {
    const doc = load(source, {limits: {maxDepth: limit}});
    const targets = action.selectAll(doc);
    const deepest = targets.find(t => t.node.path === "/root/item_0" && t.parent.depth === 33);
    expect(Boolean(deepest)).toBe(limit >= 35);
    if (deepest) action.run(doc, deepest);
  }
  const small = input();
  small.runeSet.runes[1].childIds = [2];
  small.runeSet.runes[1].parentIds.push(2);
  small.data[0].branches[0].branches = [{rune: 2, stave: "leaf", title: "Value", rtInfo: createInfoJD("leaf", true)}];
  small.data[1].branches = small.data[1].branches.filter(n => n.stave !== "alpha");
  const doc = load(small, {limits: {maxDepth: 3}});
  const targets = action.selectAll(doc);
  expect(targets.some(t => t.node.path === "/left/alpha" && t.parent.path === "/right")).toBe(true);
  expect(targets.some(t => t.node.path === "/left/alpha" && t.parent.path === "/right/list")).toBe(false);
});

test("moves permit spare finite capacity and reject destinations at maximum", () => {
  const source = counted(2, 3, 3);
  source.data.push({...structuredClone(source.data[0]), stave: "other"});
  source.data[1].branches.pop();
  source.data[1].branches.forEach((n,i) => { n.stave = `other_${i}`; });
  const action = actions.find(a => a.name === "move subtree between compatible parents");
  const doc = load(source), selected = action.selectAll(doc).find(t => t.node.path === "/root/item_0" && t.parent.path === "/other");
  expect(selected).toBeTruthy();
  action.run(doc, selected);
  expect(action.selectAll(doc).some(t => t.node.parent.path === "/root")).toBe(false);
  expect(action.selectAll(doc).some(t => t.parent.path === "/other")).toBe(false);
});

test.each(actions.map(action => [action.name, action]))("all synthetic targets execute: %s", (_name, action) => {
  const plan = planExample(JSON.stringify(input()), "synthetic", [action]);
  const checks = [];
  registerExample(plan, (_name, run) => checks.push(run));
  checks.forEach(run => run());
  expect(reportEntries(plan).filter(e => e.status !== "excluded").every(e => e.status === "passed")).toBe(true);
});

// Example coverage can legitimately skip an action, but no action may go untested.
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
  source.data = [{rune: 2, stave: "root", title: "Value", rtInfo: createInfoJD("root", true)}];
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

test.each(["none", "false success", "value corruption"])("sole indexed child move oracle: %s", fault => {
  const source = input();
  source.data[0].branches.find(node => node.stave === "list").branches.pop();
  const doc = load(source), node = doc.getBranch("/left/list/rtIdx0").value;
  const parent = doc.getBranch("/right/list").value, originalParent = node.parent;
  const action = actions.find(action => action.name === "move subtree between compatible parents");
  if (fault === "false success") vi.spyOn(doc, "moveBranch").mockReturnValue({ok: true, value: true});
  if (fault === "value corruption") {
    const move = doc.moveBranch.bind(doc);
    vi.spyOn(doc, "moveBranch").mockImplementation((...args) => {
      const result = move(...args);
      node.setKey("title", "Corrupted");
      return result;
    });
  }
  if (fault !== "none") expect(() => action.run(doc, {node, parent})).toThrow();
  else {
    action.run(doc, {node, parent});
    expect(node.parent).toBe(parent);
    expect(doc.getBranch(node.path).value).toBe(node);
    expect(originalParent.toRTJ()).not.toHaveProperty("branches");
  }
});

test.each([false, true])("sole child move clears source export, indexed=%s", indexed => {
  const source = counted(0, 0, 1, indexed);
  source.data.push({rune: 1, stave: "destination", title: "Destination"});
  const doc = load(source), originalParent = doc.data[0], node = originalParent.branches[0], parent = doc.data[1];
  actions.find(action => action.name === "move subtree between compatible parents").run(doc, {node, parent});
  expect(originalParent.toRTJ()).not.toHaveProperty("branches");
  expect(parent.branches[0]).toBe(node);
});
