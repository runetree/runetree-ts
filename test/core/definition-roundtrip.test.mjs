// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {expect, test} from "vitest";
import Ajv from "ajv";
import {RuneTree, tryCreateRuneTree, tryCreatePortableRuneTree} from "../../src/internal.ts";
import {UUID} from "../../src/util/std-funcs.ts";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import documentSchema from "../../src/schema/runetree-schema.json";
import fixture from "../json/rtj/test-file-a.json";
const ajv=new Ajv({logger:false}), validDescription=ajv.compile(descriptionSchema),validDocument=ajv.compile(documentSchema);
const input=()=>new RuneTree(structuredClone(fixture))[STORAGE_SNAPSHOT]();
test("unknown types reject and exports include complete declared definitions", () => {
  const value = input(), unknown = structuredClone(value); unknown.runeSet.fields[0].type = "custom";
  expect(validDescription(unknown.runeSet)).toBe(false);
  expect(tryCreateRuneTree(unknown).ok).toBe(false); expect(tryCreatePortableRuneTree(unknown).ok).toBe(false);
  const document = new RuneTree(value), saved = document[STORAGE_SNAPSHOT]();
  expect(saved.runeSet.fields).toHaveLength(value.runeSet.fields.length);
  expect(saved.runeSet.runes).toHaveLength(value.runeSet.runes.length);
  expect(tryCreatePortableRuneTree(saved).ok).toBe(true);
  expect(UUID.isId(saved.runeSet.rtInfo.uniqId)).toBe(true);
});
