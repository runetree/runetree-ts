// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {INTERNAL_CHILDREN} from "../../src/core/internal.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, expect, test} from "vitest";
import {RuneTree} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

function createDocument() {
  const input = structuredClone(fixture);
  input.runeSet.fields.push({id: 4, key: "labels", type: "ary-str"},
    {id: 5, key: "settings", type: "obj-str"});
  input.runeSet.runes[0].fields.push(4, 5);
  input.runeSet.runes[0].dataInfo = true;
  input.data[0].labels = ["original"];
  input.data[0].settings = {theme: "original"};
  return new RuneTree(input);
}

test("child and root array views preserve runtime identities without exposing collection edits", () => {
  const doc = createDocument(), root = doc.data[0], before = doc[STORAGE_SNAPSHOT]();
  const view = root[INTERNAL_CHILDREN], first = view[0];
  expect(root.getBranch(first.stave).value).toBe(first);
  view.splice(0, 1);
  view.push({rune: 999, stave: "invalid"});
  doc.data.splice(0, 1);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(root.getBranch(first.stave).value).toBe(first);
});

test("object and array key reads and data snapshots cannot mutate stored values", () => {
  const root = createDocument().data[0], before = root[STORAGE_SNAPSHOT](true);
  root.getKey("labels").value.push(42);
  root.getKey("settings").value.theme = 42;
  const snapshot = root.data;
  snapshot.labels.push(42);
  snapshot.settings.theme = 42;
  expect(root[STORAGE_SNAPSHOT](true)).toEqual(before);
  expect(root.isValid()).toBe(true);
});

test("node metadata reads are independent snapshots", () => {
  const root = createDocument().data[0], before = root[STORAGE_SNAPSHOT](true);
  const metadata = root.rtInfo;
  metadata.name = "changed";
  metadata.modified = 0;
  expect(root[STORAGE_SNAPSHOT](true)).toEqual(before);
});

test.each([
  ["labels", ["original"], value => value.push(42)],
  ["settings", {theme: "original"}, value => { value.theme = 42; }]
])("setKey owns its stored %s value independently of the caller", (key, value, mutate) => {
  const doc = createDocument(), root = doc.data[0];
  expect(root.setKey(key, value)).toEqual({ok: true, value: true});
  const before = doc[STORAGE_SNAPSHOT]();
  mutate(value);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(root.isValid()).toBe(true);
});
