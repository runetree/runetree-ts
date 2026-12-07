import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {finalizeRuneSetDefinitions} from "../../src/runeset/rune-set-normalization.ts";
import {validateCheck} from "../../src/util/error.ts";
import {assertJD} from "../../src/core/class-checks.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import Ajv from "ajv";
import {afterEach, expect, test, vi} from "vitest";
import {readFileSync} from "node:fs";
import {RuneClass, RuneSet, RuneTree, Rune, RuneTreeError, normEntityJD, normKeyProps, tryCreatePortableRuneTree, tryCreateRuneTree} from "../../src/internal.ts";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import documentSchema from "../../src/schema/runetree-schema.json";

const text = readFileSync(new URL("./minimal-document.fixture.json", import.meta.url), "utf8"),
  example = JSON.parse(text), fresh = () => structuredClone(example),
  ajv = new Ajv({logger: false, coerceTypes: false, useDefaults: false, removeAdditional: false});
ajv.addSchema(descriptionSchema);
const descriptionValid = ajv.getSchema(descriptionSchema.$id), documentValid = ajv.compile(documentSchema);



test.each([false, 0, "", [], null, true, 1, "invalid"])(
  "sdProps=%j rejects across schemas, Entity helpers, loaders and core normalization", sdProps => {
    const input = fresh(); input.runeSet.runes[0].props = sdProps;
    const entity = input.runeSet.runes[0], before = structuredClone(input);
    expect(descriptionValid(input.runeSet)).toBe(false); expect(documentValid(input)).toBe(false);
    expect(() => Rune.assertJD(entity)).toThrow(); expect(() => new Rune(entity)).toThrow();
    expect(validateCheck(() => assertJD(entity, RuneClass.RUNE)).ok).toBe(false);
    expect(() => normEntityJD(entity)).toThrow(); expect(() => normKeyProps(sdProps)).toThrow();
    expect(() => finalizeRuneSetDefinitions(input.runeSet)).toThrow();
    expect(() => new RuneSet(input.runeSet)).toThrow(RuneTreeError);
    expect(() => new RuneTree(input)).toThrow(); expect(tryCreateRuneTree(input).ok).toBe(false);
    const result = tryCreatePortableRuneTree(input);
    expect(result.ok).toBe(false); expect(result.error.context.path).toEqual(sdProps === null ? [] : ["runeSet", "runes", 0, "props"]);
    expect(input).toEqual(before);
  }
);

test.each([undefined, {}, {flag: false, zero: 0, text: ""}])("valid property map %j preserves meaningful falsy entries", sdProps => {
  const input = fresh(); if (sdProps !== undefined) input.runeSet.runes[0].props = sdProps;
  const before = structuredClone(input), entity = input.runeSet.runes[0];
  expect(descriptionValid(input.runeSet)).toBe(true); expect(documentValid(input)).toBe(true);
  expect(() => new RuneSet(input.runeSet)).not.toThrow();
  expect(() => new Rune(entity)).not.toThrow(); expect(() => normEntityJD(entity)).not.toThrow();
  if (sdProps !== undefined) expect(normKeyProps(sdProps)).toEqual(sdProps);
  const result = tryCreatePortableRuneTree(input); expect(result.ok).toBe(true); expect(input).toEqual(before);
  if (sdProps && Object.keys(sdProps).length) expect(result.value[STORAGE_SNAPSHOT]().runeSet.runes[0].props).toEqual(sdProps);
  const saved = result.value[STORAGE_SNAPSHOT]();
  expect(tryCreatePortableRuneTree(JSON.parse(JSON.stringify(saved))).value[STORAGE_SNAPSHOT]()).toEqual(saved);
});

test.each([new Date(), new Map(), Object.assign(Object.create({}), {})])("nonordinary property map rejects direct helpers", value => {
  expect(() => normKeyProps(value)).toThrow(); expect(() => new Rune({...fresh().runeSet.runes[0], props: value})).toThrow();
});

test("a null-prototype ordinary property map remains supported", () => {
  const map = Object.assign(Object.create(null), {flag: false, zero: 0, text: ""});
  expect(normKeyProps(map)).toEqual({flag: false, zero: 0, text: ""});
});
