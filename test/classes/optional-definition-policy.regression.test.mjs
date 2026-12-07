import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {finalizeRuneSetDefinitions} from "../../src/runeset/rune-set-normalization.ts";
import {validateCheck} from "../../src/util/error.ts";
import {assertJD} from "../../src/core/class-checks.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import Ajv from "ajv";
import {afterEach, expect, test} from "vitest";
import {RuneClass, RuneSet, RuneTree, Rune, RuneTreeError, RuneField,
  normEntityJD, normFieldJD, tryCreateRuneTree} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import schema from "../../src/schema/runetree-schema.json";

const ajv = new Ajv({logger: false, coerceTypes: false, useDefaults: false});
ajv.addSchema(descriptionSchema);
const validateDescription = ajv.getSchema(descriptionSchema.$id), validateDocument = ajv.compile(schema);

const malformedLanguages = [false, 0, 12, null, ["fr"], new String("fr"),
  {toString() { throw new Error("Language must not be coerced"); }}, "f", "en_US", "en-", "toolongtag", "fr1", "fr\n", " FR", "éé"];
test.each(malformedLanguages)("language %j rejects across loading and editing boundaries", lang => {
  const input = structuredClone(fixture); input.lang = lang;
  expect(() => RuneTree.assertJD(input)).toThrow(RuneTreeError);
  expect(() => new RuneTree(input)).toThrow(RuneTreeError);
  expect(tryCreateRuneTree(input).ok).toBe(false);
  expect(validateDocument(input)).toBe(false);
  const desc = structuredClone(fixture.runeSet); desc.lang = lang;

  expect(() => RuneSet.assertJD(desc)).toThrow(RuneTreeError);
  expect(() => new RuneSet(desc)).toThrow(RuneTreeError);
  expect(validateCheck(() => assertJD(desc, RuneClass.RUNESET)).ok).toBe(false);
  expect(validateDescription(desc)).toBe(false);
  input.lang = "fr";
  const doc = new RuneTree(input), before = doc[STORAGE_SNAPSHOT]();
  expect(doc.setNameLang("changed.json", lang).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  const editable = new RuneSet(structuredClone(fixture.runeSet));
  editable.lang = "fr";
  expect(() => { editable.lang = lang; }).toThrow(RuneTreeError);
  expect(editable.lang).toBe("fr");
});

test.each([undefined, "", "en", "EN", "Fr", "ENG"])("language %j normalizes and round-trips", lang => {
  const input = structuredClone(fixture), expected = lang ? lang.toLowerCase() : "en";
  // Serialized absence is omission; an own undefined property is not JSON data.
  if (lang !== undefined) { input.lang = lang; input.runeSet.lang = lang; }
  else { delete input.lang; delete input.runeSet.lang; }
  expect(validateDocument(input)).toBe(true);
  const doc = new RuneTree(input);
  expect(doc.lang).toBe(expected);
  expect(doc.runeSet.lang).toBe(expected);
  expect(new RuneTree(doc[STORAGE_SNAPSHOT]())[STORAGE_SNAPSHOT]()).toEqual(doc[STORAGE_SNAPSHOT]());
  expect(doc.setNameLang("changed.json", "fr").ok).toBe(true);
  expect(doc.setNameLang("changed.json", lang).ok).toBe(true);
  expect(doc.lang).toBe(lang ? expected : "fr");
  const editable = new RuneSet(structuredClone(fixture.runeSet));
  editable.lang = "fr";
  editable.lang = lang ?? "";
  expect(editable.lang).toBe(lang ? expected : "fr");
});

const definitionCases = [
  {kind: RuneClass.FIELD, Class: RuneField, normalize: normFieldJD, group: "fields",
    key: "required", base: {id: 2, key: "title", type: "str"},
    accepted: [undefined, false, true], rejected: [null, 0, "", "required", [], {}]},
  ...['minCount','maxCount','childKeys'].map(key=>({kind:RuneClass.RUNE,Class:Rune,normalize:normEntityJD,group:'runes',key,
    base:{id:1,name:'entry',fields:[2],childIds:[2]},
    accepted:key==='childKeys'?[undefined,'named','indexed']:[undefined,0,1],
    rejected:key==='childKeys'?[null,false,0,'','unknown',[],{}]:[null,false,true,-1,0.5,4294967296,'','required',[],{}]
  }))
];

for (const {kind, Class, normalize, group, key, base, accepted, rejected} of definitionCases) {
  test.each(rejected)(key + " rejects %j across schema and runtime boundaries", value => {
    const jd = {...base, [key]: value};
    expect(() => Class.assertJD(jd)).toThrow(RuneTreeError);
    expect(() => new Class(jd)).toThrow(RuneTreeError);
    expect(() => normalize(jd)).toThrow(RuneTreeError);
    expect(validateCheck(() => assertJD(jd, kind)).ok).toBe(false);
    const input = structuredClone(fixture);
    input.runeSet[group][0][key] = value;
    expect(validateDescription(input.runeSet)).toBe(false);
    expect(validateDocument(input)).toBe(false);
    expect(() => new RuneTree(input)).toThrow(RuneTreeError);
    expect(() => finalizeRuneSetDefinitions(structuredClone(input.runeSet))).toThrow(RuneTreeError);
  });

  test.each(accepted)(key + " normalizes and round-trips %j", value => {
    const jd = value === undefined ? base : {...base, [key]: value};
    const runtime = new Class(jd), exported = runtime[STORAGE_SNAPSHOT]();
    expect(validateCheck(() => assertJD(jd, kind)).ok).toBe(true);
    expect(new Class(exported)[key]).toBe(runtime[key]);
    const defaultValue = key === "childKeys" ? "named" : key === "required" ? false : 0;
    expect(runtime[key]).toBe(value ?? defaultValue);
    expect(exported[key]).toBe(value === defaultValue ? undefined : value);
    expect(normalize(jd)[key]).toBe(value === defaultValue ? undefined : value);
    const validate = ajv.compile({$ref: descriptionSchema.$id + "#/definitions/" + (kind === RuneClass.FIELD ? "field" : "rune")});
    expect(validate(jd)).toBe(true);
    expect(validate(exported)).toBe(true);
  });
}

test("reserved graph-zero definitions also reject malformed limiters", () => {
  expect(() => Rune.assertJD({id: 0, name: "sdGraphZero", rule: null})).toThrow(RuneTreeError);
});

