import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {assertJD} from "../../src/core/class-checks.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import Ajv from "ajv";
import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {RuneTree, RuneSet, Rune, RuneField, RuneData, RUNETREE_SCHEMA,
  resolveRuneSetRules, createInfoJD, isConstraintObj} from "../../src/internal.ts";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import documentSchema from "../../src/schema/runetree-schema.json";

const ajv = new Ajv({logger: false, coerceTypes: false, useDefaults: false, removeAdditional: false});
const descValid = ajv.compile(descriptionSchema), docValid = ajv.compile(documentSchema);
const items = count => Array.from({length: count}, (_, i) => ({id: i + 2, key: `field_${i}`, type: "str"}));
const graph = count => Array.from({length: count}, (_, i) => ({id: i + 1, name: `entity_${i}`}));
const props = (count, prefix = "prop") => Object.fromEntries(Array.from({length: count}, (_, i) => [`${prefix}_${i}`, "value"]));
const fresh = () => ({ $id: RUNETREE_SCHEMA, rtInfo: createInfoJD("limits.rtj"),
  runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", rtInfo: createInfoJD("limits_description"), fields: items(1), runes: graph(1)}, data: []});
const rejected = (value, schema = true) => {
  const before = structuredClone(value);
  if (schema) { expect(descValid(value.runeSet)).toBe(false); expect(docValid(value)).toBe(false); }
  expect(() => new RuneTree(value)).toThrow();
  expect(value).toEqual(before);
};
const stable = value => {
  expect(descValid(value.runeSet)).toBe(true); expect(docValid(value)).toBe(true);
  const before = structuredClone(value), out = new RuneTree(value)[STORAGE_SNAPSHOT]();
  expect(value).toEqual(before); expect(docValid(out)).toBe(true);
  expect(new RuneTree(JSON.parse(JSON.stringify(out)))[STORAGE_SNAPSHOT]()).toEqual(out);
  return out;
};

test("126 user Items and 63 user Entities fill the namespaces while system slots remain valid", () => {
  const value = fresh(); value.runeSet.fields = items(126); value.runeSet.runes = graph(63);
  value.runeSet.runes[0].fields = [0, 1, ...value.runeSet.fields.map(item => item.id)];
  const record = {rune: 1, stave: "full_record", ...Object.fromEntries(
    value.runeSet.fields.map(item => [item.key, "value"]))};
  value.data = [record];
  const out = stable(value), doc = new RuneTree(out);
  expect(out.runeSet.fields).toHaveLength(126); expect(out.runeSet.runes).toHaveLength(63);
  expect(doc.runeSet.fields).toHaveLength(128); expect(doc.runeSet.runes).toHaveLength(64);
  expect(doc.runeSet.runes[0].parentIds).toEqual([-1]);
  expect(doc.runeSet.fields.slice(0, 2).map(item => item.key)).toEqual(["rune", "stave"]);
  expect(out.data).toEqual([record]);
  const rules = resolveRuneSetRules(doc.runeSet);
  expect(rules.items).toHaveLength(126); expect(rules.runes).toHaveLength(63);
  for (const item of rules.items) {
    expect(rules.validator(item.id).isValue(record[item.key])).toBe(true);
  }
});
test.each([0, 1, 128])("user Item ID %s is rejected by runtime and schemas", sdId => {
  const value = fresh(); value.runeSet.fields[0].id = sdId; rejected(value);
});
test.each(["fields", "runes"])("one too many %s rejects without normalization", key => {
  const value = fresh(); value.runeSet[key] = key === "fields" ? items(127) : graph(64); rejected(value);
});
test.each([["Item", 127], ["Entity", 63], ["record", 63]])("%s structural ID max is %s", (kind, max) => {
  const check = sdId => kind === "Item" ? new RuneField({id: sdId, key: "field", type: "str"})
    : kind === "Entity" ? new Rune({id: sdId, name: "entity"}) : RuneData.assertJD({rune: sdId, stave: "record"});
  expect(() => check(max)).not.toThrow(); expect(() => check(max + 1)).toThrow();
});
test.each([["fields", 128], ["parentIds", 64], ["childIds", 64], ["extendIds", 64]])(
  "%s cannot reference ID %s or a negative ID", (key, invalidId) => {
  for (const id of [invalidId, -1]) {
    const value = fresh(); value.runeSet.runes[0][key] = [id]; rejected(value);
    expect(() => new Rune(value.runeSet.runes[0])).toThrow();
  }
});
test.each([["fields", 128], ["parentIds", 64], ["childIds", 63], ["extendIds", 8]])(
  "%s raw list longer than %s rejects even when deduplication could shrink it", (key, max) => {
    const value = fresh(); value.runeSet.runes[0][key] = Array(max + 1).fill(key === "fields" ? 2 : 1);
    rejected(value);
  });
test("eight direct disjoint bases load, nine reject", () => {
  const value = fresh(); value.runeSet.runes = graph(10);
  value.runeSet.runes[9].extendIds = Array.from({length: 8}, (_, i) => i + 1); stable(value);
  value.runeSet.runes[9].extendIds.push(9); rejected(value);
});
test.each([false, true])("eight extension edges load, nine reject regardless of input order (reverse=%s)", reverse => {
  const chain = count => graph(count).map((entity, i) => ({...entity, ...(i ? {extendIds: [i]} : {})}));
  const value = fresh(); value.runeSet.runes = chain(9); if (reverse) value.runeSet.runes.reverse(); stable(value);
  value.runeSet.runes = chain(10); if (reverse) value.runeSet.runes.reverse();
  // A cross-definition depth rule cannot be expressed by the local representation schema.
  expect(descValid(value.runeSet)).toBe(true); rejected(value, false);
});
test("32 local properties load, 33 reject", () => {
  const value = fresh(); value.runeSet.runes[0].props = props(32); stable(value);
  value.runeSet.runes[0].props = props(33); rejected(value);
  expect(() => new Rune(value.runeSet.runes[0])).toThrow();
});
test("effective inherited properties are capped even when each raw definition fits", () => {
  const value = fresh(); value.runeSet.runes = graph(3);
  value.runeSet.runes[0].props = props(16, "left"); value.runeSet.runes[1].props = props(16, "right");
  Object.assign(value.runeSet.runes[2], {extendIds: [1, 2], props: {left_0: false}}); stable(value);
  value.runeSet.runes[2].props.extra = 0;
  expect(descValid(value.runeSet)).toBe(true); rejected(value, false);
});
test.each(["a", "😀"])("sdProps string length counts code points (%s)", character => {
  const value = fresh(); value.runeSet.runes[0].props = {label: character.repeat(256)}; stable(value);
  value.runeSet.runes[0].props.label += character; rejected(value);
});
test.each(["enum", "const"])("%s strings enforce their own decoded limit", key => {
  const max = key === "enum" ? 64 : 256;
  for (const character of ["a", "😀"]) {
    const value = fresh(), text = character.repeat(max);
    value.runeSet.fields[0].constraint = {[key]: key === "enum" ? [text] : text}; stable(value);
    value.runeSet.fields[0].constraint = {[key]: key === "enum" ? [text + character] : text + character};
    expect(isConstraintObj(value.runeSet.fields[0].constraint)).toBe(false); rejected(value);
    expect(() => new RuneField(value.runeSet.fields[0])).toThrow();
  }
});
test("enums accept 64 primitives including duplicates but reject 65", () => {
  // Choices are valid strings for the str field, so only the count limit is under test.
  const value = fresh(); value.runeSet.fields[0].constraint = {enum: Array(64).fill("")}; stable(value);
  value.runeSet.fields[0].constraint.enum.push(""); rejected(value);
});
test("empty string/false/zero and finite numeric magnitudes remain valid declaration values", () => {
  const value = fresh(); value.runeSet.runes[0].props = {label: "", flag: false, count: 0};
  for (const choice of ["", false, 0, Number.MAX_VALUE]) {
    value.runeSet.fields[0].type = ({string: 'str', boolean: 'bool', number: 'numb'})[typeof choice];
    value.runeSet.fields[0].constraint = {enum: [choice], const: choice}; stable(value);
  }
});
test("standalone Description accepts the const string boundary and rejects boundary plus one", () => {
  const value = fresh(); value.runeSet.fields[0].constraint = {const: "a".repeat(256)};
  expect(() => new RuneSet(value.runeSet)).not.toThrow();
  value.runeSet.fields[0].constraint.const += "a";
  expect(() => new RuneSet(value.runeSet)).toThrow(expect.objectContaining({name: "RuneTreeError"}));
});
test("ordinary numeric fields, scalar strings, and data-tree size are not Description ID limits", () => {
  const value = fresh();
  value.runeSet.fields = [{id: 2, key: "amount", type: "numb"},
    {id: 3, key: "other_id", type: "rune"}, {id: 4, key: "text", type: "str"}];
  value.runeSet.runes[0].fields = [2, 3, 4];
  value.data = Array.from({length: 65}, (_, i) => ({rune: 1, stave: `record_${i}`,
    amount: Number.MAX_VALUE, other_id: 10000, text: "a".repeat(1000)}));
  expect(stable(value).data).toEqual(value.data);
});
