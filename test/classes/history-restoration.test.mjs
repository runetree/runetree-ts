import {processingUsage} from "../../src/io/processing-limits.ts";
import {restorationOwners} from "../../src/tree/restoration.ts";
import {INTERNAL_CHILDREN} from "../../src/core/internal.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {builtinStructure} from "../../src/tree/structure.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, expect, test, vi} from 'vitest';
import {planOnly} from '../restoration.fixture.mjs';
import {createInfoJD, RuneData, RuneTree} from '../../src/internal.ts';
import fixture from '../json/rtj/test-file-a.json';

class Node extends RuneData {
  createDataNode(...args) { return new Node(...args); }
  prepareField(...args) { return this.prepareSetKey(...args); }
  commitField(plan) { return this.commitPreparedMutation(plan); }
}
class Document extends RuneTree {
  createDataNode(...args) { return new Node(...args); }
  prepareState(input, bindings) { return planOnly(this.prepareRestoreDocumentWithInsertions(input, bindings)); }
  commitState(plan, origin, publish) { return this.commitPreparedRestoration(plan, origin, publish); }
  bindings() {
    const output = [], walk = nodes => nodes.forEach(node => {
      output.push({path: node.path, node}); walk(node.branches ?? []);
    });
    walk(this.data);
    return output;
  }
}
const unwrap = result => { if (!result.ok) throw result.error; return result.value; };
const node = doc => unwrap(doc.getBranch('/home/home_page1/article1'));

test('core restoration prepares without writes, detaches input, consumes once, and invalidates mutation plans', () => {
  const doc = new Document(structuredClone(fixture)), target = doc[STORAGE_SNAPSHOT](), bindings = doc.bindings();
  const original = node(doc), edit = unwrap(original.prepareField('title', 'Pending'));
  target.data[0].branches[0].branches[0].title = 'Restored';
  const before = doc[STORAGE_SNAPSHOT](), plan = unwrap(doc.prepareState(target, bindings));
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  target.data[0].branches[0].branches[0].title = 'External mutation';
  expect(doc.commitState(plan).ok).toBe(true);
  expect(node(doc)).toBe(original);
  expect(original.data.title).toBe('Restored');
  expect(original.commitField(edit).ok).toBe(false);
  expect(doc.commitState(plan).ok).toBe(false);
  expect(doc.commitState({kind: 'restoration'}).ok).toBe(false);
});

test("document metadata restoration publishes a frozen effect", () => {
  const doc = new Document(structuredClone(fixture)), batches = [], target = doc[STORAGE_SNAPSHOT]();
  doc.subscribe(batch => batches.push(batch));
  target.rtInfo.name = "restored.json";
  unwrap(doc.commitState(unwrap(doc.prepareState(target, doc.bindings()))));
  expect(batches[0].effects[0].after.name).toBe("restored.json");
  expect(Object.isFrozen(batches[0].effects[0].after)).toBe(true);
});

test("restoration delivers changed identities and an opaque replay origin", () => {
  const doc = new Document(structuredClone(fixture)), original = node(doc), parent = original.parent,
    events = [], signals = [], origin = {};
  let cursor = 0;
  doc.subscribe(batch => events.push({batch, cursor}));
  original.subscribe(() => signals.push("node"));
  parent.subscribe(() => signals.push("parent children"), {children: true});
  const target = doc[STORAGE_SNAPSHOT]();
  target.data[0].branches[0].branches[0].title = "Restored";
  unwrap(doc.commitState(unwrap(doc.prepareState(target, doc.bindings())), origin, () => { cursor = 1; }));
  expect(signals.sort()).toEqual(["node", "parent children"]);
  expect(events).toHaveLength(1);
  expect(events[0].cursor).toBe(1);
  expect(events[0].batch.kind).toBe("restoration");
  expect(events[0].batch.origin).toBe(origin);
  expect(events[0].batch.effects[0].nodes).toEqual([original]);
  unwrap(original.setKey("title", "Later"));
  expect(events[0].batch.effects[0].before.title).toBe("Article 1");
  expect(events[0].batch.effects[0].after.title).toBe("Restored");
  const same = doc[STORAGE_SNAPSHOT]();
  unwrap(doc.commitState(unwrap(doc.prepareState(same, doc.bindings()))));
  expect(events).toHaveLength(2);
});

test('invalid/foreign/duplicate bindings and stale capabilities preserve live state', () => {
  const doc = new Document(structuredClone(fixture)), other = new Document(structuredClone(fixture));
  const before = doc[STORAGE_SNAPSHOT](), bindings = doc.bindings();
  expect(doc.prepareState(before, bindings.slice(1)).ok).toBe(false);
  expect(doc.prepareState(before, [...bindings, bindings[0]]).ok).toBe(false);
  expect(doc.prepareState(before, other.bindings()).ok).toBe(false);
  const invalid = structuredClone(before);
  invalid.data[0].branches[0].branches[0].title = null;
  expect(doc.prepareState(invalid, bindings).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  const plan = unwrap(doc.prepareState(before, bindings));
  expect(other.commitState(plan).ok).toBe(false);
  unwrap(node(doc).setKey('title', 'Newer'));
  const newer = doc[STORAGE_SNAPSHOT]();
  expect(doc.commitState(plan).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(newer);
});

test('removed retained subtrees reattach with the same objects, parents, depths, and positions', () => {
  const doc = new Document(structuredClone(fixture)), before = doc[STORAGE_SNAPSHOT](), bindings = doc.bindings();
  const root = doc.data[0], original = node(doc), depth = original.depth;
  unwrap(doc.deleteBranch('/home'));
  expect(root.parent).toBeNull();
  const plan = unwrap(doc.prepareState(before, bindings));
  unwrap(doc.commitState(plan));
  expect(doc.data[0]).toBe(root);
  expect(node(doc)).toBe(original);
  expect(original.depth).toBe(depth);
  expect(original.parent).toBe(unwrap(doc.getBranch('/home/home_page1')));
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

function indexedInput(metadata, required = false) {
  const input = structuredClone(fixture), info = sdKey => metadata === 'absent' ? {} : {rtInfo: createInfoJD(sdKey, true)};
  input.runeSet.runes = [
    {id: 1, name: 'folder', fields: [2], parentIds: [0], childIds: [2, 3]},
    {id: 2, name: 'list', fields: [2], parentIds: [1, 3], childIds: [3], childKeys: "indexed"},
    {id: 3, name: 'record', fields: [2], parentIds: [1, 2], childIds: [2],
      ...(required ? {minCount: 1} : {}), dataInfo: metadata === 'tracked'}
  ];
  const records = [0, 1, 2].map(index => ({rune: 3, stave: `rtIdx${index}`, title: `Record ${index}`,
    ...info(`rtIdx${index}`), branches: [{rune: 2, stave: 'nested_list', title: 'Nested',
      branches: [{rune: 3, stave: 'rtIdx0', title: 'Nested record', ...info("rtIdx0")}]}]}));
  input.data = [{rune: 1, stave: 'ordinary_root', title: 'Root', branches: [
    {rune: 2, stave: 'named_list', title: 'List', branches: records}
  ]}];
  if (required) input.data[0].branches.push({rune: 3, stave: 'ordinary_record', title: 'Required record'});
  return input;
}

test("equal assignments still notify when tracked metadata advances without touching document modified", () => {
  const doc = new Document(indexedInput("tracked")), record = doc.data[0].branches[0].branches[0],
    signals = [], events = [], originalDocModified = doc.rtInfo.modified;
  doc.subscribe(batch => events.push(batch));
  record.subscribe(() => signals.push(record.rtInfo.modified));
  const now = vi.spyOn(Date, "now").mockReturnValue(record.rtInfo.modified + 1000);
  try {
    unwrap(record.setKey("title", "Record 0"));
    unwrap(record.setKey("title", "Record 0"));
    expect(signals).toHaveLength(1);
    expect(events).toHaveLength(1);
    expect(events[0].effects[0].changesData).toBe(false);
    expect(doc.rtInfo.modified).toBe(originalDocModified);
  } finally {
    now.mockRestore();
  }
});

test("explicit restoration preserves supplied document rtInfo.modified even after wall-clock time advances", () => {
  const doc = new Document(structuredClone(fixture));
  const target = doc[STORAGE_SNAPSHOT](), bindings = doc.bindings();
  const preservedModified = target.rtInfo.modified;
  const now = vi.spyOn(Date, "now").mockReturnValue(preservedModified + 50000);
  try {
    unwrap(node(doc).setKey("title", "Live edit"));
    expect(doc.rtInfo.modified).toBe(preservedModified + 50000);
    now.mockReturnValue(preservedModified + 90000);
    const plan = unwrap(doc.prepareState(target, bindings));
    expect(doc.commitState(plan).ok).toBe(true);
    expect(doc.rtInfo.modified).toBe(preservedModified);
    expect(doc.toRTJ().rtInfo.modified).toBe(preservedModified);
  } finally {
    now.mockRestore();
  }
});

test("failed manage restores indexed identities, metadata and budget and invalidates capabilities", () => {
  const doc = new Document(indexedInput("tracked")), before = doc[STORAGE_SNAPSHOT](),
    bindings = doc.bindings(), usage = processingUsage(doc),
    list = doc.data[0].branches[0], original = [...list.branches],
    staleRestore = unwrap(doc.prepareState(before, bindings));
  let temporary, staleField;
  const result = doc.manage(draft => {
    draft.remove("/" + original[0].path);
    expect(list.branches[0]).toBe(original[1]);
    unwrap(original[0].setKey("title", "Detached edit"));
    staleField = unwrap(original[1].prepareField("title", "Stale edit"));
    temporary = draft.addData("/" + list.path, {stave: "rtIdx2", rune: 3, title: "Temporary"});
    draft.remove("/" + temporary.path);
    unwrap(doc.setNameLang("temporary_document.json"));
    throw new Error("abort");
  });
  expect(result.ok).toBe(false);
  expect(result.error.context.rule).toBe("tree.manage.rollback");
  expect(result.error.cause.message).toBe("abort");
  expect(temporary).toBeInstanceOf(Node);
  expect(temporary.parent).toBeNull();
  expect(restorationOwners.has(temporary)).toBe(false);
  expect(processingUsage(temporary)).toBeUndefined();
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(processingUsage(doc)).toEqual(usage);
  bindings.forEach(({path, node}) => expect(unwrap(doc.getBranch("/" + path))).toBe(node));
  expect(list.branches.map(node => node.index)).toEqual([0, 1, 2]);
  expect(original[1].commitField(staleField).ok).toBe(false);
  expect(doc.commitState(staleRestore).ok).toBe(false);
});

const scenarios = ['absent', 'supplied', 'tracked'].flatMap(metadata =>
  [[0], [1], [2], [0, 2], [0, 1, 2]].map(moved => [metadata, moved]));
test.each(scenarios)('partial indexed restoration preserves retained identities: metadata=%s moved=%j', (metadata, moved) => {
  const doc = new Document(indexedInput(metadata)), before = doc[STORAGE_SNAPSHOT](), originalBindings = doc.bindings(),
    root = doc.data[0], list = root[INTERNAL_CHILDREN][0], records = list[INTERNAL_CHILDREN],
    originalInfo = records.map(record => record.rtInfo), target = structuredClone(before);
  target.data[0].branches = moved.map(index => {
    const data = records[index][STORAGE_SNAPSHOT](true); data.stave = `moved_${index}`;
    if (data.rtInfo) data.rtInfo.name = data.stave;
    return data;
  });
  const bindings = [{path: root.path, node: root}];
  const bindSubtree = (record, data, path) => {
    bindings.push({path, node: record});
    data.branches?.forEach((child, index) => bindSubtree(record.branches[index], child, `${path}/${child.stave}`));
  };
  target.data[0].branches.forEach((data, position) =>
    bindSubtree(records[moved[position]], data, `ordinary_root/${data.stave}`));
  const pending = unwrap(records[0].prepareField('title', 'Pending'));
  vi.advanceTimersByTime(1000);
  const plan = unwrap(doc.prepareState(target, bindings));
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(list.getBranchStaves()).toEqual(["rtIdx0", "rtIdx1", "rtIdx2"]);
  const validation = vi.spyOn(builtinStructure, 'assertData');
  const factory = vi.spyOn(doc, 'createDataNode');
  unwrap(doc.commitState(plan));
  expect(validation).not.toHaveBeenCalled();
  expect(factory).not.toHaveBeenCalled();
  validation.mockRestore(); factory.mockRestore();
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(target);
  expect(new RuneTree(target)[STORAGE_SNAPSHOT]()).toEqual(target);
  expect(records[0].commitField(pending).ok).toBe(false);
  expect(list.parent).toBeNull();
  expect(list.depth).toBe(0);
  const remaining = records.filter((_, index) => !moved.includes(index));
  expect(list[INTERNAL_CHILDREN]).toEqual(remaining);
  remaining.forEach((record, index) => {
    expect(list[INTERNAL_CHILDREN][index]).toBe(record);
    expect(record.stave).toBe(`rtIdx${index}`);
    expect(record.index).toBe(index);
    expect(record.parent).toBe(list);
    expect(record.depth).toBe(1);
    expect(record.path).toBe(`named_list/rtIdx${index}`);
    const info = originalInfo[records.indexOf(record)];
    expect(record.rtInfo).toEqual(info ? {...info, name: record.stave} : undefined);
    const nested = record[INTERNAL_CHILDREN][0], leaf = nested[INTERNAL_CHILDREN][0];
    expect(nested.parent).toBe(record); expect(nested.depth).toBe(2);
    expect(leaf.parent).toBe(nested); expect(leaf.depth).toBe(3);
    expect(leaf.path).toBe(`named_list/rtIdx${index}/nested_list/rtIdx0`);
  });
  // Retained nodes can still be edited; undo restores the exact captured state and identities.
  if (remaining.length) expect(remaining[0].setKey('title', 'Detached edit').ok).toBe(true);
  unwrap(doc.commitState(unwrap(doc.prepareState(before, originalBindings))));
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(root[INTERNAL_CHILDREN][0]).toBe(list);
  records.forEach((record, index) => expect(list[INTERNAL_CHILDREN][index]).toBe(record));
  unwrap(doc.commitState(unwrap(doc.prepareState(target, bindings))));
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(target);
  expect(list.getBranchStaves()).toEqual(remaining.map((_, index) => `rtIdx${index}`));
});

test('partial detached trees may violate cardinality without blocking a valid live restoration', () => {
  const doc = new Document(indexedInput('absent', true)), root = doc.data[0], list = root[INTERNAL_CHILDREN][0],
    before = doc[STORAGE_SNAPSHOT](), originalBindings = doc.bindings(), target = structuredClone(before), records = list[INTERNAL_CHILDREN];
  target.data[0].branches = records.map((record, index) => ({...record[STORAGE_SNAPSHOT](true), stave: `moved_${index}`}));
  const bindings = [{path: root.path, node: root}];
  const bind = (record, data, path) => {
    bindings.push({path, node: record});
    data.branches?.forEach((child, index) => bind(record.branches[index], child, `${path}/${child.stave}`));
  };
  records.forEach((record, index) => bind(record, target.data[0].branches[index], `ordinary_root/moved_${index}`));
  unwrap(doc.commitState(unwrap(doc.prepareState(target, bindings))));
  expect(list[INTERNAL_CHILDREN]).toEqual([]);
  expect(list.runeDefinition.isStruct(list[STORAGE_SNAPSHOT](true), root[STORAGE_SNAPSHOT]())).toBe(false);
  expect(new RuneTree(doc[STORAGE_SNAPSHOT]())[STORAGE_SNAPSHOT]()).toEqual(target);
  unwrap(doc.commitState(unwrap(doc.prepareState(before, originalBindings))));
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test('restoration normalizes partial nested indexed lists and preserves ordinary detached child keys', () => {
  for (const [metadata, indexed] of [['tracked', true], ['tracked', false], ['supplied', true], ['supplied', false]]) {
    const tracked = metadata === 'tracked', input = indexedInput(metadata);
    if (!indexed) delete input.runeSet.runes[1].childKeys;
    const nestedData = input.data[0].branches[0].branches[0].branches[0];
    nestedData.branches = [0, 1, 2].map(index => ({rune: 3, stave: `rtIdx${index}`,
      title: `Nested ${index}`, rtInfo: createInfoJD(`rtIdx${index}`, true)}));
    const doc = new Document(input), root = doc.data[0], outer = root[INTERNAL_CHILDREN][0],
      nested = outer[INTERNAL_CHILDREN][0][INTERNAL_CHILDREN][0], children = nested[INTERNAL_CHILDREN],
      moved = children[1], retainedInfo = children[2].rtInfo, originalBindings = doc.bindings(),
      before = doc[STORAGE_SNAPSHOT](), target = structuredClone(before);
    target.data[0].branches = [{...moved[STORAGE_SNAPSHOT](true), stave: 'moved_record',
      ...(tracked ? {rtInfo: {...moved.rtInfo, name: 'moved_record'}} : {})}];
    const bindings = [{path: root.path, node: root}, {path: 'ordinary_root/moved_record', node: moved}];
    unwrap(doc.commitState(unwrap(doc.prepareState(target, bindings))));
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(target);
    expect(nested[INTERNAL_CHILDREN]).toEqual([children[0], children[2]]);
    expect(nested.getBranchStaves()).toEqual(indexed ? ["rtIdx0", "rtIdx1"] : ["rtIdx0", "rtIdx2"]);
    expect(nested[INTERNAL_CHILDREN][1].index).toBe(1);
    expect(nested[INTERNAL_CHILDREN][1].parent).toBe(nested);
    expect(nested[INTERNAL_CHILDREN][1].depth).toBe(3);
    // Untracked records drop their supplied metadata; tracked ones keep it and follow renumbering.
    expect(nested[INTERNAL_CHILDREN][1].rtInfo).toEqual(tracked ? {...retainedInfo,
      name: indexed ? "rtIdx1" : "rtIdx2"} : undefined);
    unwrap(doc.commitState(unwrap(doc.prepareState(before, originalBindings))));
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
    expect(nested[INTERNAL_CHILDREN][1]).toBe(moved);
  }
});

test('malformed restoration options preserve state and other prepared capabilities', () => {
  const doc = new Document(structuredClone(fixture)), before = doc[STORAGE_SNAPSHOT](), bindings = doc.bindings(),
    original = node(doc), pending = unwrap(original.prepareField('title', 'Still valid'));
  for (const change of [target => { target.lang = ['fr']; },
    target => { target.runeSet.fields[0].rule = null; }]) {
    const target = structuredClone(before); change(target);
    expect(doc.prepareState(target, bindings).ok).toBe(false);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  }
  expect(original.commitField(pending).ok).toBe(true);
  expect(original.getKey('title').value).toBe('Still valid');
});
