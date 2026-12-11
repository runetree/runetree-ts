// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, expect, test} from "vitest";
import {RuneTree} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

const createDocument = () => new RuneTree(structuredClone(fixture));

test("root insertion preserves the supplied subtree", () => {
  const doc = createDocument();
  const input = structuredClone(fixture.data[0]);
  input.stave = "another_root";
  expect(doc.addBranch("/", input).unwrap()).toBe(doc.getBranch("/" + input.stave).unwrap());
  expect(doc.getBranch("/" + input.stave).value[STORAGE_SNAPSHOT](true)).toEqual(input);
});

test("root insertion rejects duplicate keys without mutation", () => {
  const doc = createDocument();
  const before = doc[STORAGE_SNAPSHOT]();
  expect.soft(doc.addBranch("/", structuredClone(fixture.data[0])).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test("setNameLang commits the requested valid name", () => {
  const doc = createDocument();
  expect(doc.setNameLang("renamed.json")).toEqual({ok: true, value: true});
  expect(doc.rtInfo.name).toBe("renamed.json");
});

test("setNameLang failure preserves language and metadata", () => {
  const doc = createDocument();
  const before = doc[STORAGE_SNAPSHOT]();
  expect(doc.setNameLang("", "fr").ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test.each([null, undefined])("updateBranch returns a failure for %s input", input => {
  const doc = createDocument();
  const root = doc.getBranch("/home").value;
  expect(root.updateBranch("home_page1", input).ok).toBe(false);
});

test("removed nodes no longer retain their former parent", () => {
  const doc = createDocument();
  const root = doc.getBranch("/home").value;
  const removed = root.deleteBranch("home_page1");
  expect(removed.ok).toBe(true);
  expect(removed.value.parent).toBeNull();
});

test.each([null, undefined])("addChild returns a failure for %s input", input => {
  const doc = createDocument();
  expect(doc.addBranch("/", input).ok).toBe(false);
  expect(doc.getBranch("/home").value.addBranch(input).ok).toBe(false);
});

test("root deletion accepts the same leading slash as lookup", () => {
  const doc = createDocument();
  expect(doc.getBranch("/home").ok).toBe(true);
  expect(doc.deleteBranch("/home").ok).toBe(true);
  expect(doc.getRootStaves()).toEqual([]);
});

test("construction rejects two roots of a ONE_NONE entity", () => {
  const input = structuredClone(fixture);
  Object.assign(input.runeSet.runes[0], {minCount: 0, maxCount: 1, childKeys: "named"});
  input.data.push({...structuredClone(input.data[0]), stave: "another_root"});
  expect(() => new RuneTree(input)).toThrow();
});

test("root insertion rejects a second ONE_NONE root without mutation", () => {
  const input = structuredClone(fixture);
  Object.assign(input.runeSet.runes[0], {minCount: 0, maxCount: 1, childKeys: "named"});
  const doc = new RuneTree(input);
  const before = doc[STORAGE_SNAPSHOT]();
  const candidate = {...structuredClone(input.data[0]), stave: "another_root"};

  expect(doc.addBranch("/", candidate).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test("root insertion rejects an invalid descendant without mutation", () => {
  const doc = createDocument();
  const before = doc[STORAGE_SNAPSHOT]();
  const candidate = structuredClone(fixture.data[0]);
  candidate.stave = "another_root";
  candidate.branches[0].branches[0].title = 42;

  expect(doc.addBranch("/", candidate).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});
