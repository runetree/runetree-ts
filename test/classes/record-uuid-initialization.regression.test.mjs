// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {INTERNAL_CHILDREN} from "../../src/core/internal.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import Ajv from "ajv";
import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {RuneData, RuneTree, RUNETREE_SCHEMA, UUID, TIMESTAMP_MS_MAX,
  createInfoJD, createStubInfoJD} from "../../src/internal.ts";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import documentSchema from "../../src/schema/runetree-schema.json";

const now = Date.UTC(2030, 0, 1), old = now - 100_000;
beforeEach(() => {  vi.setSystemTime(now); });
const ajv = new Ajv({logger: false, coerceTypes: false, useDefaults: false, removeAdditional: false});
ajv.addSchema(descriptionSchema);
const schemaValid = ajv.compile(documentSchema);
const stub = name => ({...createStubInfoJD(name, true), created: old, modified: old + 1});
const record = (sdKey, sdId = 1) => ({stave: sdKey, rune: sdId, rtInfo: stub(sdKey)});
const input = (dataInfo = true) => ({
  $id: RUNETREE_SCHEMA, rtInfo: createInfoJD("uuid-test.rtj"),
  runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", rtInfo: createInfoJD("uuid_test_description"), fields: [], runes: [
    {id: 1, name: "folder", childIds: [2], dataInfo},
    {id: 2, name: "entry", parentIds: [1], dataInfo}
  ]}, data: []
});
const unwrap = result => { if (!result.ok) throw result.error; return result.value; };

function expectInitialized(info, name) {
  expect(info).toMatchObject({name, created: now, modified: now});
  expect(UUID.isDataId(info.uniqId)).toBe(true);
  expect(info.uniqId).not.toBe(UUID.GetEmpty(true));
}

function expectStable(doc) {
  const out = doc[STORAGE_SNAPSHOT]();
  expect(schemaValid(out)).toBe(true);
  vi.setSystemTime(now + 60_000);

  expect(new RuneTree(JSON.parse(JSON.stringify(out)))[STORAGE_SNAPSHOT]()).toEqual(out);
}

test.each([false, true])("root and nested supplied placeholders initialize only when tracked (dataInfo=%s)", dataInfo => {
  const value = input(dataInfo);
  value.data = [{...record("catalog"), branches: [record("entry_one", 2), record("entry_two", 2)]}];
  const before = structuredClone(value), doc = new RuneTree(value);
  const nodes = [doc.data[0], ...doc.data[0][INTERNAL_CHILDREN]];
  if (dataInfo) {
    for (const node of nodes) expectInitialized(node.rtInfo, node.stave);
    expect(new Set(nodes.map(node => node.rtInfo.uniqId)).size).toBe(3);
  } else {
    for (const node of nodes) expect(node.rtInfo).toBeUndefined();
    const exported = doc[STORAGE_SNAPSHOT]().data[0];
    expect(exported).not.toHaveProperty("rtInfo");
    for (const branch of exported.branches) expect(branch).not.toHaveProperty("rtInfo");
  }
  expect(value).toEqual(before);
  expectStable(doc);
});

test.each([false, true])("direct RuneData construction initializes a detached copy only when tracked (dataInfo=%s)", dataInfo => {
  const doc = new RuneTree(input(dataInfo)), value = record("standalone"), before = structuredClone(value);
  const node = new RuneData(value, doc.runeSet.getRune(1));
  if (dataInfo) expectInitialized(node.rtInfo, "standalone");
  else expect(node.rtInfo).toBeUndefined();
  expect(value).toEqual(before);
  vi.setSystemTime(now + 60_000);
  expect(new RuneData(node[STORAGE_SNAPSHOT](true), doc.runeSet.getRune(1))[STORAGE_SNAPSHOT](true)).toEqual(node[STORAGE_SNAPSHOT](true));
});

test.each([false, true])("valid non-nil metadata is preserved exactly when tracked and dropped otherwise (dataInfo=%s)", dataInfo => {
  const value = input(dataInfo), info = {...createInfoJD("catalog", true), created: old, modified: old - 1};
  value.data = [{rune: 1, stave: "catalog", rtInfo: info}];
  const doc = new RuneTree(value);
  expect(doc.data[0].rtInfo).toEqual(dataInfo ? info : undefined);
  if (!dataInfo) expect(doc[STORAGE_SNAPSHOT]().data[0]).not.toHaveProperty("rtInfo");
  expectStable(doc);
});

test.each(["document root", "document child", "node child"])("%s insertion initializes without modifying input", mode => {
  const value = input(); value.data = [{rune: 1, stave: "catalog"}];
  const doc = new RuneTree(value), candidate = mode === "document root" ? record("another_root") : record("entry_one", 2);
  const before = structuredClone(candidate);
  if (mode === "node child") unwrap(doc.data[0].addBranch(candidate));
  else unwrap(doc.addBranch("/" + (mode === "document root" ? "" : "catalog"), candidate));
  const node = unwrap(doc.getBranch("/" + (mode === "document root" ? "another_root" : "catalog/entry_one")));
  expectInitialized(node.rtInfo, candidate.stave);
  expect(candidate).toEqual(before);
  expectStable(doc);
});

class Document extends RuneTree {
  factory;
  createDataNode(...args) { return this.factory ? this.factory(...args) : super.createDataNode(...args); }
  prepareRoot(value) { return this.prepareAddRoot(value); }
  commit(plan) { return this.commitPreparedMutation(plan); }
}

test("prepared insertion captures initialized metadata and commit never regenerates it", () => {
  const doc = new Document(input()), candidate = record("catalog");
  const plan = unwrap(doc.prepareRoot(candidate));
  expectInitialized(plan.after.rtInfo, "catalog");
  const captured = structuredClone(plan.after);
  vi.setSystemTime(now + 60_000);
  unwrap(doc.commit(plan));
  expect(doc[STORAGE_SNAPSHOT]().data[0]).toEqual(captured);
  expect(candidate.rtInfo.uniqId).toBe(UUID.GetEmpty(true));
  expectStable(doc);
});

test.each(["uniqId", "created", "modified"])("factory cannot alter initialized %s supplied from a placeholder", key => {
  const doc = new Document(input()), candidate = record("catalog"), before = doc[STORAGE_SNAPSHOT]();
  doc.factory = (data, entity, parent) => new RuneData({...data, rtInfo: {...data.rtInfo,
    [key]: key === "uniqId" ? UUID.GetCompact() : now + 1}}, entity, parent);
  expect(doc.addBranch("/", candidate).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(candidate.rtInfo.uniqId).toBe(UUID.GetEmpty(true));
});

test.each([-TIMESTAMP_MS_MAX - 1, old + 0.5, TIMESTAMP_MS_MAX + 1])("invalid placeholder timestamp %s is not repaired", timestamp => {
  const value = input(), candidate = record("catalog"); candidate.rtInfo.created = timestamp;
  value.data = [candidate];
  expect(() => new RuneTree(value)).toThrow();
  const doc = new RuneTree(input()), before = doc[STORAGE_SNAPSHOT]();
  expect(doc.addBranch("/", candidate).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});
