// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {INTERNAL_CHILDREN} from "../../src/core/internal.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import Ajv from "ajv";
import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {RuneData, RuneTree, RuneField, Rune, RUNETREE_SCHEMA,
  BASE_FIELDS, GRAPH_ZERO, createInfoJD, normEntityJD, normFieldJD, validateDelete} from "../../src/internal.ts";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import documentSchema from "../../src/schema/runetree-schema.json";

const ajv = new Ajv({logger: false, coerceTypes: false, useDefaults: false, removeAdditional: false});
const descriptionValid = ajv.compile(descriptionSchema), documentValid = ajv.compile(documentSchema);
const now = Date.UTC(2030, 0, 1);
beforeEach(() => {  vi.setSystemTime(now); });
const unwrap = result => { if (!result.ok) throw result.error; return result.value; };
const fresh = () => ({ $id: RUNETREE_SCHEMA[0], rtInfo: createInfoJD("stage-three.rtj"), runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
  rtInfo: createInfoJD("stage_three_description"), fields: [{id: 2, key: "title", type: "str"}],
  runes: [{id: 1, name: "folder", fields: [2]}, {id: 2, name: "entry", parentIds: [1]}]
}, data: [{rune: 1, stave: "record", title: "Value"}]});
const reload = doc => {
  const output = doc[STORAGE_SNAPSHOT](); expect(documentValid(output)).toBe(true);
  expect(new RuneTree(JSON.parse(JSON.stringify(output)))[STORAGE_SNAPSHOT]()).toEqual(output);
};

import {structuralPresets, structuralOptions} from '../fixtures/structural-presets.mjs';
test.each(structuralPresets)('$name agrees across schemas, constructors, normalizers',preset=>{
  const value=fresh(),entity=value.runeSet.runes[0];
  Object.assign(entity,structuralOptions(preset));if(preset.childKeys==='indexed')entity.childIds=[2];
  const before=structuredClone(value);
  expect(descriptionValid(value.runeSet)).toBe(true);expect(documentValid(value)).toBe(true);
  const rune=new Rune(entity);expect(structuralOptions(rune)).toEqual(structuralOptions(preset));
  expect(()=>normEntityJD(entity)).not.toThrow();reload(new RuneTree(value));expect(value).toEqual(before);
});
test.each([null,0,'required',[],{}])('field rejects malformed required %j',required=>{
  const value=fresh(),item=value.runeSet.fields[0];item.required=required;
  expect(descriptionValid(value.runeSet)).toBe(false);expect(()=>new RuneField(item)).toThrow();
  expect(()=>normFieldJD(item)).toThrow();expect(()=>new RuneTree(value)).toThrow();
});
test("system definitions stay protected internally and cannot be injected into user Descriptions", () => {
  const doc = new RuneTree(fresh());
  for (const definition of BASE_FIELDS) {
    expect(new RuneField(definition).required).toBe(true); expect(normFieldJD(definition).required).toBe(true);
    expect(() => new RuneField({...definition, rule:"obsolete"})).toThrow();
    const value = fresh(); value.runeSet.fields.unshift(structuredClone(definition));
    expect(descriptionValid(value.runeSet)).toBe(false); expect(() => new RuneTree(value)).toThrow();
  }
  expect(new Rune(GRAPH_ZERO, doc.runeSet).minCount).toBe(1);
  expect(doc.runeSet.fields.slice(0, 2).every(item => item.required === true)).toBe(true);
  expect(doc.runeSet.runes[0].minCount).toBe(1);
  expect(validateDelete({runeDefinition: {minCount: 1}, runeId: 0, stave: "system"}, []).ok).toBe(false);
  const value = fresh(); value.runeSet.runes.unshift(structuredClone(GRAPH_ZERO));
  expect(descriptionValid(value.runeSet)).toBe(false); expect(() => new RuneTree(value)).toThrow();
  expect(doc[STORAGE_SNAPSHOT]().runeSet.fields.every(item => item.id >= 2)).toBe(true); reload(doc);
});

test("standalone Entity and normalization helpers sort all four reference lists numerically without mutation", () => {
  const value = {id: 1, name: "entity", parentIds: [10, 2, 3, 2], childIds: [10, 3, 2],
    extendIds: [10, 3, 2], fields: [10, 3, 2]}, before = structuredClone(value);
  for (const output of [normEntityJD(value), new Rune(value)[STORAGE_SNAPSHOT]()]) {
    for (const key of ["parentIds", "childIds", "extendIds", "fields"]) expect(output[key]).toEqual([2, 3, 10]);
  }
  expect(value).toEqual(before);
});

test("assembled lexical references and effective Items are numeric; records, values, enums retain order", () => {
  const value = fresh();
  value.runeSet.runes = Array.from({length: 10}, (_, i) => ({id: i + 1, name: `entity_${i + 1}`}));
  value.runeSet.fields = Array.from({length: 9}, (_, i) => ({id: i + 2, key: `field_${i + 2}`, type: "numb"}));
  value.runeSet.fields[0].type = "ary-num"; value.runeSet.fields[1].constraint = {enum: [10, 2]};
  Object.assign(value.runeSet.runes[0], {extendIds: [10, 2], parentIds: [10, 2], childIds: [10, 2], fields: [10, 2]});
  value.runeSet.runes[1].props = {priority: "low"}; value.runeSet.runes[9].props = {priority: "high"};
  value.runeSet.runes[3].fields = [2];
  const contributed = value.runeSet.runes.pop(); contributed.childIds = [3, 2];
  value.runeSet.runes.push(contributed);
  value.data = [{rune: 4, stave: "zulu", field_2: [10, 2]}, {rune: 4, stave: "alpha", field_2: [2, 10]}];
  const before = structuredClone(value), doc = new RuneTree(value), entity = doc.runeSet.getRune(1);
  expect(entity.parentIds).toEqual([2, 10]); expect(entity.childIds).toEqual([2, 10]); expect(entity.extendIds).toEqual([2, 10]);
  expect(doc.runeSet.getFieldsByRune(1).map(item => item.id)).toEqual([0, 1, 2, 10]);
  expect(doc.runeSet.getRune(10).childIds).toEqual([2, 3]); expect(entity.props.priority).toBe("high");
  expect(doc[STORAGE_SNAPSHOT]().runeSet.fields[1].constraint.enum).toEqual([10, 2]);
  expect(doc[STORAGE_SNAPSHOT]().data).toEqual(value.data);
  expect(value).toEqual(before); reload(doc);
});

function deletionInput(required = true, root = false, indexed = false) {
  const value = fresh();
  if (root) {
    value.runeSet.runes = [{id: 1, name: "entry", minCount: required ? 1 : 0, fields: [2], dataInfo: true}];
    value.data = ["first", "second"].map(sdKey => ({rune: 1, stave: sdKey, title: sdKey}));
  } else {
    Object.assign(value.runeSet.runes[0], {childIds: [2], dataInfo: true, ...(indexed ? {childKeys: "indexed"} : {})});
    Object.assign(value.runeSet.runes[1], {minCount: required ? 1 : 0, fields: [2], dataInfo: true});
    value.data = [{rune: 1, stave: "folder", title: "Parent", branches: [0, 1].map(i => ({rune: 2,
      stave: indexed ? `rtIdx${i}` : `entry_${i}`, title: `Entry ${i}`}))}];
  }
  return value;
}
class Node extends RuneData {
  rejectFinal = false;
  get fieldValidationRune() { return this.rejectFinal ? {assertStruct: () => false} : super.fieldValidationRune; }
  prepareTitle() { return this.prepareSetKey("title", "Pending"); }
  prepareDelete(key) { return this.prepareDeleteBranch(key); }
  commit(plan) { return this.commitPreparedMutation(plan); }
}
class Document extends RuneTree {
  rejectFinal = false;
  createDataNode(...args) { return new Node(...args); }
  assertRootStruct(roots) { if (this.rejectFinal) throw new Error("Rejected final roots"); super.assertRootStruct(roots); }
  prepareDelete(key) { return this.prepareDeleteRoot(key); }
  prepareName() { return this.prepareSetNameLang("pending.rtj"); }
  commit(plan) { return this.commitPreparedMutation(plan); }
}

for (const root of [false, true]) {
  test.each([true])(`root=${root}: %s deletes a nonlast instance, protects the last and preserves metadata`, rule => {
    const value = deletionInput(rule, root), doc = new Document(value);
    const siblings = root ? doc.data : doc.data[0][INTERNAL_CHILDREN], first = siblings[0], survivor = siblings[1], metadata = survivor.rtInfo;
    vi.setSystemTime(now + 1000);
    expect(unwrap(doc.deleteBranch("/" + first.path))).toBe(first);
    expect(first.parent).toBeNull(); expect(first.index).toBe(0);
    expect(unwrap(doc.getBranch("/" + survivor.path))).toBe(survivor); expect(survivor.index).toBe(0); expect(survivor.rtInfo).toEqual(metadata);
    const before = doc[STORAGE_SNAPSHOT](), target = root ? doc : doc.data[0], pending = unwrap(root ? doc.prepareName() : target.prepareTitle());
    expect(doc.deleteBranch("/" + survivor.path).ok).toBe(false); expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
    unwrap(target.commit(pending)); reload(doc);
  });
  test(`root=${root}: final-structure rejection is atomic and preserves a pending plan`, () => {
    const doc = new Document(deletionInput(true, root)), target = root ? doc : doc.data[0];
    const pending = unwrap(root ? doc.prepareName() : target.prepareTitle()), before = doc[STORAGE_SNAPSHOT]();
    target.rejectFinal = true;
    expect(doc.deleteBranch("/" + (root ? "first" : "folder/entry_0")).ok).toBe(false); expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
    target.rejectFinal = false; unwrap(target.commit(pending)); reload(doc);
  });
  test(`root=${root}: prepared required deletion commits once and stale plans reject`, () => {
    const doc = new Document(deletionInput(true, root)), target = root ? doc : doc.data[0], key = root ? "first" : "entry_0";
    const plan = unwrap(target.prepareDelete(key)); vi.setSystemTime(now + 1000);
    const removed = unwrap(target.commit(plan)); expect(removed.stave).toBe(key); expect(target.commit(plan).ok).toBe(false); reload(doc);
    const other = new Document(deletionInput(true, root)), owner = root ? other : other.data[0], stale = unwrap(owner.prepareDelete(key));
    unwrap((root ? other.data[0] : owner).setKey("title", "Changed"));
    const before = other[STORAGE_SNAPSHOT](); expect(owner.commit(stale).ok).toBe(false); expect(other[STORAGE_SNAPSHOT]()).toEqual(before);
  });
}

test("siblings of other Entity types and records under another parent do not satisfy required presence", () => {
  const value = deletionInput(); value.runeSet.runes.push({id: 3, name: "other", parentIds: [1]});
  value.runeSet.runes[0].childIds.push(3);
  value.data[0].branches = [value.data[0].branches[0], {rune: 3, stave: "other"}];
  value.data.push({...structuredClone(value.data[0]), stave: "another"});
  const doc = new RuneTree(value), before = doc[STORAGE_SNAPSHOT]();
  expect(doc.deleteBranch("/folder/entry_0").ok).toBe(false); expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});
test("indexed required deletion renumbers survivors and metadata without replacing identities", () => {
  const doc = new Document(deletionInput(true, false, true)), parent = doc.data[0], survivor = parent[INTERNAL_CHILDREN][1], original = survivor.rtInfo;
  vi.setSystemTime(now + 1000); unwrap(doc.deleteBranch("/folder/rtIdx0"));
  expect(parent[INTERNAL_CHILDREN][0]).toBe(survivor); expect(survivor.stave).toBe("rtIdx0");
  expect(survivor.rtInfo).toEqual({...original, name: "rtIdx0"});
  expect(parent.rtInfo.modified).toBe(now + 1000);
  const before = doc[STORAGE_SNAPSHOT](); expect(doc.deleteBranch("/folder/rtIdx0").ok).toBe(false); expect(doc[STORAGE_SNAPSHOT]()).toEqual(before); reload(doc);
});
