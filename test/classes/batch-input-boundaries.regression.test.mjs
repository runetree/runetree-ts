// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, describe, expect, test, vi} from "vitest";
import {RuneFieldType, RuneTree, RuneData, RuneTreeError} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

const delivered = [];
class BoundaryNode extends RuneData {
  executeMutation(operation, prepare) {
    const result = super.executeMutation(operation, prepare);
    delivered.push({operation, result});
    return result;
  }
  preparePatch(patch) { return this.prepareUpdateKeys(patch); }
  prepareChildPatch(childRef, patch) { return this.prepareUpdateBranch(childRef, patch); }
  commit(plan) { return this.commitPreparedMutation(plan); }
}
class BoundaryDocument extends RuneTree {
  createDataNode(data, entity, parent) { return new BoundaryNode(data, entity, parent); }
}
beforeEach(() => {

  delivered.length = 0;
  vi.setSystemTime(Date.parse("2026-10-09T12:00:00Z"));
});

function create(fieldType) {
  const value = structuredClone(fixture);
  if (fieldType) {
    const field = value.runeSet.fields[1];
    field.type = fieldType;
    if (field.constraint && (fieldType.startsWith("obj-") || fieldType.startsWith("ary-"))) {
      delete field.constraint.maxLength;
      delete field.constraint.minLength;
      if (Object.keys(field.constraint).length === 0) {
        delete field.constraint;
      }
    }
  }
  value.runeSet.runes.forEach(entity => { entity.dataInfo = true; });
  return new BoundaryDocument(value);
}
const parentPath = "home/home_page1";
const target = doc => doc.getBranch(`/${parentPath}/article1`).value;
const entries = [
  ["updateKeys", (doc, patch, overwrite) => target(doc).updateKeys(patch, overwrite)],
  ["node updateBranch", (doc, patch, overwrite) => doc.getBranch("/" + parentPath).value.updateBranch("article1", patch, overwrite)],
  ["document updateBranch", (doc, patch, overwrite) => doc.updateBranch(`/${parentPath}/article1`, patch, overwrite)]
];

function expectFailure(doc, edit) {
  const before = doc[STORAGE_SNAPSHOT]();
  vi.advanceTimersByTime(1000);
  let result, thrown;
  try { result = edit(); } catch (error) { thrown = error; }
  // Check atomicity even if an exception incorrectly escaped the boundary.
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(thrown, "Mutation must return a failed Result instead of throwing").toBeUndefined();
  expect(result.ok).toBe(false);
  expect(result.error).toBeInstanceOf(RuneTreeError);
  expect(result.error.context.operation).toMatch(/updateKeys|updateChild/);
  expect(delivered).toHaveLength(1);
  expect(delivered[0].result).toBe(result);
  return result;
}

for (const [name, edit] of entries) {
  describe(`${name} malformed input boundary`, () => {
    test.each([[false, null], [false, undefined], [true, null], [true, undefined]])(
      "nil input returns failure with overwrite %s, input %s", (overwrite, patch) => {
        const doc = create();
        expectFailure(doc, () => edit(doc, patch, overwrite));
    });

    test.each([[false, "key"], [false, "id"], [true, "key"], [true, "id"]])(
      "throwing identity accessor returns failure with overwrite %s, key %s", (overwrite, key) => {
        const doc = create(), cause = new Error(`${key} getter failed`);
        const patch = {stave: "article1", rune: 3, title: "Replacement"};
        Object.defineProperty(patch, key, {enumerable: true, get() { throw cause; }});
        delivered.length = 0;
        const result = expectFailure(doc, () => edit(doc, patch, overwrite));
        expect(result.error.cause).toBe(cause);
    });

    test.each([false, true])("revoked proxies return failures with overwrite %s", overwrite => {
      const doc = create(), {proxy, revoke} = Proxy.revocable({}, {});
      revoke();
      expectFailure(doc, () => edit(doc, proxy, overwrite));
    });

    test.each([false, true])("uncloneable field values already return failures with overwrite %s", overwrite => {
      const doc = create(), patch = {stave: "article1", rune: 3, title: () => "Invalid"};
      expectFailure(doc, () => edit(doc, patch, overwrite));
    });

    test.each([false, true])("throwing field accessors already return failures with overwrite %s", overwrite => {
      const doc = create(), cause = new Error("title getter failed");
      const patch = {stave: "article1", rune: 3, get title() { throw cause; }};
      const result = expectFailure(doc, () => edit(doc, patch, overwrite));
      expect(result.error.cause).toBe(cause);
    });

    test.each([false, true])("identity and field getters are evaluated once with overwrite %s", overwrite => {
      const doc = create(), reads = {stave: 0, rune: 0, title: 0};
      const patch = {
        get stave() { return ++reads.stave === 1 ? "article1" : "wrong_key"; },
        get rune() { return ++reads.rune === 1 ? 3 : 999; },
        get title() { return ++reads.title === 1 ? "Snapshot title" : 42; }
      };
      expect(edit(doc, patch, overwrite).ok).toBe(true);
      expect(reads).toEqual({stave: 1, rune: 1, title: 1});
      expect(target(doc).data.title).toBe("Snapshot title");
      expect(delivered).toHaveLength(1);
    });

    test("getter output undefined removes an optional field", () => {
      const doc = create();
      target(doc).setKey("htmlText", "Optional");
      delivered.length = 0;
      let reads = 0;
      const patch = {stave: "article1", rune: 3, get htmlText() { reads++; return undefined; }};
      expect(edit(doc, patch, false).ok).toBe(true);
      expect(reads).toBe(1);
      expect(target(doc).data).not.toHaveProperty("htmlText");
    });

    test.each([false, true])("a class with matching identity is rejected with overwrite %s", overwrite => {
      const doc = create();
      const patch = new class { stave = "article1"; rune = 3; title = "Replacement"; }();
      expectFailure(doc, () => edit(doc, patch, overwrite));
    });
  });
}

describe("plain-object batch-container policy", () => {
  const malformed = [
    ["number", () => 42], ["boolean", () => false], ["string", () => "Replacement"],
    ["array", () => []], ["Date", () => new Date()],
    ["boxed string", () => new String("Replacement")],
    ["function with a field", () => Object.assign(() => {}, {title: "Replacement"})],
    ["array with a field", () => Object.assign([], {title: "Replacement"})],
    ["class instance", () => new class { title = "Replacement"; }()]
  ];
  for (const [name, make] of malformed) {
    test.each([false, true])(`rejects ${name} with overwrite %s`, overwrite => {
      const doc = create();
      expectFailure(doc, () => target(doc).updateKeys(make(), overwrite));
    });
  }
});

test("a proxy descriptor failure is caught before mutation", () => {
  const doc = create(), cause = new Error("descriptor trap failed");
  const patch = new Proxy({title: "Replacement"}, {
    getOwnPropertyDescriptor() { throw cause; }
  });
  const result = expectFailure(doc, () => target(doc).updateKeys(patch));
  expect(result.error.cause).toBe(cause);
});

test("failed malformed preparation preserves an existing valid plan", () => {
  const doc = create(), node = target(doc), pending = node.preparePatch({title: "Pending"}).value;
  const before = doc[STORAGE_SNAPSHOT]();
  let result, thrown;
  try { result = node.preparePatch(null); } catch (error) { thrown = error; }
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  expect(node.commit(pending).ok).toBe(true);
  expect(node.data.title).toBe("Pending");
  expect(thrown).toBeUndefined();
  expect(result.ok).toBe(false);
});

test("ordinary patches, empty patches, and undefined field deletion remain supported", () => {
  const doc = create(), node = target(doc);
  expect(node.updateKeys({title: "Replacement", htmlText: "Optional"}).ok).toBe(true);
  expect(node.updateKeys({}).ok).toBe(true);
  expect(node.updateKeys({htmlText: undefined}).ok).toBe(true);
  expect(node.data.title).toBe("Replacement");
  expect(node.data).not.toHaveProperty("htmlText");
});

test("unknown fields fail the batch and leave the record unchanged", () => {
  const doc = create(), node = target(doc), before = doc[STORAGE_SNAPSHOT]();
  const result = node.updateKeys({title: "Replacement", unknown: "Ignored"});
  expect(result.ok).toBe(false);
  expect(result.error.context.rule).toBe("field.undeclared");
  expect(result.error.context.args).toEqual({key: "unknown"});
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test("a null-prototype record remains a usable patch", () => {
  const doc = create(), patch = Object.assign(Object.create(null), {title: "Replacement"});
  expect(target(doc).updateKeys(patch).ok).toBe(true);
  expect(target(doc).data.title).toBe("Replacement");
});

test.each([RuneFieldType.STRING_RECORD, RuneFieldType.STRING_ARRAY])("prepared getter output is detached for type %s", fieldType => {
  const doc = create(fieldType), node = target(doc), before = doc[STORAGE_SNAPSHOT]();
  const payload = fieldType === RuneFieldType.STRING_RECORD ? {text: "Captured"} : ["Captured"];
  let reads = 0;
  const patch = {get htmlText() { reads++; return payload; }};
  const prepared = node.preparePatch(patch);
  expect(prepared.ok).toBe(true);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  if (Array.isArray(payload)) payload[0] = "Changed by caller";
  else payload.text = "Changed by caller";
  expect(node.commit(prepared.value).ok).toBe(true);
  expect(reads).toBe(1);
  expect(node.data.htmlText).toEqual(fieldType === RuneFieldType.STRING_RECORD ? {text: "Captured"} : ["Captured"]);
});

test("nested getters are evaluated once and replaced with detached data", () => {
  const doc = create(RuneFieldType.STRING_RECORD), node = target(doc);
  let reads = 0, backing = "Captured";
  const prepared = node.preparePatch({htmlText: {get text() { reads++; return backing; }}});
  expect(prepared.ok).toBe(true);
  backing = "Changed";
  expect(node.commit(prepared.value).ok).toBe(true);
  expect(reads).toBe(1);
  expect(node.data.htmlText).toEqual({text: "Captured"});
});

test("delegated preparation snapshots getters before lookup and preserves detached output", () => {
  const doc = create(RuneFieldType.STRING_RECORD), parent = doc.getBranch("/" + parentPath).value;
  const payload = {text: "Captured"}, reads = {stave: 0, rune: 0, htmlText: 0};
  const before = doc[STORAGE_SNAPSHOT]();
  const prepared = parent.prepareChildPatch("article1", {
    get stave() { reads.stave++; return "article1"; },
    get rune() { reads.rune++; return 3; },
    get htmlText() { reads.htmlText++; return payload; }
  });
  expect(prepared.ok).toBe(true);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  payload.text = "Changed";
  expect(parent.commit(prepared.value).ok).toBe(true);
  expect(reads).toEqual({stave: 1, rune: 1, htmlText: 1});
  expect(target(doc).data.htmlText).toEqual({text: "Captured"});
});

test("only own enumerable string fields are snapshotted", () => {
  const doc = create(), patch = {title: "Replacement"};
  Object.defineProperty(patch, "hidden", {get() { throw new Error("Do not evaluate"); }});
  Object.defineProperty(patch, Symbol("hidden"), {enumerable: true, get() { throw new Error("Do not evaluate"); }});
  expect(target(doc).updateKeys(patch).ok).toBe(true);
});

test("an unknown enumerable getter is snapshotted once and then rejected", () => {
  const doc = create(), before = doc[STORAGE_SNAPSHOT]();
  let reads = 0;
  const result = target(doc).updateKeys({title: "Replacement", get unknown() { reads++; return "Ignored"; }});
  expect(result.ok).toBe(false);
  expect(result.error.context.rule).toBe("field.undeclared");
  expect(reads).toBe(1);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test("throwing prototype inspection returns a contextual failure with its cause", () => {
  const doc = create(), cause = new Error("prototype trap failed");
  const patch = new Proxy({}, {getPrototypeOf() { throw cause; }});
  expect(expectFailure(doc, () => target(doc).updateKeys(patch)).error.cause).toBe(cause);
});
