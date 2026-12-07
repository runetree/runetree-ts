// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {tryCreateRuneTree, createInfoJD} from "../../src/index.ts";
import {compareRuneSets, compareStoredRuneSets} from "../../src/runeset/rune-set-expect.ts";
import {tryCreateStoredRuneTree} from "../../src/classes/runetree.ts";
import {RUNE_SET_SCHEMA} from "../../src/core/statics.ts";

const definition = () => ({
  $id: RUNE_SET_SCHEMA,
  rtInfo: createInfoJD("expect_diff"),
  fields: [
    {id: 2, key: "title", type: "str"},
    {id: 3, key: "body", type: "str"},
    {id: 4, key: "spare", type: "str"},
  ],
  runes: [
    {id: 1, name: "entry", fields: [2], parentIds: [0]},
    {id: 2, name: "base", fields: [3], parentIds: [0]},
    {id: 3, name: "loose", fields: [2], parentIds: [0]},
  ],
});
const unwrap = (result) => {
  expect(result.ok).toBe(true);
  return result.value;
};

test("a reference list present on only one side is compared against an empty list in both directions", () => {
  const extended = definition();
  extended.runes[0].extendIds = [2];
  expect(unwrap(compareRuneSets(definition(), extended))).toEqual({
    equal: false,
    path: ["runes", "entry", "extendIds", "base"],
    expected: "(absent)",
    actual: "rune \"base\" (id 2)",
  });
  expect(unwrap(compareRuneSets(extended, definition()))).toEqual({
    equal: false,
    path: ["runes", "entry", "extendIds", "base"],
    expected: "rune \"base\" (id 2)",
    actual: "(absent)",
  });
});

test("stored comparison rejects non-record and wrong-schema definitions on either side", () => {
  expect(compareStoredRuneSets(null, definition()).ok).toBe(false);
  expect(compareStoredRuneSets(definition(), null).ok).toBe(false);

  const wrongSchema = {...definition(), $id: "https://example.invalid/not-a-rune-set.json"},
    left = compareStoredRuneSets(wrongSchema, definition()),
    right = compareStoredRuneSets(definition(), wrongSchema);
  expect(left.ok).toBe(false);
  expect(right.ok).toBe(false);
  expect(left.error.message).toBe(right.error.message);
});

test.each([
  ["tryCreateRuneTree", tryCreateRuneTree],
  ["tryCreateStoredRuneTree", tryCreateStoredRuneTree],
])("%s in enforce mode loads input without records as an empty document under the expected RuneSet", (_name, create) => {
  const loaded = create({rtInfo: createInfoJD("records.rtj")}, {expect: definition(), expectMode: "enforce"});
  expect(loaded.ok).toBe(true);
  expect(loaded.value.data).toEqual([]);
  expect(unwrap(compareRuneSets(definition(), loaded.value.runeSet))).toEqual({equal: true});
});
