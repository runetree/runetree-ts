import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {validateCheck} from "../../src/util/error.ts";
import {assertJD} from "../../src/core/class-checks.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, describe, expect, test} from "vitest";
import {RuneClass, RuneData, RuneTree, Rune, tryCreateRuneTree} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

const create = () => new RuneTree(structuredClone(fixture));

describe("undeclared fields are rejected at loading and insertion", () => {
  test("safe document construction rejects an undeclared field", () => {
    const input = structuredClone(fixture);
    input.data[0].unlisted = {nested: {deeper: {value: true}}};
    expect(tryCreateRuneTree(input).ok).toBe(false);
  });
  test("standalone node construction rejects an undeclared field", () => {
    const doc = create();
    expect(() => new RuneData({rune: 1, stave: "extra_root", title: "Valid", unlisted: true},
      doc.runeSet.getRune(1))).toThrow();
  });
  test("entity validation rejects an undeclared field", () => {
    const doc = create();
    expect(doc.runeSet.getRune(1).validateData({rune: 1, stave: "extra_root", title: "Valid", unlisted: true}).ok)
      .toBe(false);
  });
  test.each(["root", "nested"])("%s insertion rejects extras without changing data or metadata", kind => {
    const doc = create(), before = doc[STORAGE_SNAPSHOT]();
    const result = doc.addBranch("/" + (kind === "root" ? "" : "home"),
      {rune: 1, stave: "extra_node", title: "Valid", unlisted: true});
    expect.soft(result.ok).toBe(false);
    expect.soft(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  });
});

describe("entity JD optional property types", () => {
  const invalidRelationships = ["oops", {}, 0, false];
  test.each(["parentIds", "childIds", "extendIds", "fields"].flatMap(key =>
    invalidRelationships.map(value => [key, value])))('rejects %s=%j', (key, value) => {
    const definition = {id: 1, name: "test", fields: [2], [key]: value};

    expect.soft(validateCheck(() => assertJD(definition, RuneClass.RUNE)).ok).toBe(false);
    expect.soft(validateCheck(() => assertJD(definition, RuneClass.RUNE)).ok).toBe(false);
    expect.soft(() => Rune.assertJD(definition)).toThrow();
  });
  test.each([0, ""])("rejects dataInfo=%j", value => {
    expect(validateCheck(() => assertJD({id: 1, name: "test", fields: [2], dataInfo: value}, RuneClass.RUNE)).ok).toBe(false);
  });
  test("false remains a valid dataInfo value", () => {
    expect(validateCheck(() => assertJD({id: 1, name: "test", fields: [2], dataInfo: false}, RuneClass.RUNE)).ok).toBe(true);
  });
  test.each(["parentIds", "childIds", "extendIds", "fields"].flatMap(key =>
    [undefined, null, []].map(value => [key, value])))("preserves optional/empty %s=%j JD checks", (key, value) => {
    expect(validateCheck(() => assertJD({id: 1, name: "test", fields: [2], childIds: [], [key]: value}, RuneClass.RUNE)).ok).toBe(true);
  });
});

describe("document name editing preserves primitive metadata and Result failures", () => {
  const invalidNames = [
    ["array", () => ["valid.json"]],
    ["boxed string", () => new String("valid.json")],
    ["custom coercion", () => ({toString: () => "valid.json"})],
    ["throwing coercion", () => ({toString() {throw new Error("coercion failed");}})],
    ["symbol", () => Symbol("valid.json")]
  ];
  test.each(invalidNames)("rejects %s as a failed Result without changing metadata", (_label, make) => {
    const doc = create(), before = doc[STORAGE_SNAPSHOT]();
    let result;
    expect.soft(() => {result = doc.setNameLang(make());}).not.toThrow();
    expect.soft(result?.ok).toBe(false);
    expect.soft(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  });
  test("a valid primitive name serializes and reloads", () => {
    const doc = create();
    expect(doc.setNameLang("valid.json", "FR").ok).toBe(true);
    const saved = JSON.parse(JSON.stringify(doc[STORAGE_SNAPSHOT]()));
    expect(saved.rtInfo.name).toBe("valid.json");
    expect(saved.lang).toBe("fr");
    expect(new RuneTree(saved)[STORAGE_SNAPSHOT]()).toEqual(saved);
  });
  test.each([["array", ["fr"]], ["boxed", new String("fr")], ["zero", 0], ["false", false],
    ["null", null], ["symbol", Symbol("fr")]])("rejects %s language without editing the name", (_label, lang) => {
    const doc = create(), before = doc[STORAGE_SNAPSHOT]();
    expect(doc.setNameLang("valid.json", lang).ok).toBe(false);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  });
  test("empty language preserves the existing language", () => {
    const doc = create();
    expect(doc.setNameLang("valid.json", "FR").ok).toBe(true);
    expect(doc.setNameLang("other.json", "").ok).toBe(true);
    expect(doc.lang).toBe("fr");
  });
});

describe("undeclared field writes", () => {

  test("single-field and batch edits reject extras without mutation", () => {
    const doc = create(), node = doc.data[0], before = doc[STORAGE_SNAPSHOT]();
    expect(node.setKey("unlisted", true).ok).toBe(false);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
    const batch = node.updateKeys({title: "Updated", unlisted: true});
    expect(batch.ok).toBe(false);
    expect(batch.error.context.rule).toBe("field.undeclared");
    expect(batch.error.context.args).toEqual({key: "unlisted"});
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  });
});
