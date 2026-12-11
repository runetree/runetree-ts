// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {INTERNAL_CHILDREN} from "../../src/core/internal.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {planOnly} from "../restoration.fixture.mjs";
import {RuneData, RuneTree, RuneTreeError} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

class Node extends RuneData {
  createDataNode(...args) { return new Node(...args); }
  prepareValue(value) { return this.prepareSetKey("checked", value); }
  commit(plan) { return this.commitPreparedMutation(plan); }
}
class Document extends RuneTree {
  createDataNode(...args) { return new Node(...args); }
  prepareState(input, bindings) { return planOnly(this.prepareRestoreDocumentWithInsertions(input, bindings)); }
  commitState(plan) { return this.commitPreparedRestoration(plan); }
  bindings() {
    const output = [], walk = nodes => nodes.forEach(node => {
      output.push({path: node.path, node}); walk(node.branches ?? []);
    });
    walk(this.data);
    return output;
  }
}
beforeEach(() => {  vi.setSystemTime(new Date("2026-10-11T12:00:00Z")); });
const unwrap = result => { if (!result.ok) throw result.error; return result.value; };

function setup(constraint, options = {}) {
  const input = structuredClone(fixture);
  const value = constraint.const ?? constraint.enum?.[0];
  const type = options.type ?? (Object.keys(constraint).some(k => ['minItems','maxItems','uniqueItems'].includes(k)) ? 'ary-num'
    : Object.keys(constraint).some(k => ['minProperties','maxProperties'].includes(k)) ? 'obj-num'
    : value !== undefined ? ({string:'str',number:'numb',boolean:'bool'})[typeof value]
    : Object.keys(constraint).some(k => ['minimum','maximum','exclusiveMinimum','exclusiveMaximum','multipleOf'].includes(k)) ? 'numb' : 'str');
  input.runeSet.fields.push({id:4,key:'checked',type,constraint,...(options.required?{required: true}:{})});
  for(const entity of input.runeSet.runes){entity.fields.push(4);entity.dataInfo=true;}
  if(options.required){const walk=nodes=>nodes.forEach(node=>{node.checked=value??'ok';walk(node.branches??[]);});walk(input.data);}
  const doc = new Document(input), target = doc.data[0][INTERNAL_CHILDREN][0];
  return {doc, target, input, conversions: () => 0};
}

const rules = [
  [{minimum: 1}, 1, 0], [{maximum: 1}, 1, 2],
  [{exclusiveMinimum: 1}, 2, 1], [{exclusiveMaximum: 1}, 0, 1],
  [{multipleOf: 3}, 6, 1.5],
  [{minLength: 1}, "😀", ""], [{maxLength: 1}, "😀", "😀a"],
  [{enum: [false]}, false, true], [{enum: [0]}, 0, 1], [{enum: [""]}, "", "x"],
  [{const: 0}, 0, false], [{minItems: 1}, [1], []], [{maxItems: 1}, [1], [1, 2]],
  [{uniqueItems: true}, [1, 2], [1, 1]],
  [{minProperties: 1}, {a: 1}, {}], [{maxProperties: 1}, {a: 1}, {a: 1, b: 2}]
];

test.each(rules)("writes and stored-JD loads enforce %j", (constraint, valid, invalid) => {
  const {doc, target} = setup(constraint);
  const item = doc.runeSet.getField(4);
  expect(item.validator.isValue(valid)).toBe(true);
  expect(item.validator.isValue(invalid)).toBe(false);
  // Item rules do not alter the built-in validator.
  expect(target.setKey("checked", valid).ok).toBe(true);
  const before = doc[STORAGE_SNAPSHOT]();
  vi.advanceTimersByTime(1000);
  expect(target.setKey("checked", invalid).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  const bad = structuredClone(before);
  bad.data[0].branches[0].checked = invalid;
  expect(() => new RuneTree(bad)).toThrow(RuneTreeError);
  expect(new RuneTree(before)[STORAGE_SNAPSHOT]()).toEqual(before);
});

const edits = [
  ["setKey", (doc, target) => target.setKey("checked", "bad")],
  ["merge", (doc, target) => target.updateKeys({title: "Changed", checked: "bad"})],
  ["overwrite", (doc, target) => target.updateKeys({title: "Changed", checked: "bad"}, true)],
  ["node updateBranch", (doc, target) => doc.data[0].updateBranch(target.stave, {rune: 2, stave: target.stave, checked: "bad"})],
  ["document updateBranch", (doc, target) => doc.updateBranch("/home", {rune: 2, stave: target.stave, checked: "bad"})],
  ["addChild", (doc, target) => target.addBranch({rune: 3, stave: "new_article", title: "New", checked: "bad"})],
  ["add nested subtree", doc => doc.addBranch("/home", {rune: 2, stave: "new_page", title: "New",
    branches: [{rune: 3, stave: "new_article", title: "New", checked: "bad"}]})],
  ["add root", doc => doc.addBranch("/", {rune: 1, stave: "new_folder", title: "New", checked: "bad"})]
];
test.each(edits)("%s constraint failure preserves data, timestamps, and prepared plans", (_name, edit) => {
  const {doc, target} = setup({const: "ok"});
  unwrap(target.setKey("checked", "ok"));
  unwrap(target.setKey("htmlText", "Preserve optional content"));
  const before = doc[STORAGE_SNAPSHOT](), plan = unwrap(target.prepareValue("ok"));
  vi.advanceTimersByTime(1000);
  const result = edit(doc, target);
  expect(result.ok).toBe(false);
  expect(result.error).toBeInstanceOf(RuneTreeError);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(target.commit(plan).ok).toBe(true);
});

test("type validation and constraints both apply", () => {
  const {target, doc} = setup({minimum: 1}, {type: "numb"});
  expect(target.setKey("checked", 2).ok).toBe(true);
  const before = doc[STORAGE_SNAPSHOT]();
  expect(target.setKey("checked", "2").ok).toBe(false);
  expect(target.setKey("checked", 0).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test.each(["delete", "undefined", "overwrite"])("optional const does not require presence: %s", operation => {
  const {doc, target} = setup({const: "ok"});
  unwrap(target.setKey("checked", "ok"));
  const result = operation === "delete" ? target.deleteKey("checked")
    : operation === "undefined" ? target.setKey("checked", undefined) : target.updateKeys({title: "Changed"}, true);
  expect(result.ok).toBe(true);
  expect(target.data).not.toHaveProperty("checked");
  expect(new RuneTree(doc[STORAGE_SNAPSHOT]())[STORAGE_SNAPSHOT]()).toEqual(doc[STORAGE_SNAPSHOT]());
});

test.each(["delete", "undefined", "overwrite"])("required const still prevents deletion: %s", operation => {
  const {doc, target} = setup({const: "ok"}, {required: true}), before = doc[STORAGE_SNAPSHOT]();
  const result = operation === "delete" ? target.deleteKey("checked")
    : operation === "undefined" ? target.setKey("checked", undefined) : target.updateKeys({title: "Changed"}, true);
  expect(result.ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test("invalid restoration is atomic and leaves a prior valid restoration usable", () => {
  const {doc, target, conversions} = setup({const: "ok"});
  unwrap(target.setKey("checked", "ok"));
  const before = doc[STORAGE_SNAPSHOT](), count = conversions(), bindings = doc.bindings(),
    plan = unwrap(doc.prepareState(before, bindings)), invalid = structuredClone(before);
  invalid.data[0].branches[0].checked = "bad";
  const result = doc.prepareState(invalid, bindings);
  expect(result.ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(conversions()).toBe(count);
  expect(doc.commitState(plan).ok).toBe(true);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(doc.data[0][INTERNAL_CHILDREN][0]).toBe(target);
});

test.each([false, 0, ""])("const preserves falsy stored choice %j across writes and reload", value => {
  const {doc, target} = setup({const: value});
  expect(target.setKey("checked", value).ok).toBe(true);
  const saved = doc[STORAGE_SNAPSHOT]();
  expect(new RuneTree(saved).getBranch("/home/home_page1").value.data.checked).toBe(value);
});

test("declared constraints survive export/reload and enforce inherited Items", () => {
  const constraint = {enum: ["ok", ""]};
  const input = structuredClone(fixture);
  input.runeSet.fields.push({id:4,key:"checked",type:"str",constraint});
  input.runeSet.runes[0].fields.push(4);
  input.runeSet.runes[1].extendIds = [1];
  const doc = new RuneTree(input), target = unwrap(doc.getBranch("/home/home_page1"));
  expect(target.setKey("checked", "ok").ok).toBe(true);
  const before = doc[STORAGE_SNAPSHOT]();
  expect(target.setKey("checked", "bad").ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(doc.runeSet.getField(4).constraint).toEqual(constraint);
  expect(new RuneTree(before)[STORAGE_SNAPSHOT]()).toEqual(before);
});
