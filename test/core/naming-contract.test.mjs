import {validateCheck} from "../../src/util/error.ts";
import {assertJD} from "../../src/core/class-checks.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, expect, test} from "vitest";
import {
  RuneClass, RuneTreeErrorCode, RuneTree, Rune, RuneTreeError, validateObjKeys
} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";


test("JD queries, assertions, and validation results have distinct failure contracts", () => {

  const valid = structuredClone(fixture.runeSet);
  expect(validateCheck(() => assertJD(valid, RuneClass.RUNESET)).ok).toBe(true);
  expect(assertJD(valid, RuneClass.RUNESET)).toBe(true);
  expect(validateCheck(() => assertJD(valid, RuneClass.RUNESET))).toEqual({ok: true, value: true});
  expect(validateCheck(() => assertJD({}, RuneClass.RUNESET)).ok).toBe(false);
  const failure = validateCheck(() => assertJD({}, RuneClass.RUNESET));
  expect(failure).toMatchObject({ok: false, error: {code: RuneTreeErrorCode.INVALID_JD}});
  expect(() => assertJD({}, RuneClass.RUNESET)).toThrow(RuneTreeError);

});

test("entity checks reject missing fields and detached definitions consistently", () => {
  const doc = new RuneTree(structuredClone(fixture));
  const node = doc.data[0];
  expect(node.runeDefinition.validateData(node.data)).toEqual({ok: true, value: true});
  const detached = new Rune({id: 1, name: "detached", fields: [2]});
  expect(detached.isData(node.data)).toBe(false);
  expect(detached.validateData(node.data)).toMatchObject({ok: false});
  expect(() => detached.assertData(node.data)).toThrow(RuneTreeError);
  expect(detached).not.toHaveProperty("validData");
  expect(detached).not.toHaveProperty("validStruct");
});

test("object key validation preserves caller arrays and captures callback errors", () => {
  const cause = new Error("value check failed");
  const keys = ["title"], checks = [() => {throw cause;}];
  expect(validateObjKeys(keys, {title: "sample"}, checks)).toMatchObject({
    ok: false, error: {cause}
  });
  expect(keys).toEqual(["title"]);
  expect(checks).toHaveLength(1);
  expect(validateObjKeys(["title"], {}, [])).toMatchObject({ok: false});
});
