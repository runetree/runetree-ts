import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, describe, expect, test} from "vitest";
import {Rune, RuneData} from "../../src/internal.ts";
import {RuneTreeErrorCode, RuneTreeError} from "../../src/util/error.ts";
import fixture from "../json/rtj/test-file-a.json";
import {createDataFixture} from "../data.fixture.mjs";

describe("RuneData field editing and serialization", () => {
  let record;

  beforeEach(() => {

    record = createDataFixture();
  });


  test("updates a declared field without changing the source fixture", () => {
    expect(record.setKey("title", "Updated home")).toEqual({ok: true, value: true});
    expect(record.getKey("title")).toEqual({ok: true, value: "Updated home"});
    expect(record.isValid()).toBe(true);
    expect(fixture.data[0].title).toBe("Home");
  });

  test("rejects invalid values and preserves the previous value", () => {
    expect(record.setKey("title", 42)).toEqual({ok: false, error: expect.objectContaining({
      name: "RuneTreeError", code: "operation_failed", context: expect.objectContaining({rule: "field.value.invalid", args: {key: "title", type: "str"}})
    })});
    expect(record.getKey("title")).toEqual({ok: true, value: "Home"});
    expect(record.setKey("unknownField", "value")).toEqual({ok: false, error: expect.objectContaining({
      name: "RuneTreeError", code: "missing_reference", context: expect.objectContaining({rule: "field.undeclared", args: {key: "unknownField"}})
    })});
    expect(record[STORAGE_SNAPSHOT]()).not.toHaveProperty("unknownField");
  });

  test("prevents deleting required fields but permits removing optional fields", () => {
    expect(record.deleteKey("title")).toEqual({ok: false, error: expect.objectContaining({
      name: "RuneTreeError", code: "required_value", context: expect.objectContaining({rule: "field.required.remove", args: {key: "title"}})
    })});
    expect(record.setKey("htmlText", "Optional content")).toEqual({ok: true, value: true});
    expect(record.deleteKey("htmlText")).toEqual({ok: true, value: true});
    expect(record.getKey("htmlText")).toEqual({ok: true, value: undefined});
    expect(record.getKey("title")).toEqual({ok: true, value: "Home"});
  });

  test("exports children only when requested and isolates exported records", () => {
    expect(record[STORAGE_SNAPSHOT]()).not.toHaveProperty("branches");
    const exported = record[STORAGE_SNAPSHOT](true);
    expect(exported.branches).toHaveLength(3);
    exported.branches[0].title = "Changed copy";
    expect(record.branches[0].getKey("title")).toEqual({ok: true, value: "Home Page 1"});
    expect(JSON.parse(JSON.stringify(record))).toEqual(record.toRTJ(true));
  });

  test("finds the requested child when siblings share the same entity type", () => {
    expect(record.getBranch("home_page1")).toEqual({ok: true, value: expect.objectContaining({stave: "home_page1"})});
    expect(record.getBranch("home_page2")).toEqual({ok: true, value: expect.objectContaining({stave: "home_page2"})});
    expect(record.getBranch("home_page3")).toEqual({ok: true, value: expect.objectContaining({stave: "home_page3"})});
  });

  test.each(["unknownField", undefined, {}])("rejects undeclared key %s without mutation", key => {
    const before = record[STORAGE_SNAPSHOT]();
    for (const [operation, result] of [
      ["getKey", record.getKey(key)], ["setKey", record.setKey(key, "value")], ["delKey", record.deleteKey(key)]
    ]) {
      expect(result.ok).toBe(false);
      expect(result.error).toBeInstanceOf(RuneTreeError);
      expect(result.error.code).toBe(RuneTreeErrorCode.MISSING_REFERENCE);
      expect(result.error.context).toMatchObject({operation: `RuneData.${operation}`, stave: "home", runeId: record.runeId, path: operation === "getKey" ? [key] : [record.path]});
    }
    expect(record[STORAGE_SNAPSHOT]()).toEqual(before);
  });

  test("removing an absent optional field succeeds without reporting a change", () => {
    record.deleteKey("htmlText");
    expect(record.deleteKey("htmlText")).toEqual({ok: true, value: false});
    expect(record.setKey("htmlText", undefined)).toEqual({ok: true, value: false});
    expect(record.getKey("htmlText")).toEqual({ok: true, value: undefined});
    const result = record.setKey("title", undefined);
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.REQUIRED_VALUE);
    expect(record.getKey("title").value).toBe("Home");
  });

  test("removal returns the requested child and reindexes remaining siblings", () => {
    const child = record.branches.find(child => child.stave === "home_page2");
    expect(record.deleteBranch("home_page2")).toEqual({ok: true, value: child});
    expect(record.getBranchStaves()).toEqual(["home_page1", "home_page3"]);
    expect(record.getBranch(1).value.stave).toBe("home_page3");
    const before = record[STORAGE_SNAPSHOT](true);
    for (const result of [record.getBranch("home_page2"), record.deleteBranch("home_page2"), record.getBranch(-1), record.getBranch(0.5)]) {
      expect(result.ok).toBe(false);
      expect(result.error.code).toBe(RuneTreeErrorCode.MISSING_REFERENCE);
    }
    expect(record[STORAGE_SNAPSHOT](true)).toEqual(before);
  });
});

describe("RuneData validator boundaries", () => {
  test.each(["input", "isValue"])("captures %s failures and preserves stored data", hook => {
    // A minimal entity isolates callback handling from description construction.
    const validator = {input: value => value, isValue: () => true, output: value => value};
    const entity = {
      rune: 2, fieldRefs: {title: { validator}}, assertData: () => true,
      runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", }
    };
    const record = new RuneData({rune: 2, stave: "sample", title: "original"}, new OverrideEntity(entity));
    const cause = new TypeError("callback failure");
    validator[hook] = () => { throw cause; };
    const result = hook === "output" ? record.getKey("title") : record.setKey("title", "replacement");
    expect(result.ok).toBe(false);
    expect(result.error).toBeInstanceOf(RuneTreeError);
    expect(result.error.code).toBe(RuneTreeErrorCode.OPERATION_FAILED);
    expect(result.error.cause).toBe(cause);
    expect(result.error.context.path).toEqual(hook === "output" ? ["title"] : ["/sample"]);
    expect(record.data.title).toBe("original");
  });
});

class OverrideEntity extends Rune {
  constructor(spec) { super({id: spec.rune, name: "test_entity", fields: []}); this.spec = spec; }
  get fieldRefs() { return this.spec.fieldRefs; }
  get runeSet() { return this.spec.runeSet; }
  assertData() { return true; }
}
