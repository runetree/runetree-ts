// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {finalizeRuneSetDefinitions} from "../../src/runeset/rune-set-normalization.ts";
import {createInfoJD} from "../../src/util/immutables.ts";

test("finalization treats absent fields and runes as empty sections", () => {
  const definition = finalizeRuneSetDefinitions({rtInfo: createInfoJD("bare_set")});
  expect(definition.fields).toEqual([]);
  expect(definition.runes).toEqual([]);
});

test("finalization drops reserved base field slots and orders the remaining definitions by id", () => {
  const definition = finalizeRuneSetDefinitions({
    rtInfo: createInfoJD("ordered_set"),
    fields: [
      {id: 3, key: "later", type: "str"},
      {id: 0, key: "stave", type: "str"},
      {id: 2, key: "first", type: "str"},
    ],
  });
  expect(definition.fields.map((field) => field.id)).toEqual([2, 3]);
  expect(definition.runes).toEqual([]);
});
