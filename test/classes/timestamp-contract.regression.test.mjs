// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import Ajv from "ajv";
import {afterEach, beforeEach, describe, expect, test} from "vitest";
import {TIMESTAMP_MS_MAX, RuneTree, RuneData, RuneSet, RuneTreeError, isInfo, createInfoJD, tryCreateRuneTree, isInfoDate} from "../../src/internal.ts";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import documentSchema from "../../src/schema/runetree-schema.json";
import fixture from "../json/rtj/test-file-a.json";

const ajv = new Ajv({allErrors: true, strictNumbers: true, coerceTypes: false,
  useDefaults: false, removeAdditional: false, logger: false});
ajv.addSchema(descriptionSchema);
const validateDocument = ajv.compile(documentSchema);
const validateDescription = ajv.getSchema(descriptionSchema.$id);
const timestamp = fixture.rtInfo.modified;
const invalid = [
  ["fraction", timestamp + 0.5],
  ["positive infinity", Infinity],
  ["NaN", NaN],
  ["numeric string", String(timestamp)],
  ["below timestamp range", -TIMESTAMP_MS_MAX - 1],
  ["above timestamp range", TIMESTAMP_MS_MAX + 1]
];


function input() {
  const value = structuredClone(fixture);
  value.runeSet.runes.forEach(entity => { entity.dataInfo = true; });
  const article = value.data[0].branches[0].branches[0];
  article.rtInfo = createInfoJD(article.stave, true);
  return value;
}
const node = doc => doc.getBranch("/home/home_page1/article1").value;
const scopes = [
  ["document", value => value.rtInfo],
  ["description", value => value.runeSet.rtInfo],
  ["node", value => value.data[0].branches[0].branches[0].rtInfo]
];

describe("minimum timestamp representation: primitive finite integer milliseconds", () => {
  test.each([
    ["fraction", timestamp + 0.5], ["positive infinity", Infinity],
    ["negative infinity", -Infinity], ["NaN", NaN],
    ["numeric string", String(timestamp)], ["boxed number", new Number(timestamp)],
    ["null", null], ["undefined", undefined],
    ["above maximum", TIMESTAMP_MS_MAX + 1], ["below minimum", -TIMESTAMP_MS_MAX - 1]
  ])("isInfoDate rejects %s", (_name, value) => {
    expect(isInfoDate(value)).toBe(false);
  });

  test.each([-TIMESTAMP_MS_MAX, -1, 0, 1, timestamp, TIMESTAMP_MS_MAX])("accepts integer timestamp %s", value => {
    expect(isInfoDate(value)).toBe(true);
  });

  test.each(["created", "modified"])("isInfo rejects fractional %s", key => {
    const info = {...fixture.rtInfo, [key]: timestamp + 0.5};
    expect(isInfo(info)).toBe(false);
  });
});

for (const [name, infoAt] of scopes) {
  describe(`${name} construction timestamp contract`, () => {
    for (const key of ["created", "modified"]) {
      test.each(invalid)(`${key} rejects %s`, (_label, value) => {
        const candidate = input();
        infoAt(candidate)[key] = value;
        const result = tryCreateRuneTree(candidate);
        expect(result.ok).toBe(false);
        expect(result.error).toBeInstanceOf(RuneTreeError);
      });

      test(`${key} preserves an integer and exports schema-valid JSON`, () => {
        const candidate = input();
        infoAt(candidate)[key] = timestamp;
        const doc = new RuneTree(candidate), exported = doc[STORAGE_SNAPSHOT]();
        expect(infoAt(exported)[key]).toBe(timestamp);
        expect(validateDocument(exported), ajv.errorsText(validateDocument.errors)).toBe(true);
        expect(validateDescription(exported.runeSet)).toBe(true);
        expect(new RuneTree(JSON.parse(JSON.stringify(doc)))[STORAGE_SNAPSHOT]()).toEqual(exported);
      });
    }
  });
}

test.each(["created", "modified"])("standalone description construction rejects fractional %s", key => {
  const candidate = input().runeSet;
  candidate.rtInfo[key] = timestamp + 0.5;
  expect(validateDescription(candidate)).toBe(false);
  expect(() => new RuneSet(candidate)).toThrow(RuneTreeError);
});

test.each(["created", "modified"])("standalone node construction rejects fractional %s", key => {
  const doc = new RuneTree(input()), original = node(doc), candidate = original[STORAGE_SNAPSHOT]();
  candidate.rtInfo[key] = timestamp + 0.5;
  expect(() => new RuneData(candidate, original.runeDefinition)).toThrow(RuneTreeError);
});

test("fractional runtime input must not produce a schema-invalid export", () => {
  const candidate = input();
  candidate.rtInfo.modified = timestamp + 0.5;
  expect(validateDocument(candidate)).toBe(false);
  const result = tryCreateRuneTree(candidate);
  // Rejection or deliberate normalization is acceptable; preserving a
  // schema-invalid export is not. Other tests propose strict rejection.
  if (result.ok) {
    expect(validateDocument(result.value[STORAGE_SNAPSHOT]())).toBe(true);
  }
});

test("metadata accepts Unix epoch and preserves supplied timestamp order", () => {
  const candidate = input();
  candidate.rtInfo.created = 0;
  candidate.rtInfo.modified = -1;
  expect(validateDocument(candidate)).toBe(true);
  const result = tryCreateRuneTree(candidate).unwrap();
  expect(result.toRTJ().rtInfo).toEqual(candidate.rtInfo);
});
