// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {INTERNAL_CHILDREN} from "../../src/core/internal.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, expect, test} from "vitest";
import {RuneTree, RuneTreeError} from "../../src/internal.ts";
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


const types = [
  ["ary-bool", true, false, "true"], ["ary-str", "a", "b", 1], ["ary-num", 1, 2, "1"],
  ["obj-bool", true, false, "true"], ["obj-str", "a", "b", 1], ["obj-num", 1, 2, "1"]
];
const container = (type, entries) => type.startsWith("ary") ? entries
  : Object.fromEntries(entries.map((value, index) => [`key${index}`, value]));

function setup(type, constraint, required = false, initial) {

  const input = structuredClone(fixture);
  input.runeSet.fields.push({id: 4, key: "checked", type,
    ...(constraint === undefined ? {} : {constraint}),
    ...(required ? {required: true} : {})});
  for (const entity of input.runeSet.runes) { entity.fields.push(4); entity.dataInfo = true; }
  if (initial !== undefined) {
    const walk = nodes => nodes.forEach(node => {
      node.checked = structuredClone(initial); walk(node.branches ?? []);
    });
    walk(input.data);
  }
  const doc = new RuneTree(input);
  return {doc, target: doc.data[0][INTERNAL_CHILDREN][0], item: doc.runeSet.getField(4)};
}

// Exercise the actual built-in Item validator, mutation paths, and stored-value loading.
function check(type, constraint, passing, failing) {
  const {doc, target, item} = setup(type, constraint);
  for (const value of passing) {
    expect(item.validator.isValue(value)).toBe(true);
    expect(target.setKey("checked", value).ok).toBe(true);
    expect(target.updateKeys({checked: value}).ok).toBe(true);
    expect(target.updateKeys({title: "Valid", checked: value}, true).ok).toBe(true);
    const saved = doc[STORAGE_SNAPSHOT]();
    expect(new RuneTree(JSON.parse(JSON.stringify(saved)))[STORAGE_SNAPSHOT]()).toEqual(saved);
  }
  const before = doc[STORAGE_SNAPSHOT]();
  for (const value of failing) {
    expect(item.validator.isValue(value)).toBe(false);
    for (const write of [() => target.setKey("checked", value),
      () => target.updateKeys({title: "Must not change", checked: value}),
      () => target.updateKeys({title: "Must not change", checked: value}, true),
      () => doc.updateBranch("/home", {rune: target.rune, stave: target.stave, checked: value})]) {
      expect(write().ok).toBe(false);
      expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
    }
    const bad = structuredClone(before);
    bad.data[0].branches[0].checked = value;
    expect(() => new RuneTree(bad)).toThrow(RuneTreeError);
  }
}

test.each(types)("%s cardinality boundaries and combined constraints", (type, first, second) => {
  const array = type.startsWith("ary"), min = array ? "minItems" : "minProperties",
    max = array ? "maxItems" : "maxProperties", make = entries => container(type, entries);
  check(type, {[min]: 2}, [make([first, second]), make([first, second, first])], [make([first])]);
  check(type, {[max]: 2}, [make([first]), make([first, second])], [make([first, second, first])]);
  check(type, {[min]: 2, [max]: 2}, [make([first, second])], [make([first]), make([first, second, first])]);
  check(type, {[min]: 0, [max]: 0}, [make([])], [make([first])]);
  // An inverted count pair is a contradiction: rejected when the RuneSet loads, not per value.
  expect(thrownMessages(() => setup(type, {[min]: 3, [max]: 2}))).toMatch(new RegExp(`constraint\\.count\\.order: key=\\w+ minKey=${min} min=3 maxKey=${max} max=2`));
});

test.each(types.slice(0, 3))("%s uniqueness and cardinality compose", (type, first, second) => {
  check(type, {uniqueItems: true}, [[first], [second], [first, second], [second, first]],
    [[first, first], [second, second], [first, second, first]]);
  check(type, {uniqueItems: false}, [[first, first], [first, second, first]], []);
  check(type, {minItems: 2, maxItems: 2, uniqueItems: true}, [[first, second], [second, first]],
    [[first], [first, first], [first, second, first]]);
});

test.each(types)("%s rejects cross-type constraint keywords at schema load", (type) => {
  const constraint = {minimum: 100, maximum: -100, exclusiveMinimum: 100, exclusiveMaximum: -100,
    multipleOf: 3, minLength: 100, maxLength: 0,
    ...(type.startsWith("ary") ? {minProperties: 100, maxProperties: 0}
      : {minItems: 100, maxItems: 0, uniqueItems: true})};
  expect(() => setup(type, constraint)).toThrow(RuneTreeError);
});

test.each(types)("%s collection choice compatibility and member enum", (type, first, second) => {
  if (type.endsWith("bool")) {
    expect(() => setup(type, {enum: [true, false]})).toThrow(RuneTreeError);
  } else {
    check(type, {enum: [first]}, [container(type, []), container(type, [first])], [container(type, [first, second])]);
  }
  expect(() => setup(type, {const: first})).toThrow(RuneTreeError);
  for (const constraint of [{const: container(type, [first])}, {enum: [container(type, [first])]}]) {
    expect(() => setup(type, constraint)).toThrow(RuneTreeError);
  }
});

test.each(types)("%s retains intrinsic member/shape restrictions without former processing caps", (type, first, second, bad) => {
  check(type, undefined, [container(type, [first]), container(type, [first, second]),
    container(type, []), container(type, Array(200 + 1).fill(first))],
  [
    container(type, [first, bad]), container(type, [null]), container(type, [[first]]),
    container(type, [{value: first}]), type.startsWith("ary") ? {key: first} : [first]]);
  if (type.endsWith("str")) {
    // Intrinsic strings remain well formed; processing lengths are tested with document policy.
    check(type, undefined, [container(type, ["", "a".repeat(64), "\u{1f600}".repeat(64)])],
      [container(type, ["a\ud800"]) ]);
  }
  if (type.endsWith("num")) {
    check(type, undefined, [container(type, [0, -1, 0.5])],
      [container(type, [NaN]), container(type, [Infinity]), container(type, [-Infinity])]);
  }
  if (type.startsWith("obj")) {
    check(type, undefined, [{["a".repeat(64)]: first}, {["\u{1f600}".repeat(64)]: first}],
      [{"a\ud800": first}, {constructor: first}, {prototype: first}, JSON.parse(`{"__proto__": ${JSON.stringify(first)}}`)]);
  }
});

test.each(types)("%s optional absence and required presence remain independent of constraints", (type, first) => {
  const value = container(type, [first]), constraint = type.startsWith("ary") ? {minItems: 1} : {minProperties: 1};
  for (const required of [false, true]) {
    const {doc, target} = setup(type, constraint, required, value);
    for (const remove of [() => target.deleteKey("checked"), () => target.setKey("checked", undefined),
      () => target.updateKeys({title: "Changed"}, true)]) {
      const before = doc[STORAGE_SNAPSHOT]();
      expect(remove().ok).toBe(!required);
      if (required) expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
      else {
        expect(target.data).not.toHaveProperty("checked");
        expect(new RuneTree(doc[STORAGE_SNAPSHOT]())[STORAGE_SNAPSHOT]()).toEqual(doc[STORAGE_SNAPSHOT]());
        expect(target.setKey("checked", value).ok).toBe(true);
      }
    }
  }
});

test.each(types)("%s constraints retain their declared maxima independently of former intrinsic limits", (type, first) => {
  const array = type.startsWith("ary"), make = entries => container(type, entries),
    min = array ? "minItems" : "minProperties", max = array ? "maxItems" : "maxProperties";
  check(type, {[min]: 0, [max]: 500},
    [make([]), make([first]), make(Array(201).fill(first))], [make(Array(501).fill(first))]);
  // Valid definition, but every type-valid present collection is too small.
  check(type, {[min]: 201, [max]: 500}, [make(Array(201).fill(first))], [make([first]), make(Array(200).fill(first))]);
  if (type.endsWith("str")) {
    check(type, {[max]: 500}, [make(["a".repeat(64)]), make(["a".repeat(65)])], []);
  }
  if (!array) {
    check(type, {maxProperties: 500}, [{["a".repeat(64)]: first}, {["a".repeat(65)]: first}], []);
  }
});

test("boolean array uniqueness rejects an impossible size declaration", () => {
  expect(() => setup("ary-bool", {minItems: 3, uniqueItems: true})).toThrow();
});
