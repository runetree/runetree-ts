// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {RuneTree, tryCreateRuneTree, tryCreateRuneSet, tryCreatePortableRuneTree, tryParsePortableRuneTree,
  tryValidatePortableRuneTree, createInfoJD} from "../../src/index.ts";
import {canonicalRuneSet} from "../fixtures/canonical-rune-set.mjs";
import {isInfo} from "../../src/core/validators.ts";
import {RUNE_SET_SCHEMA} from "../../src/core/statics.ts";

// Record rtInfo.name must equal its stave, so it follows the stave rule (2-64 characters).
// Documents use display labels; RuneSet identifiers keep their 4-character floor.
const tracked = () => canonicalRuneSet("tracked_set", [
  {id: 2, key: "title", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}}
], [
  {id: 1, name: "entry", parentIds: [2], fields: [2], dataInfo: true},
  {id: 2, name: "folder", fields: [2], childIds: [1], dataInfo: true}
]);
const unwrap = (result) => { if (!result.ok) throw result.error; return result.value; };

test.each(["ab", "abc", "abcd"])("tracked records with stave %j export and reload through every loader", (stave) => {
  const tree = new RuneTree(tracked());
  unwrap(tree.addBranch("/", {rune: "folder", stave, title: "Root"}));
  unwrap(tree.addBranch(`/${stave}`, {rune: "entry", stave: "e1", title: "Child"}));
  const saved = tree.toRTJ(), text = JSON.stringify(saved), info = saved.data[0].rtInfo;
  expect(info.name).toBe(stave);
  expect(saved.data[0].branches[0].rtInfo.name).toBe("e1");

  for (const loaded of [
    tryCreatePortableRuneTree(structuredClone(saved)),
    tryParsePortableRuneTree(text),
    tryCreateRuneTree(structuredClone(saved)),
  ]) {
    const doc = unwrap(loaded);
    expect(doc.data[0].rtInfo).toEqual(info);
    expect(doc.toRTJ()).toEqual(saved);
  }
  expect(new RuneTree(structuredClone(saved)).toRTJ()).toEqual(saved);
  expect(unwrap(tryValidatePortableRuneTree(text)).data[0].rtInfo).toEqual(info);
});

test("renaming a tracked record to a two-character stave keeps reloadable metadata", () => {
  const tree = new RuneTree(tracked());
  unwrap(tree.addBranch("/", {rune: "folder", stave: "folder_one", title: "Root"}));
  unwrap(tree.renameBranch("/folder_one", "f1"));
  const saved = tree.toRTJ();
  expect(saved.data[0].rtInfo.name).toBe("f1");
  expect(unwrap(tryCreatePortableRuneTree(saved)).data[0].rtInfo.name).toBe("f1");
});

test("record metadata names must still be valid staves that match the record", () => {
  const tree = new RuneTree(tracked());
  for (const name of ["a", "1ab", "ab-", "constructor"]) {
    const record = {rune: "folder", stave: "ab", title: "Root", rtInfo: {...createInfoJD("ab", true), name}};
    expect(tree.addBranch("/", record).ok).toBe(false);
  }
  const mismatched = {rune: "folder", stave: "ab", title: "Root", rtInfo: createInfoJD("cd", true)};
  expect(tree.addBranch("/", mismatched).ok).toBe(false);

  const saved = new RuneTree(tracked()), value = saved.toRTJ();
  value.data = [{rune: 1, stave: "ab", title: "Root", rtInfo: {...createInfoJD("ab", true), name: "a"}}];
  expect(tryCreatePortableRuneTree(value).ok).toBe(false);
});

test("generic metadata names are display labels; compact names remain staves", () => {
  const record = createInfoJD("ab", true), plain = {...createInfoJD("abcd"), name: "ab"};
  expect(isInfo(record, true)).toBe(true);
  expect(isInfo({...createInfoJD("abcd"), name: "abc"})).toBe(true);
  expect(isInfo(plain)).toBe(true);
  expect(isInfo({...plain, name: ""})).toBe(false);
  expect(isInfo({...createInfoJD("abcd"), name: "abcd"})).toBe(true);
});

test("RuneSet names keep the 4-character minimum", () => {
  const definition = (name) => ({$id: RUNE_SET_SCHEMA, rtInfo: createInfoJD(name),
    fields: [{id: 2, key: "title", type: "str"}], runes: [{id: 1, name: "entry", fields: [2], parentIds: [0]}]});
  expect(tryCreateRuneSet(definition("abc")).ok).toBe(false);
  expect(tryCreateRuneSet(definition("abcd")).ok).toBe(true);
});

test("document names accept display labels without filename restrictions", () => {
  const saved = new RuneTree(tracked()).toRTJ();
  for (const name of ["a", "ab", "abc", "abcd", "CON", "folder/name", "Reading list 📚"]) {
    const value = structuredClone(saved);
    value.rtInfo.name = name;
    expect(tryCreatePortableRuneTree(value).ok).toBe(true);
  }
  const value = structuredClone(saved);
  value.rtInfo.name = "a.rtj";
  expect(tryCreatePortableRuneTree(value).ok).toBe(true);
});
