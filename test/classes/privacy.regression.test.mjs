import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, expect, test} from "vitest";
import {RuneSet, RuneTree, Rune, RuneField} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";


test("legacy field names cannot replace a node's stored record or parent", () => {
  const doc = new RuneTree(structuredClone(fixture)), root = doc.getBranch("/home").value;
  const before = root[STORAGE_SNAPSHOT](true);
  expect(Object.getOwnPropertyNames(root)).not.toContain("_data");
  Object.assign(root, {_data: {rune: 999, stave: "invalid"}, _parentRef: root});
  expect(root[STORAGE_SNAPSHOT](true)).toEqual(before);
  expect(root.parent).toBeNull();
  expect(root.path).toBe("home");
  expect(root.isValid()).toBe(true);
});

test("internal timestamp and validation methods are unavailable by public property lookup", () => {
  const doc = new RuneTree(structuredClone(fixture)), root = doc.getBranch("/home").value;
  expect(doc.updateModified).toBeUndefined();
  expect(doc["#updateModified"]).toBeUndefined();
  expect(root.validateStructure).toBeUndefined();
  expect(root["#validateStructure"]).toBeUndefined();
  expect(Rune.assertArrays).toBeUndefined();
});

test("frozen descriptions remain readable and reject every setter", () => {
  const description = new RuneTree(structuredClone(fixture)).runeSet;
  const before = description[STORAGE_SNAPSHOT]();
  expect(description.rtInfo.name).toBe(before.rtInfo.name);
  for (const change of [
    () => { description.lang = "fr"; },
    () => { description.name = "changed_name"; },
    () => { description.runes = []; },
    () => { description.fields = []; }
  ]) expect(change).toThrow(TypeError);
  expect(description[STORAGE_SNAPSHOT]()).toEqual(before);
});

test("When retrieving itemsRefs and branchRefs, receive clones and not the mutable values", () => {
  const description = new RuneTree(structuredClone(fixture)).runeSet;
  const entity = description.getRune(1), fieldRefs = entity.fieldRefs, branchRefs = entity.branchRefs;
  expect(() => entity.$refreshRefs()).toThrow(TypeError);
  expect(entity.fieldRefs).toEqual(fieldRefs);
  expect(entity.branchRefs).toEqual(branchRefs);
});

test("description, entity, and item accessors do not expose mutable definition state", () => {
  const input = structuredClone(fixture.runeSet);
  input.runes.find(entity => entity.id === 1).props = {color: "blue"};
  const description = new RuneSet(input),
    before = description[STORAGE_SNAPSHOT](),
    entity = description.getRune(1),
    item = description.getField(2),
    graphView = description.runes,
    itemView = description.fields,
    infoView = description.rtInfo,
    propsView = entity.props,
    validatorView = item.validator;

  expect(graphView[1]).toBe(entity);
  expect(itemView.find(entry => entry.id === 2)).toBe(item);

  graphView.splice(0, graphView.length);
  itemView.splice(0, itemView.length);
  infoView.name = "changed_description";
  propsView.color = "red";
  entity.parentIds.push(999);
  entity.fieldRefs.title = undefined;
  validatorView.type = "changed_type";
  validatorView.isValue = () => true;
  validatorView.input = () => "changed_value";

  expect(entity.props).toEqual({color: "blue"});
  expect(entity.parentIds).not.toContain(999);
  expect(entity.fieldRefs.title).toBe(item);
  expect(item.validator.type).toBe("str");
  expect(item.validator.isValue(42)).toBe(false);
  expect(description[STORAGE_SNAPSHOT]()).toEqual(before);
});
