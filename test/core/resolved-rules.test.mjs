import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {createInfoJD, resolveRuneSetRules, RuneSet, RuneTree, RuneFieldType, RuneTreeErrorCode,
  RUNETREE_SCHEMA, VERSION} from "../../src/internal.ts";
import {resolveRuneSetRules as resolvePublicRuneSetRules} from "../../src/extend.ts";


const description = () => ({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
  rtInfo: createInfoJD("rules_description"),
  fields: [
    {id: 2, key: "xpos", type: RuneFieldType.NUMBER, required: true, constraint: {minimum: 0, maximum: 10}},
    {id: 3, key: "label", type: RuneFieldType.STRING, constraint: {maxLength: 4}},
    {id: 4, key: "extra", type: RuneFieldType.NUMBER}
  ],
  runes: [
    {id: 1, name: "base", fields: [2], parentIds: [0], childIds: [2]},
    {id: 2, name: "child", fields: [3], extendIds: [1], parentIds: [1], dataInfo: true, props: {role: "leaf"}}
  ]
});

test("resolves items and inherited entity rules as frozen plain data", () => {
  const rules = resolveRuneSetRules(description());
  expect(rules.libraryVersion).toBe(VERSION);
  expect(rules.items.map(item => [item.id, item.key, item.type, item.required])).toEqual(
    [[2, "xpos", "numb", true], [3, "label", "str", false], [4, "extra", "numb", false]]);
  expect(rules.items[0].constraint).toEqual({minimum: 0, maximum: 10});
  const child = rules.runes.find(entity => entity.name === "child");
  expect(child).toMatchObject({id: 2, dataInfo: true, props: {role: "leaf"}, parentIds: [1], extendIds: [1]});
  expect(child.itemIds).toEqual([2, 3]);
  expect([...child.fieldIds].sort((a, b) => a - b)).toEqual(child.itemIds);
  expect(rules.runes.find(entity => entity.name === "base").dataInfo).toBe(false);
  expect(Object.isFrozen(rules.items[0])).toBe(true);
  expect(Object.isFrozen(child.fieldIds)).toBe(true);
});

test("fieldIds keep each Entity's record field order", () => {
  const input = description();
  input.runes[0].fields = [4, 2];
  const live = new RuneSet(structuredClone(input)), rules = resolveRuneSetRules(input);
  for (const entity of rules.runes) {
    expect(entity.fieldIds).toEqual(Object.values(live.getRune(entity.id).fieldRefs).map(item => item.id)
      .filter(id => id > 1));
    expect(Object.isFrozen(entity.fieldIds)).toBe(true);
  }
  expect(rules.runes[0].itemIds).toEqual([2, 4]);
});

test("validators apply type and constraint checks", () => {
  const rules = resolveRuneSetRules(description());
  expect(rules.validator(2).isValue(5)).toBe(true);
  expect(rules.validator(2).isValue(11)).toBe(false);
  expect(rules.validator(2).isValue("5")).toBe(false);
  expect(rules.validator(3).isValue("abcd")).toBe(true);
  expect(rules.validator(3).isValue("abcde")).toBe(false);
  expect(rules.validator(99)).toBeUndefined();
  expect(rules.validator(0)).toBeUndefined();
});

test("snapshot is detached and the input is not modified", () => {
  const input = description(), before = structuredClone(input), rules = resolveRuneSetRules(input);
  expect(input).toEqual(before);
  const a = rules.snapshot(), b = rules.snapshot();
  expect(a).toEqual(b);
  expect(a).not.toBe(b);
  a.fields.length = 0;
  expect(rules.snapshot().fields.length).toBe(b.fields.length);
});

test("accepts an existing runtime description", () => {
  const doc = new RuneTree({ $id: RUNETREE_SCHEMA, rtInfo: createInfoJD("rules.json"), runeSet: description(), data: []});
  const rules = resolveRuneSetRules(doc.runeSet);
  expect(rules.items).toEqual(resolveRuneSetRules(description()).items);
});

test.each([undefined, {}, {freezeViews: true}, {freezeViews: undefined}])("freezes all view data by default: %j", options => {
  const rules = resolveRuneSetRules(description(), options);
  for (const value of [rules, rules.items, rules.items[0], rules.items[0].constraint,
    rules.runes, rules.runes[0], rules.runes[0].parentIds, rules.runes[0].props]) {
    expect(Object.isFrozen(value)).toBe(true);
  }
  expect(() => { rules.items[0].constraint.minimum = 9; }).toThrow(TypeError);
});

test.each(["jd", "runtime"])("mutable views are independently owned without altering authoritative state: %s", kind => {
  const jd = description(); jd.fields[0].constraint.enum = [0, 5, 10];
  const source = kind === "jd" ? jd : new RuneTree({ $id: RUNETREE_SCHEMA,
    rtInfo: createInfoJD("mutable-views.json"), runeSet: jd, data: []}).runeSet;
  const before = kind === "jd" ? structuredClone(source) : source[STORAGE_SNAPSHOT]();
  const rules = resolveRuneSetRules(source, {freezeViews: false}), snapshot = rules.snapshot();
  const second = resolveRuneSetRules(source, {freezeViews: false});
  expect(Object.isFrozen(rules)).toBe(true);
  for (const value of [rules.items, rules.items[0], rules.items[0].constraint, rules.items[0].constraint.enum,
    rules.runes, rules.runes[0], rules.runes[0].parentIds, rules.runes[0].props]) {
    expect(Object.isFrozen(value)).toBe(false);
  }
  rules.items[0].type = "str"; rules.items[0].constraint.minimum = 100;
  rules.items[0].constraint.enum.push(100); rules.items.splice(1, 1);
  rules.runes[0].itemIds.push(999); rules.runes[0].parentIds.length = 0;
  rules.runes[0].props.owner = "application";
  expect(kind === "jd" ? source : source[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(second.items[0].type).toBe("numb");
  expect(second.items[0].constraint).toEqual({minimum: 0, maximum: 10, enum: [0, 5, 10]});
  expect(second.runes[0].parentIds).toEqual([0]);
  expect(second.runes[0].itemIds).not.toContain(999);
  expect(rules.snapshot()).toEqual(snapshot);
  expect(rules.validator(2).isValue(5)).toBe(true);
  expect(rules.validator(2).isValue(100)).toBe(false);
  expect(rules.validator(2).isValue("5")).toBe(false);
  expect(rules.validator(3)).toBeDefined();
  expect(() => { rules.validator = () => undefined; }).toThrow(TypeError);
  const frozen = resolveRuneSetRules(source);
  expect(Object.isFrozen(frozen.items[0])).toBe(true);
  expect(frozen.items[0].type).toBe("numb");
  if (kind === "runtime") {
    expect(Object.isFrozen(source)).toBe(true);
    expect(Object.isFrozen(source.getRune(1))).toBe(true);
    expect(Object.isFrozen(source.getField(2))).toBe(true);
  }
});

test.each([null, false, [], Object.create(null), {freezeViews: null}, {freezeViews: 0},
  {freezeViews: "false"}, {unknown: true}, {[Symbol("freezeViews")]: false}])("rejects malformed options: %j", options => {
  expect(() => resolveRuneSetRules(description(), options)).toThrow();
});

test("rejects option getters without invoking them and never retains the options object", () => {
  let calls = 0;
  expect(() => resolveRuneSetRules(description(), {get freezeViews() { calls++; return false; }})).toThrow();
  expect(calls).toBe(0);
  const options = {freezeViews: false}, rules = resolveRuneSetRules(description(), options);
  options.freezeViews = true;
  expect(Object.isFrozen(rules.items)).toBe(false);
  expect(Object.isFrozen(resolveRuneSetRules(description()).fields)).toBe(true);
});

test("resolved field rules emit canonical exported constraints matching snapshot()", () => {
  const input = {
    $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
    rtInfo: createInfoJD("canonical_constraints"),
    fields: [
      {id: 2, key: "title", type: RuneFieldType.STRING, constraint: {minLength: 0}},
      {id: 3, key: "tags", type: RuneFieldType.STRING_ARRAY, constraint: {minItems: 0, uniqueItems: false, enum: ["a", "a", "b"]}},
      {id: 4, key: "meta", type: RuneFieldType.STRING_RECORD, constraint: {minProperties: 0}}
    ],
    runes: [{id: 1, name: "entry", fields: [2, 3, 4]}]
  };
  const publicRules = resolvePublicRuneSetRules(input);
  const publicSnapshot = publicRules.snapshot();
  expect(publicRules.fields[0]).not.toHaveProperty("constraint");
  expect(publicRules.fields[1].constraint).toEqual({enum: ["a", "b"]});
  expect(publicRules.fields[2]).not.toHaveProperty("constraint");
  expect(publicRules.fields.map(f => f.constraint)).toEqual(publicSnapshot.fields.map(f => f.constraint));
  expect(publicRules.validator(3).isValue(["a", "b"])).toBe(true);
  expect(publicRules.validator(3).isValue(["c"])).toBe(false);

  const storedRules = resolveRuneSetRules(input);
  expect(storedRules.items[0]).not.toHaveProperty("constraint");
  expect(storedRules.items[1].constraint).toEqual({enum: ["a", "b"]});
  expect(storedRules.items[2]).not.toHaveProperty("constraint");
});
