import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {assertJD} from "../../src/core/class-checks.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, expect, test} from "vitest";
import {RuneTree, Rune, RuneField, RuneData, RUNETREE_SCHEMA,
  createInfoJD} from "../../src/internal.ts";

import {structuralPresets, structuralOptions} from '../fixtures/structural-presets.mjs';
const wrap = (graph, items = [], data = []) => ({ $id: RUNETREE_SCHEMA[0], rtInfo: createInfoJD("entity-audit.rtj"),
  runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", rtInfo: createInfoJD("entity_audit_description"), fields: items, runes: graph}, data});
const unwrap = result => { if (!result.ok) throw result.error; return result.value; };
const load = (graph, items, data) => new RuneTree(wrap(graph, items, data));
const reload = doc => expect(new RuneTree(JSON.parse(JSON.stringify(doc)))[STORAGE_SNAPSHOT]()).toEqual(doc[STORAGE_SNAPSHOT]());

test.each([[undefined], [[]], [[0]]])("derived parentIds=%j defaults locally instead of inheriting", parentIds => {
  const graph = [
    {id: 1, name: "base", fields: [2], dataInfo: true, maxCount: 1, parentIds: [2], childIds: [3], props: {editable: false}},
    {id: 2, name: "derived", extendIds: [1], ...(parentIds ? {parentIds} : {})},
    {id: 3, name: "child", parentIds: [1]}
  ];
  const doc = load(graph, [{id: 2, key: "title", type: "str", required: true}]);
  const derived = doc.runeSet.getRune(2);
  expect(derived.parentIds).toEqual([0]);
  expect(derived.childIds).toBeUndefined();
  expect(derived.dataInfo).toBeUndefined();
  expect(derived.minCount).toBe(0);
  expect(derived.props).toEqual({editable: false});
  expect(doc.runeSet.getFieldsByRune(2).map(item => item.id)).toEqual([0, 1, 2]);
  expect(derived.fields).toEqual([0, 1]);
  reload(doc);
});

test.each([false, true])("local dataInfo=%s is independent of bases and stable after export", dataInfo => {
  const doc = load([{id: 1, name: "base", dataInfo: !dataInfo},
    {id: 2, name: "derived", extendIds: [1], dataInfo}], [], [{rune: 2, stave: "record"}]);
  expect(Boolean(doc.runeSet.getRune(2).dataInfo)).toBe(dataInfo);
  expect(Boolean(doc.data[0].rtInfo)).toBe(dataInfo);
  expect(doc[STORAGE_SNAPSHOT]().runeSet.runes[1].dataInfo).toBe(dataInfo || undefined);
  reload(doc);
});

test.each(structuralPresets)('$name structural properties stay local despite a base', preset => {
  const options = structuralOptions(preset);
  const doc = load([{id:1,name:'base',maxCount: 1},
    {id:2,name:'derived',extendIds:[1],...options,...(preset.childKeys==='indexed'?{childIds:[3]}:{})},
    {id:3,name:'leaf',parentIds:[2]}], [], [{rune:2,stave:'record'}]);
  expect(structuralOptions(doc.runeSet.getRune(2))).toEqual(options); reload(doc);
});

test.each([false, true])("transitive Item union and sdProps precedence survive graph reversal=%s", reverse => {
  const graph = Array.from({length: 10}, (_, i) => ({id: i + 1, name: `entity_${i + 1}`}));
  Object.assign(graph[0], {extendIds: [10, 2], fields: [4], props: {editable: false, priority: 0, caption: ""}});
  Object.assign(graph[1], {extendIds: [3], fields: [2], props: {priority: 2, lower: true}});
  Object.assign(graph[2], {fields: [3], props: {ancestor: true}});
  Object.assign(graph[9], {props: {priority: 10, editable: true}});
  if (reverse) graph.reverse();
  const items = [2, 3, 4].map(sdId => ({id: sdId, key: `field_${sdId}`, type: "str"}));
  const doc = load(graph, items), derived = doc.runeSet.getRune(1);
  expect(derived.props).toEqual({ancestor: true, lower: true, priority: 0, editable: false, caption: ""});
  expect(new Set(doc.runeSet.getFieldsByRune(1).map(item => item.id))).toEqual(new Set([0, 1, 2, 3, 4]));
  expect(derived.parentIds).toEqual([0]);
  reload(doc);
});

test.each([[undefined], [[]]])("empty/missing local Item and property collections do not erase inherited content (%j)", sdItems => {
  const doc = load([{id: 1, name: "base", fields: [2], props: {editable: true}},
    {id: 2, name: "derived", extendIds: [1], props: {}, ...(sdItems ? {fields: sdItems} : {})}],
  [{id: 2, key: "title", type: "str"}]);
  expect(doc.runeSet.getFieldsByRune(2).map(item => item.id)).toEqual([0, 1, 2]);
  expect(doc.runeSet.getRune(2).props).toEqual({editable: true});
  reload(doc);
});

test.each(["cycle", "diamond", "redundant ancestor"])("current inheritance rejects %s (not all are genuine cycles)", kind => {
  const graph = [
    {id: 1, name: "base"}, {id: 2, name: "left", extendIds: [1]},
    {id: 3, name: "right", extendIds: [1]}, {id: 4, name: "leaf"}
  ];
  if (kind === "cycle") { graph[0].extendIds = [2]; graph[3].extendIds = [3]; }
  if (kind === "diamond") graph[3].extendIds = [2, 3];
  if (kind === "redundant ancestor") graph[3].extendIds = [1, 2];
  let failure;
  try { load(graph); } catch (error) { failure = error; }
  expect(failure).toBeDefined();
  const messages = [];
  for (let error = failure; error; error = error.cause) messages.push(error.message);
  expect(messages.join(" ")).toMatch(kind === "cycle" ? /rune\.extend\.cycle|rune\.extend\.unresolved/i : /rune\.extend\.repeat/i);
});

test("numeric reference sorting is consistent for multi-digit IDs", () => {
  const graph = Array.from({length: 10}, (_, i) => ({id: i + 1, name: `entity_${i + 1}`}));
  Object.assign(graph[0], {parentIds: [2, 10], childIds: [2, 10], fields: [2, 10]});
  const items = Array.from({length: 9}, (_, i) => ({id: i + 2, key: `field_${i + 2}`, type: "str"}));
  const doc = load(graph, items), entity = doc.runeSet.getRune(1);
  expect(entity.parentIds).toEqual([2, 10]);
  expect(entity.childIds).toEqual([2, 10]);
  expect(doc[STORAGE_SNAPSHOT]().runeSet.runes[0].fields).toEqual([2, 10]);
  reload(doc);
});

test.each([false,true])('field required=%s controls presence and deletion', required => {
  const items=[{id:2,key:'title',type:'str',required}];
  const doc=load([{id:1,name:'folder',fields:[2]}],items,[{rune:1,stave:'record',title:'Value'}]);
  const before=doc[STORAGE_SNAPSHOT]();
  expect(doc.data[0].deleteKey('title').ok).toBe(!required);
  if(required) expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  if(required) expect(()=>load([{id:1,name:'folder',fields:[2]}],items,[{rune:1,stave:'record'}])).toThrow();
});
function tree(preset, count=1, rootLevel=false) {
  const id=rootLevel?1:2, options=structuralOptions(preset);
  const graph=[...(rootLevel?[]:[{id:1,name:'folder',childIds:[2]}]),
    {id,name:'entry',...options,...(!rootLevel?{parentIds:[1]}:{}),...(preset.childKeys==='indexed'?{childIds:[id+1]}:{})},
    {id:id+1,name:'leaf',parentIds:[id]}];
  const children=Array.from({length:count},(_,i)=>({rune:id,stave:'entry_'+i}));
  return wrap(graph,[],rootLevel?children:[{rune:1,stave:'folder',branches:children}]);
}
test.each(['none','required','at_most_one','at_least_one','zero_plus','one_plus','zero_one','exactly_one','indexed','system_required'])('rejects obsolete rule %s', rule => {
  const value=tree(structuralPresets[0]); value.runeSet.runes[0].rule=rule;
  expect(()=>new RuneTree(value)).toThrow();
});
for(const root of [false,true]) for(const preset of structuralPresets) {
  test.each([0,1,2])((root?'root ':'child ')+preset.name+' accepts count=%s', count=>{
    const allowed=(!(preset.minCount > 0)||count>0)&&((preset.maxCount === 0)||count<2);
    if(allowed) reload(new RuneTree(tree(preset,count,root)));
    else expect(()=>new RuneTree(tree(preset,count,root))).toThrow();
  });
  test((root?'root ':'child ')+preset.name+' edits preserve cardinality',()=>{
    const doc=new RuneTree(tree(preset,1,root)),parent=root?'/':'/folder',path=root?'/entry_0':'/folder/entry_0';
    const before=doc[STORAGE_SNAPSHOT]();
    expect(doc.addData(parent,{rune:root?1:2,stave:'extra'}).ok).toBe((preset.maxCount === 0));
    if(!(preset.maxCount === 0))expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
    expect(doc.renameBranch(path,'renamed').ok).toBe(true);
    const renamed=root?'/renamed':'/folder/renamed';
    expect(doc.reorderBranch(renamed,0).ok).toBe(true);
    const allowed=(preset.maxCount === 0)||!(preset.minCount > 0);
    const prior=doc[STORAGE_SNAPSHOT]();expect(doc.deleteBranch(renamed).ok).toBe(allowed);
    if(!allowed)expect(doc[STORAGE_SNAPSHOT]()).toEqual(prior);
    reload(doc);
  });
}
test.each(structuralPresets.filter(p=>p.minCount > 0))('$name moving last required child rejects atomically',preset=>{
  const value=tree(preset);value.data.push({rune:1,stave:'another',branches:[{rune:2,stave:'existing'}]});
  const doc=new RuneTree(value),before=doc[STORAGE_SNAPSHOT]();
  expect(doc.moveBranch('/folder/entry_0','/another').ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});
test("indexed container controls child keys, while its own sibling count is unrestricted", () => {
  const graph = [{id: 1, name: "list", childIds: [2], childKeys: "indexed"},
    {id: 2, name: "entry", parentIds: [1]}];
  const doc = load(graph, [], [{rune: 1, stave: "first", branches: [
    {rune: 2, stave: "rtIdx0"}, {rune: 2, stave: "rtIdx1"}]}, {rune: 1, stave: "second"}]);
  const original = unwrap(doc.getBranch("/first/rtIdx0"));
  expect(doc.renameBranch("/first/rtIdx0", "ordinary").ok).toBe(false);
  expect(doc.reorderBranch("/first/rtIdx0", 1).ok).toBe(true);
  expect(unwrap(doc.getBranch("/first/rtIdx1"))).toBe(original);
  expect(doc.deleteBranch("/first/rtIdx0").ok).toBe(true);
  expect(unwrap(doc.getBranch("/first/rtIdx0"))).toBe(original);
  reload(doc);
});

test.each([0, 2])("indexed Entity requires nonempty permitted child types (%s)", count => {
  const graph = [{id: 1, name: "list", childIds: count ? [2, 3] : [], childKeys: "indexed"},
    {id: 2, name: "entry"}, {id: 3, name: "other"}];
  if (count) expect(() => load(graph)).not.toThrow();
  else expect(() => load(graph)).toThrow();
});

test("unsafe integral structural IDs are rejected by local and complete graph checks", () => {
  const unsafe = Number.MAX_SAFE_INTEGER + 1;
  expect(Number.isSafeInteger(unsafe)).toBe(false);
  expect(() => new Rune({id: unsafe, name: "unsafe"})).toThrow();
  expect(() => new RuneField({id: unsafe, key: "unsafe", type: "str"})).toThrow();
  expect(() => RuneData.assertJD({rune: unsafe, stave: "unsafe"})).toThrow();
  expect(() => load([{rune: unsafe, stave: "unsafe"}])).toThrow();
  expect(() => load([{rune: 1, stave: "folder"}], [], [{rune: unsafe, stave: "unsafe"}])).toThrow();
});
