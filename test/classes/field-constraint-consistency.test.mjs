// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {
  RUNE_SET_SCHEMA, RuneSet, RuneTreeErrorCode, createInfoJD, defineRuneSet, tryCreateRuneSet, tryLoadSchemaDocument
} from "../../src/index.ts";
import {RUNETREE_SCHEMA} from "../../src/core/statics.ts";

// Tier 1: plain contradictions are invalid declarations (core 0.9.3). Tier 2 empty ranges stay valid but unusable.

/** A RuneSet JD with one field (id 2, key "val") on one optional rune. */
function runeSetWith(field, {required = false} = {}) {
  return {$id: RUNE_SET_SCHEMA, rtInfo: createInfoJD("consistency"),
    fields: [{id: 2, key: "val", ...(required ? {required: true} : {}), ...field}],
    runes: [{id: 1, name: "item", fields: [2]}]};
}

/** Every message in the error's cause chain. */
function messages(error) {
  const found = [];
  for (let cause = error; cause instanceof Error; cause = cause.cause) found.push(cause.message);
  return found.join(" <- ");
}

/** The innermost error in the cause chain (the field definition error). */
function rootCause(error) {
  let cause = error;
  while (cause?.cause instanceof Error) cause = cause.cause;
  return cause;
}

function rejected(field, pattern) {
  for (const required of [false, true]) {
    const result = tryCreateRuneSet(runeSetWith(field, {required}));
    expect(result.ok, JSON.stringify(field)).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.INVALID_JD);
    expect(messages(result.error)).toMatch(pattern);
    const root = rootCause(result.error);
    expect(root.code).toBe(RuneTreeErrorCode.INVALID_JD);
    expect(root.context?.jdType).toBe("RuneField.val");
  }
}

function accepted(field) {
  const result = tryCreateRuneSet(runeSetWith(field));
  expect(result.ok, `${JSON.stringify(field)}: ${result.ok ? "" : messages(result.error)}`).toBe(true);
  return new RuneSet(runeSetWith(field)).getField(2);
}

test.each([
  ["str inverted length", {type: "str", constraint: {minLength: 5, maxLength: 3}}, /constraint\.count\.order: key=val minKey=minLength min=5 maxKey=maxLength max=3/],
  ["ary-str inverted items", {type: "ary-str", constraint: {minItems: 4, maxItems: 2}}, /constraint\.count\.order: key=\w+ minKey=minItems min=4 maxKey=maxItems max=2/],
  ["obj-num inverted properties", {type: "obj-num", constraint: {minProperties: 3, maxProperties: 1}},
    /constraint\.count\.order: key=\w+ minKey=minProperties min=3 maxKey=maxProperties max=1/],
  ["numb inverted bounds", {type: "numb", constraint: {minimum: 10, maximum: 5}}, /constraint\.range\.empty: key=\w+ type=numb lower="minimum 10" upper="maximum 5"/],
  ["numb empty open interval", {type: "numb", constraint: {exclusiveMinimum: 0, exclusiveMaximum: 0}},
    /constraint\.range\.empty: key=\w+ type=[\w-]+ lower="exclusiveMinimum 0" upper="exclusiveMaximum 0"/],
  ["numb empty half-open interval", {type: "numb", constraint: {minimum: 5, exclusiveMaximum: 5}}, /constraint\.range\.empty: key=\w+ type=[\w-]+ lower="minimum 5" upper="exclusiveMaximum 5"/],
  ["numb exclusive lower above upper", {type: "numb", constraint: {exclusiveMinimum: 7, maximum: 6}}, /constraint\.range\.empty: key=\w+ type=[\w-]+ lower="exclusiveMinimum 7" upper="maximum 6"/],
  ["int32 above its range", {type: "int32", constraint: {minimum: 3e9}}, /constraint\.range\.empty: key=\w+ type=int32 lower="minimum 3000000000" upper="the int32 range"/],
  ["uint32 below its range", {type: "uint32", constraint: {maximum: -1}}, /constraint\.range\.empty: key=\w+ type=uint32 lower="the uint32 range" upper="maximum -1"/],
  ["uint32 exclusive at zero", {type: "uint32", constraint: {exclusiveMaximum: 0}}, /constraint\.range\.empty: key=\w+ type=[\w-]+ lower="the uint32 range" upper="exclusiveMaximum 0"/],
  ["timestamp-ms beyond its range", {type: "timestamp-ms", constraint: {exclusiveMinimum: 8640000000000000}}, /timestamp-ms/],
  ["safe-int beyond its range", {type: "safe-int", constraint: {minimum: 2 ** 60}}, /safe-int/],
  ["str const too short", {type: "str", constraint: {const: "ab", minLength: 3}}, /constraint\.const\.unsatisfied: key=\w+ value=\S+ keyword=minLength/],
  ["numb const above maximum", {type: "numb", constraint: {const: 5, maximum: 4}}, /constraint\.const\.unsatisfied: key=\w+ value=\S+ keyword=maximum/],
  ["str const outside enum", {type: "str", constraint: {const: "c", enum: ["a", "b"]}}, /constraint\.const\.unsatisfied: key=\w+ value=\S+ keyword=enum/],
  ["int32 non-integer const", {type: "int32", constraint: {const: 1.5}}, /constraint\.const\.type: key=\w+ value=\S+ type=int32/],
  ["date invalid const", {type: "date", constraint: {const: "2024-02-30"}}, /constraint\.const\.type: key=\w+ value=\S+ type=date/],
  ["uint32 const out of range", {type: "uint32", constraint: {const: -1}}, /constraint\.const\.type: key=\w+ value=\S+ type=uint32/],
  ["bool const outside enum", {type: "bool", constraint: {const: false, enum: [true]}}, /constraint\.const\.unsatisfied: key=\w+ value=\S+ keyword=enum/],
  ["str no enum choice long enough", {type: "str", constraint: {enum: ["ab", "cd"], minLength: 3}}, /constraint\.enum\.none: key=\w+ type=str/],
  ["numb only string choices", {type: "numb", constraint: {enum: ["1"]}}, /constraint\.enum\.none: key=\w+ type=numb/],
  ["enum-int no choice in bounds", {type: "enum-int", constraint: {enum: [1, 2], minimum: 5}}, /constraint\.enum\.none: key=\w+ type=enum-int/],
  ["uuid shorter maximum", {type: "uuid", constraint: {maxLength: 10}}, /constraint\.length\.fixed: key=\w+ type=uuid length=36/],
  ["uuid-v7 longer minimum", {type: "uuid-v7", constraint: {minLength: 40}}, /constraint\.length\.fixed: key=\w+ type=uuid-v7 length=36/],
  ["date longer minimum", {type: "date", constraint: {minLength: 20}}, /constraint\.length\.fixed: key=\w+ type=date length=10/],
  ["ary-num required members never valid", {type: "ary-num", constraint: {enum: ["a"], minItems: 1}},
    /constraint\.enum\.members: key=\w+ type=ary-num count=minItems min=1/],
  ["obj-str required members never valid", {type: "obj-str", constraint: {enum: [1], minProperties: 2}},
    /constraint\.enum\.members: key=\w+ type=obj-str count=minProperties min=2/]
])("rejects %s on optional and required fields", (_label, field, pattern) => {
  rejected(field, pattern);
});

test("equal and boundary definitions stay valid", () => {
  for (const field of [
    {type: "str", constraint: {minLength: 3, maxLength: 3}},
    {type: "ary-str", constraint: {minItems: 2, maxItems: 2}},
    {type: "obj-num", constraint: {minProperties: 0, maxProperties: 0}},
    {type: "numb", constraint: {minimum: 5, maximum: 5}},
    {type: "numb", constraint: {minimum: 5, exclusiveMaximum: 5.000001}},
    {type: "int32", constraint: {minimum: -2147483648, maximum: -2147483648}},
    {type: "int32", constraint: {maximum: 2147483647}},
    {type: "uint32", constraint: {maximum: 0}},
    {type: "timestamp-ms", constraint: {minimum: 8640000000000000}},
    {type: "str", constraint: {const: "abc", minLength: 3}},
    {type: "numb", constraint: {const: 4, maximum: 4}},
    {type: "str", constraint: {const: "b", enum: ["a", "b"]}},
    {type: "str", constraint: {enum: ["ab", "abcd"], minLength: 3}},
    {type: "enum-int", constraint: {enum: [1, 7], minimum: 5}},
    {type: "uuid", constraint: {minLength: 36, maxLength: 36}},
    {type: "date", constraint: {maxLength: 64}},
    // Collections: enum restricts members; an empty collection still satisfies it without a minimum.
    {type: "ary-num", constraint: {enum: ["a"]}},
    {type: "obj-str", constraint: {enum: [1], minProperties: 0}}
  ]) {
    accepted(field);
  }
});

test("single enum choices that never match stay valid (decision 3)", () => {
  const field = accepted({type: "numb", constraint: {enum: [1, "1"]}});
  expect(field.validator.isValue(1)).toBe(true);
  expect(field.validator.isValue("1")).toBe(false);
});

test.each([
  ["int32 range without an integer", {type: "int32", constraint: {minimum: 0.2, maximum: 0.8}}, [0, 1, 0.5]],
  ["multipleOf without a multiple in range", {type: "numb", constraint: {multipleOf: 5, minimum: 1, maximum: 4}}, [0, 1, 4, 5]],
  ["hex window with only odd lengths", {type: "hex", constraint: {minLength: 3, maxLength: 3}}, ["abc", "ab", "abcd"]],
  ["base64url window with only length 1", {type: "base64url", constraint: {minLength: 1, maxLength: 1}}, ["A", "", "AA"]],
  ["ary-bool unique with 3 items", {type: "ary-bool", constraint: {uniqueItems: true, minItems: 3}}, [[true, false, true], [true, false]]],
  ["ary-str unique beyond its choices", {type: "ary-str", constraint: {enum: ["a", "b"], uniqueItems: true, minItems: 3}},
    [["a", "b", "a"], ["a", "b"]]]
])("tier 2 stays valid but unusable: %s", (_label, field, probes) => {
  const item = accepted(field);
  for (const probe of probes) {
    expect(item.validator.isValue(probe), JSON.stringify(probe)).toBe(false);
  }
});

test("schema-only documents apply the same declaration rule", () => {
  const document = (field) => ({$id: RUNETREE_SCHEMA[0], rtInfo: createInfoJD("schema.rtj"), runeSet: runeSetWith(field), data: []});
  expect(tryLoadSchemaDocument(document({type: "str", constraint: {minLength: 3, maxLength: 3}})).ok).toBe(true);
  const result = tryLoadSchemaDocument(document({type: "str", constraint: {minLength: 5, maxLength: 3}}));
  expect(result.ok).toBe(false);
  expect(messages(result.error)).toMatch(/constraint\.count\.order: key=\w+ minKey=minLength min=5 maxKey=maxLength max=3/);
});

test("defineRuneSet rejects explicit contradictions", () => {
  expect(() => defineRuneSet("builder_set", [{item: {fields: {count: {type: "numb", min: 10, max: 5}}}}]))
    .toThrow();
  let caught;
  try {
    defineRuneSet("builder_set", [{item: {fields: {count: {type: "numb", min: 10, max: 5}}}}]);
  } catch (error) {
    caught = error;
  }
  expect(messages(caught)).toMatch(/constraint\.range\.empty: key=count type=numb lower="minimum 10" upper="maximum 5"/);
});

test("defineRuneSet does not adjust its default string minimum (decision 2)", () => {
  let caught;
  try {
    defineRuneSet("builder_set", [{item: {fields: {note: {type: "string", max: 0}}}}]);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(Error);
  expect(messages(caught)).toMatch(/builder\.field\.length-default: key=note min=1 max=0/);
  expect(rootCause(caught).code).toBe(RuneTreeErrorCode.INVALID_JD);
  expect(rootCause(caught).context?.jdType).toBe("RuneField.note");
  const set = defineRuneSet("builder_set", [{item: {fields: {note: {type: "string", min: 0, max: 0}}}}]);
  expect(set.toRTJ().fields.find((field) => field.key === "note").constraint).toEqual({minLength: 0, maxLength: 0});
});

test("RuneSet inputs are not modified when a definition is rejected", () => {
  const input = runeSetWith({type: "str", constraint: {minLength: 5, maxLength: 3}}), copy = structuredClone(input);
  expect(tryCreateRuneSet(input).ok).toBe(false);
  expect(input).toEqual(copy);
});
