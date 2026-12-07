// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, expect, test} from "vitest";
import {inspect} from "node:util";
import {RuneTree} from "../../src/internal.ts";
import {RuneDefaultTypes} from "../../src/core/field-types.ts";
import fixture from "../json/rtj/test-file-a.json";


const cases = [
  ...[NaN, Infinity, -Infinity].flatMap(value => [
    ["numb", value], ["ary-num", [value]], ["obj-num", {entry: value}]
  ]),
  ...[null, undefined].flatMap(value => [
    ["obj-str", {entry: value}], ["obj-bool", {entry: value}], ["obj-num", {entry: value}]
  ])
].map(([type, value]) => ({type, value, label: inspect(value)}));

test.each(cases)("built-in $type rejects non-JSON or incorrectly typed value $label", ({type, value}) => {
  const validator = RuneDefaultTypes.find(entry => entry.item === type);
  expect(validator.isValue(value)).toBe(false);
});

test.each(cases)("setKey rejects invalid $type value $label without changing the document", ({type, value}) => {
  const input = structuredClone(fixture);
  input.runeSet.fields.push({id: 4, key: "review_value", type});
  input.runeSet.runes[0].fields.push(4);
  const doc = new RuneTree(input), before = doc[STORAGE_SNAPSHOT]();

  expect.soft(doc.data[0].setKey("review_value", value).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test.each([
  ["numb", 1.5], ["ary-num", [0, -1, 1.5]],
  ["obj-num", {entry: 1.5}], ["obj-str", {entry: "isValue"}], ["obj-bool", {entry: false}]
])("valid %s values remain accepted", (type, value) => {
  expect(RuneDefaultTypes.find(entry => entry.item === type).isValue(value)).toBe(true);
});
