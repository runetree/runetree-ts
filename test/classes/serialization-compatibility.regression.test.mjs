// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, expect, test, vi} from "vitest";
import {RuneTree, isRuneStoreValue} from "../../src/internal.ts";
import {customDocument} from "../custom.fixture.mjs";


const unsupported = [
  ["boxed NaN", () => new Number(NaN)],
  ["boxed string", () => new String("text")],
  ["typed array", () => new Uint8Array([1, 2])],
  ["date", () => new Date(1700000000000)],
  ["class instance", () => new class { value = 1; }()],
  ["custom toJSON", () => ({value: 1, toJSON() { return null; }})],
  ["hidden property", () => Object.defineProperty({value: 1}, "hidden", {value: 2})],
  ["symbol key", () => ({value: 1, [Symbol("hidden")]: 2})]
];

test.each(unsupported)("storage validator rejects %s", (_name, makeValue) => {
  expect(isRuneStoreValue(makeValue())).toBe(false);
});

test.each(unsupported)("setKey rejects %s without losing populated data", (_name, makeValue) => {
  const doc = customDocument(), root = doc.data[0];
  root.setKey("custom_value", {entry: "preserve"});
  const before = doc[STORAGE_SNAPSHOT]();
  expect.soft(root.setKey("custom_value", makeValue()).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test.each(["readable", "throwing"])("%s accessor is rejected without invocation", mode => {
  const getter = vi.fn(() => {
    if (mode === "throwing") throw new Error("getter executed");
    return "value";
  });
  const value = Object.defineProperty({}, "entry", {enumerable: true, get: getter});
  const doc = customDocument(), before = doc[STORAGE_SNAPSHOT]();
  expect(isRuneStoreValue(value)).toBe(false);
  expect(doc.data[0].setKey("custom_value", value).ok).toBe(false);
  expect(getter).not.toHaveBeenCalled();
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test("revoked proxies return rejection rather than escaping as exceptions", () => {
  const {proxy, revoke} = Proxy.revocable({}, {});
  revoke();
  expect(isRuneStoreValue(proxy)).toBe(false);
  expect(customDocument().data[0].setKey("custom_value", proxy).ok).toBe(false);
});

test.each([
  ["object", () => ({entry: "two"}), "obj-str"],
  ["dense array", () => [1, 2], "ary-num"],
])("valid %s survives storage, serialization, and reconstruction", (_name, makeValue, type) => {
  const doc = customDocument(type), value = makeValue();
  expect(doc.data[0].setKey("custom_value", value).ok).toBe(true);
  const serialized = JSON.parse(JSON.stringify(doc[STORAGE_SNAPSHOT]()));
  expect(serialized.data[0].custom_value).toEqual(value);
  expect(new RuneTree(serialized)[STORAGE_SNAPSHOT]()).toEqual(serialized);
});

test("typed arrays must be converted by the consumer before the Item input boundary", () => {
  const doc = customDocument("ary-num");
  expect(doc.data[0].setKey("custom_value", new Uint8Array([1, 2])).ok).toBe(false);
  expect(doc.data[0].setKey("custom_value", Array.from(new Uint8Array([1, 2]))).ok).toBe(true);
  expect(doc.data[0].data.custom_value).toEqual([1, 2]);
});
