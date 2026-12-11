// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {RuneSet, tryCreateRuneSet, tryLoadSchemaDocument, tryCreatePortableRuneTree} from "../../src/index.ts";
import {RuneField} from "../../src/classes/rune-field.ts";
import fixture from "./minimal-document.fixture.json";

function document(type, constraint, value) {
  const doc = structuredClone(fixture);
  doc.runeSet.fields = [{id: 2, key: "value", type, constraint}];
  doc.data = value === undefined ? [] : [{rune: 1, stave: "entry", value}];
  return doc;
}

test.each([
  ["rune", {exclusiveMinimum: 9007199254740992, exclusiveMaximum: 9007199254740994}],
  ["rune", {exclusiveMinimum: -9007199254740994, exclusiveMaximum: -9007199254740992}],
  ["numb", {exclusiveMinimum: 1, exclusiveMaximum: 1.0000000000000002}],
  ["numb", {exclusiveMinimum: -1.0000000000000002, exclusiveMaximum: -1}],
  ["numb", {exclusiveMinimum: Number.MAX_VALUE}],
  ["numb", {exclusiveMaximum: -Number.MAX_VALUE}],
  ["rune", {exclusiveMinimum: Number.MAX_VALUE}],
  ["rune", {exclusiveMaximum: -Number.MAX_VALUE}],
  ["numb", {exclusiveMinimum: 0, exclusiveMaximum: Number.MIN_VALUE}],
  ["numb", {exclusiveMinimum: -Number.MIN_VALUE, exclusiveMaximum: -0}],
  ["safe-int", {exclusiveMinimum: Number.MAX_SAFE_INTEGER}],
  ["int32", {exclusiveMaximum: -2147483648}],
  ["uint32", {exclusiveMaximum: 0}],
  ["timestamp-ms", {exclusiveMinimum: 8640000000000000}],
  ["rune", {exclusiveMinimum: 0, exclusiveMaximum: 1}],
  ["rune", {minimum: 0.2, maximum: 0.8}],
  ["enum-int", {enum: [9007199254740992], exclusiveMinimum: 9007199254740992, exclusiveMaximum: 9007199254740994}]
])("%s rejects an unused declaration with no representable value: %j", (type, constraint) => {
  const doc = document(type, constraint), before = structuredClone(doc);
  expect(tryLoadSchemaDocument(doc).ok).toBe(false);
  expect(tryCreateRuneSet(doc.runeSet).ok).toBe(false);
  expect(() => new RuneSet(doc.runeSet)).toThrow();
  expect(() => new RuneField(doc.runeSet.fields[0])).toThrow();
  expect(doc).toEqual(before);
});

// rune is a system type and takes no constraint, even one that some value would satisfy.
test.each([
  {exclusiveMinimum: 9007199254740992, maximum: 9007199254740994},
  {minimum: -9007199254740994, exclusiveMaximum: -9007199254740992},
  {exclusiveMinimum: -Number.MIN_VALUE, exclusiveMaximum: Number.MIN_VALUE},
  {exclusiveMinimum: 0.2, exclusiveMaximum: 1.2}
])("rune rejects satisfiable numeric bounds: %j", constraint => {
  const doc = document("rune", constraint);
  expect(tryLoadSchemaDocument(doc).ok).toBe(false);
  expect(tryCreateRuneSet(doc.runeSet).ok).toBe(false);
});

test.each([
  ["numb", {exclusiveMinimum: 1, maximum: 1.0000000000000002}, 1.0000000000000002],
  ["numb", {minimum: Number.MAX_VALUE}, Number.MAX_VALUE],
  ["numb", {maximum: -Number.MAX_VALUE}, -Number.MAX_VALUE],
  ["numb", {exclusiveMinimum: 0, maximum: Number.MIN_VALUE}, Number.MIN_VALUE],
  ["numb", {minimum: -Number.MIN_VALUE, exclusiveMaximum: -0}, -Number.MIN_VALUE],
  ["numb", {minimum: -0, maximum: 0}, 0],
  ["safe-int", {exclusiveMinimum: Number.MAX_SAFE_INTEGER - 1}, Number.MAX_SAFE_INTEGER],
  ["int32", {minimum: -2147483648, exclusiveMaximum: -2147483647}, -2147483648],
  ["uint32", {exclusiveMinimum: 4294967294}, 4294967295],
  ["timestamp-ms", {exclusiveMinimum: 8639999999999999}, 8640000000000000],
  ["enum-int", {enum: [9007199254740994], exclusiveMinimum: 9007199254740992}, 9007199254740994]
])("%s accepts a representable boundary value and reloads: %j", (type, constraint, value) => {
  const doc = document(type, constraint, value);
  expect(tryLoadSchemaDocument({...doc, data: []}).ok).toBe(true);
  const out = tryCreatePortableRuneTree(doc).unwrap().toRTJ();
  expect(out.data[0].value).toBe(value);
  expect(tryCreatePortableRuneTree(out).unwrap().toRTJ()).toEqual(out);
});
