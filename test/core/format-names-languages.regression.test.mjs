// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Format 1.0 rules for reserved names, well-formed strings and BCP 47 languages (specification sections 2.1, 10.2, 11.2).
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {readFileSync} from "node:fs";
import Ajv from "ajv";
import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {RuneTree} from "../../src/internal.ts";
import {getRegEx} from "../../src/util/regex.ts";
import {normalizeLanguage} from "../../src/util/std-funcs.ts";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import documentSchema from "../../src/schema/runetree-schema.json";

const minimal = JSON.parse(readFileSync(new URL("./minimal-document.fixture.json", import.meta.url), "utf8")),
  ajv = new Ajv({logger: false, coerceTypes: false, useDefaults: false, removeAdditional: false});
ajv.addSchema(descriptionSchema);
const documentValid = ajv.compile(documentSchema),
  prototypeNames = ["__proto__", "constructor", "prototype"],
  inheritedNames = ["toString", "valueOf", "hasOwnProperty", "isPrototypeOf", "propertyIsEnumerable"];

beforeEach(() => {  vi.setSystemTime(new Date(Date.UTC(2030, 0, 1))); });

/** Build input from JSON text so a "__proto__" member is an own data property, as JSON.parse produces it. */
const fromText = mutate => JSON.parse(mutate(JSON.stringify(minimal)));
const withItem = (key, type = "str", value = "\"hello\"") => fromText(text => {
  const doc = JSON.parse(text);
  doc.runeSet.fields.push({id: 3, key: "placeholder", type});
  doc.runeSet.runes[0].fields = [2, 3];
  return JSON.stringify(doc).replace("\"placeholder\"", JSON.stringify(key))
    .replace("\"title\":\"My catalog\"", `"title":"My catalog",${JSON.stringify(key)}:${value}`);
});

test.each(prototypeNames)("prototype-sensitive name %s is rejected in every key position", name => {
  expect(() => new RuneTree(withItem(name))).toThrow();
  const entity = structuredClone(minimal); entity.runeSet.runes[0].name = name;
  expect(() => new RuneTree(entity)).toThrow();
  const record = structuredClone(minimal); record.data[0].stave = name;
  expect(() => new RuneTree(record)).toThrow();
  const props = fromText(text => text.replace("\"parentIds\":[0]", `"parentIds":[0],"props":{${JSON.stringify(name)}:true}`));
  expect(Object.hasOwn(props.runeSet.runes[0].props, name)).toBe(true);
  expect(() => new RuneTree(props)).toThrow();
  expect(documentValid(props)).toBe(false);
  const descName = structuredClone(minimal); descName.runeSet.rtInfo.name = name;
  expect(() => new RuneTree(descName)).toThrow();
  expect(() => new RuneTree(withItem("tags", "obj-str", `{${JSON.stringify(name)}:"x"}`))).toThrow();
  expect(getRegEx("key").test(name)).toBe(false);
  expect(Object.prototype).not.toHaveProperty("x");
});

test("a rejected __proto__ member does not alter any prototype", () => {
  const input = withItem("tags", "obj-str", "{\"__proto__\":{\"polluted\":\"yes\"}}");
  expect(() => new RuneTree(input)).toThrow();
  expect({}.polluted).toBeUndefined();
});

test.each(inheritedNames)("inherited member name %s is an ordinary Item key, present or absent", name => {
  const present = withItem(name), absent = withItem(name);
  delete absent.data[0][name];
  for (const input of [present, absent]) {
    const doc = new RuneTree(input), saved = doc[STORAGE_SNAPSHOT]();
    expect(saved.data[0]).toEqual(input.data[0]);
    expect(new RuneTree(JSON.parse(JSON.stringify(saved)))[STORAGE_SNAPSHOT]()).toEqual(saved);
  }
  const doc = new RuneTree(absent), node = doc.getBranch("/catalog").value;
  expect(node.setKey(name, "edited").ok).toBe(true);
  expect(doc[STORAGE_SNAPSHOT]().data[0][name]).toBe("edited");
  expect(node.deleteKey(name).ok).toBe(true);
  expect(Object.hasOwn(doc[STORAGE_SNAPSHOT]().data[0], name)).toBe(false); // toHaveProperty would see inherited members.
});

test.each(inheritedNames)("inherited member name %s is valid for Entity keys, record keys and value members", name => {
  const entity = structuredClone(minimal); entity.runeSet.runes[0].name = name;
  expect(() => new RuneTree(entity)).not.toThrow();
  const record = structuredClone(minimal); record.data[0].stave = name;
  expect(new RuneTree(record)[STORAGE_SNAPSHOT]().data[0].stave).toBe(name);
  const member = withItem("tags", "obj-str", `{${JSON.stringify(name)}:"x"}`);
  expect(new RuneTree(member)[STORAGE_SNAPSHOT]().data[0].tags).toEqual({[name]: "x"});
});

test("unpaired surrogates are rejected in stored values, declarations and names", () => {
  const value = structuredClone(minimal); value.data[0].title = "a\ud800";
  expect(() => new RuneTree(value)).toThrow();
  const members = withItem("tags", "ary-str", JSON.stringify(["ok", "b\udc00"]));
  expect(() => new RuneTree(members)).toThrow();
  const key = withItem("tags", "obj-str", "{\"\\ud800\":\"x\"}");
  expect(() => new RuneTree(key)).toThrow();
  const props = structuredClone(minimal); props.runeSet.runes[0].props = {label: "x\ud800"};
  expect(() => new RuneTree(props)).toThrow();
  const choices = structuredClone(minimal); choices.runeSet.fields[0].constraint = {enum: ["My catalog", "\ud800"]};
  expect(() => new RuneTree(choices)).toThrow();
  const fileName = structuredClone(minimal); fileName.rtInfo.name = "cat\ud800.rtj";
  expect(() => new RuneTree(fileName)).toThrow();
  const paired = structuredClone(minimal); paired.data[0].title = "\u{1f600}"; paired.rtInfo.name = "cat\u{1f600}.rtj";
  expect(() => new RuneTree(paired)).not.toThrow();
});

test.each([["EN-us", "en-US"], ["zh-hant-tw", "zh-Hant-TW"], ["SR-LATN-rs", "sr-Latn-RS"], ["es-419", "es-419"],
  ["de-ch-1901", "de-CH-1901"], ["en-A-bbb-X-Private", "en-a-bbb-x-private"], ["x-Whatever", "x-whatever"],
  ["HAW", "haw"], ["", "en"]])("language %j loads, normalizes to %j and exports from both levels", (lang, expected) => {
  expect(normalizeLanguage(lang)).toBe(expected);
  const input = structuredClone(minimal); input.lang = lang; input.runeSet.lang = lang;
  expect(documentValid(input)).toBe(true);
  const saved = new RuneTree(input)[STORAGE_SNAPSHOT]();
  expect(saved.lang).toBe(expected);
  expect(saved.runeSet.lang).toBe(expected);
});

test.each(["en_US", "en-", "-en", "e", "abcdefghi", "en-US-", "i-klingon", "en-a", "x", "en-x", `en-${"a".repeat(8)}`.repeat(8)])(
  "malformed language %j is rejected by the runtime and the schemas", lang => {
    const input = structuredClone(minimal); input.lang = lang;
    expect(() => new RuneTree(input)).toThrow();
    expect(documentValid(input)).toBe(false);
    const doc = new RuneTree(structuredClone(minimal));
    expect(doc.setNameLang("renamed.rtj", lang).ok).toBe(false);
  });

test("setNameLang normalizes a BCP 47 tag", () => {
  const doc = new RuneTree(structuredClone(minimal));
  expect(doc.setNameLang("renamed.rtj", "pt-br").ok).toBe(true);
  expect(doc[STORAGE_SNAPSHOT]().lang).toBe("pt-BR");
});
