// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, expect, test} from "vitest";
import {RuneTree} from "../../src/internal.ts";
import {RuneDefaultTypes} from "../../src/core/field-types.ts";
import {AllowedFieldConstraints} from "../../src/core/constraints.ts";
import {compileConstraints} from "../../src/core/constraints.ts";
import fixture from "../json/rtj/test-file-a.json";

/** Run `action`, expecting a throw; return every message in the error's cause chain. */
function thrownMessages(action) {
  try {
    action();
  } catch (error) {
    const messages = [];
    for (let cause = error; cause instanceof Error; cause = cause.cause) messages.push(cause.message);
    return messages.join(" <- ");
  }
  throw new Error("Expected the action to throw.");
}


// Independent contract fixtures: do not infer applicability from the evaluator's dispatch.
const types = [
  ["uuid-v7","019535d9-3df7-79fb-b466-fa907fa17f9e","string"],
  ["date","2024-02-29","string"], ["uuid","00000000-0000-0000-0000-000000000000","string"],
  ["base64url","Zm9v","string"], ["hex","0011","string"], ["vec2",[-2,-2],"array"],
  ["timestamp-ms",2,"number"], ["int32",2,"number"], ["ary-safe-int",[-2,-2],"array"], ["obj-safe-int",{first:-2,second:-2},"object"],
  ["stave", "root", "string"], ["rune", 2, "number"], ["numb", 2, "number"],
  ["bool", true, "boolean"], ["str", "root", "string"],
  ["ary-bool", [true, true], "array"], ["ary-num", [-2, -2], "array"],
  ["vec3", [-2, -2, 1], "array"], ["vec4", [-2, -2, 1, 0], "array"],
  ["uint32", 2, "number"], ["safe-int", 2, "number"], ["enum-int", 2, "number"],
  ["ary-str", ["root", "root"], "array"],
  ["obj-str", {first: "root", second: "root"}, "object"],
  ["obj-bool", {first: true, second: true}, "object"],
  ["obj-num", {first: -2, second: -2}, "object"]
];
// Each applicable rule rejects its fixture; incompatible keywords and plain contradictions reject the definition.
const rules = [
  ["minimum", 10, "number"], ["maximum", -10, "number"],
  ["exclusiveMinimum", 2, "number"], ["exclusiveMaximum", 2, "number"],
  ["multipleOf", 3, "number"],
  ["minLength", 5, "string"], ["maxLength", 3, "string"],
  ["minItems", 5, "array"], ["maxItems", 1, "array"], ["uniqueItems", true, "array"],
  ["minProperties", 3, "object"], ["maxProperties", 1, "object"],
  ["enum", ["never"], "all"], ["const", "never", "all"]
];

function setup(type, constraint, options = {}) {

  const input = structuredClone(fixture);
  input.runeSet.fields.push({id: 4, key: "checked", type,
    // Every enum-int alternative must satisfy the other declared rules.
    ...(type === "enum-int" ? {constraint: {
      enum: constraint?.const !== undefined ? [constraint.const]
        : [2, 12, -12].filter(value => compileConstraints(constraint)(value) === undefined), ...constraint}}
      : constraint === undefined ? {} : {constraint}),
    ...(options.required ? {required: true} : {})});
  input.runeSet.runes[0].fields.push(4);
  if (Object.hasOwn(options, "initial")) input.data[0].checked = structuredClone(options.initial);
  const doc = new RuneTree(input);
  return {doc, item: doc.runeSet.getField(4), target: doc.data[0]};
}

test("matrix fixtures enumerate every default type and supported constraint keyword", () => {
  expect(types.map(([type]) => type).sort()).toEqual(RuneDefaultTypes.map(type => type.item).sort());
  expect(rules.map(([keyword]) => keyword).sort()).toEqual([...AllowedFieldConstraints].sort());
});

// A valid value of each scalar type that differs from its fixture, so const/enum rules stay satisfiable.
const otherValues = {"uuid-v7": "019535d9-3df7-79fb-b466-fa907fa17f9f", date: "2024-03-01",
  uuid: "123e4567-e89b-42d3-a456-426614174000", base64url: "YmFy", hex: "aabb", "timestamp-ms": 3, int32: 3,
  stave: "other", rune: 3, numb: 3, bool: false, str: "never", uint32: 3, "safe-int": 3, "enum-int": -12};
// Applicable rules that no value of the type could satisfy are tier 1 contradictions.
const contradictions = new Set(["date/minLength", "date/maxLength", "uuid/minLength", "uuid/maxLength",
  "uuid-v7/minLength", "uuid-v7/maxLength", "uint32/maximum"]);
const ruleFor = (type, keyword, rule) => {
  if (keyword === "enum" && ["ary-num", "ary-safe-int", "obj-num", "obj-safe-int"].includes(type)) return [-1];
  if (type === "enum-int" && keyword === "enum") return [-1];
  if (keyword === "minLength" && ["date", "uuid", "uuid-v7"].includes(type)) return 40;
  if (Object.hasOwn(otherValues, type) && keyword === "const") return otherValues[type];
  if (Object.hasOwn(otherValues, type) && keyword === "enum") return [otherValues[type]];
  return rule;
};
const cells = types.flatMap(([type, value, kind]) => rules.map(([keyword, rule, appliesTo]) =>
  [type, keyword, value, ruleFor(type, keyword, rule),
    // Vectors and the system types rune/stave accept no constraint keywords.
    ["vec2", "vec3", "vec4", "rune", "stave"].includes(type) ? false
      : keyword === "const" ? !["array", "object"].includes(kind)
      : keyword === "enum" ? !["ary-bool", "obj-bool", "vec2", "vec3", "vec4"].includes(type)
        : kind === appliesTo]));

test.each(cells)("%s / %s follows the documented applicability", (type, keyword, value, rule, applies) => {
  if (!applies || contradictions.has(`${type}/${keyword}`)) {
    expect(() => setup(type, {[keyword]: rule})).toThrow();
    return;
  }
  const {doc, item, target} = setup(type, {[keyword]: rule});
  const before = doc[STORAGE_SNAPSHOT]();
  expect(item.validator.isValue(value)).toBe(false);
  expect(target.setKey("checked", value).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  const candidate = structuredClone(before);
  candidate.data[0].checked = value;
  expect(() => new RuneTree(candidate)).toThrow();
});

test.each(types.filter(([type, , kind]) => kind !== "array" && kind !== "object" && !["rune", "stave"].includes(type)))(
  "%s enum/const accept a matching primitive without weakening the type", (type, value) => {
    for (const constraint of [{enum: [value]}, {const: value}]) {
      const {item, target} = setup(type, constraint);
      expect(item.validator.isValue(value)).toBe(true);
      expect(target.setKey("checked", value).ok).toBe(true);
      expect(item.validator.isValue(type === "bool" ? 1 : false)).toBe(false);
    }
  }
);

const collections = types.filter(([, , kind]) => kind === "array" || kind === "object");

test.each([["vec2", 2], ["vec3", 3], ["vec4", 4]])(
  "%s permits repeated components without constraints and preserves width/requiredness", (type, width) => {
    expect(() => setup(type, {})).toThrow();
    const value = Array(width).fill(0);
    const {doc, target} = setup(type, undefined, {required: true, initial: value});
    expect(target.setKey("checked", Array(width).fill(1)).ok).toBe(true);
    expect(target.setKey("checked", Array(width - 1).fill(1)).ok).toBe(false);
    expect(target.setKey("checked", Array(width + 1).fill(1)).ok).toBe(false);
    expect(target.deleteKey("checked").ok).toBe(false);
    const snapshot = doc[STORAGE_SNAPSHOT]();
    expect(new RuneTree(snapshot)[STORAGE_SNAPSHOT]()).toEqual(snapshot);
  }
);
const enumCollections = collections.filter(([type]) => !["ary-bool", "obj-bool", "vec2", "vec3", "vec4"].includes(type));

test.each(collections)("%s rejects const at definition time", (type, value) => {
  expect(() => setup(type, {const: Array.isArray(value) ? value[0] : value.first})).toThrow();
});

test.each(collections.filter(([type]) => !enumCollections.some(([allowed]) => allowed === type)))(
  "%s rejects enum at definition time even when absent", (type, value) => {
    expect(() => setup(type, {enum: [Array.isArray(value) ? value[0] : value.first]})).toThrow();
  }
);

test.each(enumCollections)("%s enum checks every member on load and atomic edits", (type, value) => {
  const array = Array.isArray(value), member = array ? value[0] : value.first;
  // Exercise both linear and Set lookup paths.
  for (const choices of [[member], Array(8).fill(member)]) {
    const {doc, item, target} = setup(type, {enum: choices}, {required: true, initial: value});
    expect(item.validator.isValue(value)).toBe(true);
    expect(target.setKey("checked", value).ok).toBe(true);
    const badMember = typeof member === "string" ? "not-a-choice" : 123;
    const bad = array ? [member, badMember] : {first: member, second: badMember};
    const before = doc[STORAGE_SNAPSHOT]();
    expect(item.validator.isValue(bad)).toBe(false);
    expect(target.updateKeys({title: "Must not commit", checked: bad}).ok).toBe(false);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
    const candidate = structuredClone(before);
    candidate.data[0].checked = bad;
    expect(() => new RuneTree(candidate)).toThrow();
    expect(new RuneTree(before)[STORAGE_SNAPSHOT]()).toEqual(before);
    // Membership is not requiredness: empty collections pass unless a minimum is set.
    expect(target.setKey("checked", array ? [] : {}).ok).toBe(true);
    expect(target.deleteKey("checked").ok).toBe(false);
    const minimum = array ? {minItems: 1} : {minProperties: 1};
    expect(setup(type, {enum: choices, ...minimum}).item.validator.isValue(array ? [] : {})).toBe(false);
    expect(() => setup(type, {enum: [value]})).toThrow();
  }
});

test("record enum checks values rather than keys; scalar types remain distinct", () => {
  const {target} = setup("obj-str", {enum: ["red", "blue"]});
  expect(target.setKey("checked", {anything: "red", other: "blue"}).ok).toBe(true);
  expect(target.setKey("checked", {red: "green"}).ok).toBe(false);
  const numbers = setup("ary-num", {enum: [1, 2]}).target;
  expect(numbers.setKey("checked", [1, 2]).ok).toBe(true);
  expect(numbers.setKey("checked", ["1"]).ok).toBe(false);
});

test.each(types)("%s rejects malformed definitions even for ignored keywords", (type) => {
  expect(() => setup(type, {minimum: "10"})).toThrow();
  expect(() => setup(type, {uniqueItems: 1})).toThrow();
});

test.each(types.filter(([type]) => !["vec2", "vec3", "vec4", "rune", "stave"].includes(type)))("%s contradictory constraints are rejected at definition time", (type, value, kind) => {
  const constraint = kind === "number" ? {minimum: 3, maximum: 1}
    : kind === "string" ? {minLength: 5, maxLength: 3}
      : kind === "array" ? {minItems: 3, maxItems: 1}
        : kind === "object" ? {minProperties: 3, maxProperties: 1}
          : {enum: [true], const: false};
  // Optional and unused fields are not exempt.
  for (const options of [{}, {initial: value}, {required: true}, {required: true, initial: value}]) {
    expect(thrownMessages(() => setup(type, constraint, options))).toMatch(/key=checked\b/);
  }
});

test.each(types.filter(([type, , kind]) => kind !== "array" && kind !== "object" && !["rune", "stave"].includes(type)))(
  "%s matching choices do not override optional/required presence", (type, value) => {
    for (const constraint of [{const: value}, {enum: [value]}]) {
      expect(() => setup(type, constraint, {required: true})).toThrow();
      for (const required of [false, true]) {
        const {doc, target} = setup(type, constraint, {required, initial: value});
        for (const remove of [() => target.deleteKey("checked"),
          () => target.setKey("checked", undefined),
          () => target.updateKeys({title: "Edited"}, true)]) {
          const before = doc[STORAGE_SNAPSHOT]();
          expect(remove().ok).toBe(!required);
          if (required) expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
          else {
            expect(target[STORAGE_SNAPSHOT]()).not.toHaveProperty("checked");
            expect(new RuneTree(doc[STORAGE_SNAPSHOT]())[STORAGE_SNAPSHOT]()).toEqual(doc[STORAGE_SNAPSHOT]());
            expect(target.setKey("checked", value).ok).toBe(true);
          }
        }
      }
    }
  }
);
