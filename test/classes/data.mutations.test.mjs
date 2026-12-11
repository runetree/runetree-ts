import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, describe, expect, test} from "vitest";
import {Rune, RuneData} from "../../src/internal.ts";
import {RuneTreeErrorCode} from "../../src/util/error.ts";
import {createDataFixture} from "../data.fixture.mjs";

let record;
beforeEach(() => {

  record = createDataFixture();
});

describe("RuneData updateKeys contract", () => {
  test("partial updates apply incoming values and preserve omitted keys", () => {
    record.setKey("htmlText", "keep");
    expect(record.updateKeys({title: "Updated"})).toEqual({ok: true, value: true});
    expect(record.getKey("title").value).toBe("Updated");
    expect(record.getKey("htmlText").value).toBe("keep");
  });

  test("rejects an invalid patch atomically", () => {
    const before = record[STORAGE_SNAPSHOT](true);
    expect(record.updateKeys({title: 42, htmlText: "new"}).ok).toBe(false);
    expect(record[STORAGE_SNAPSHOT](true)).toEqual(before);
  });

  test("partial updates can remove an optional field", () => {
    record.setKey("htmlText", "remove");
    expect(record.updateKeys({htmlText: undefined}).ok).toBe(true);
    expect(record.data).not.toHaveProperty("htmlText");
  });

  test("overwrite removes omitted optional values while retaining identity", () => {
    record.setKey("htmlText", "remove");
    expect(record.updateKeys({title: "Replacement"}, true).ok).toBe(true);
    expect(record[STORAGE_SNAPSHOT]()).toEqual({stave: "home", rune: 1, title: "Replacement"});
  });

  test("overwrite rejects undeclared fields without mutation", () => {
    const before = record[STORAGE_SNAPSHOT](true);
    const result = record.updateKeys({title: "Replacement", htmlText: "text", extra: 123}, true);
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.MISSING_REFERENCE);
    expect(result.error.context.rule).toBe("field.undeclared");
    expect(result.error.context.args).toEqual({key: "extra"});
    expect(record[STORAGE_SNAPSHOT](true)).toEqual(before);
  });

  test.each([{stave: "other"}, {rune: 2}, {stave: "home", rune: 0}])(
    "rejects mismatched supplied identity %j without mutation", identity => {
      const before = record[STORAGE_SNAPSHOT](true);
      expect(record.updateKeys({...identity, title: "Replacement", htmlText: "text"}, true).ok).toBe(false);
      expect(record[STORAGE_SNAPSHOT](true)).toEqual(before);
    }
  );

  test("conversion output is the value committed by overwrite", () => {
    const entity = {
      rune: 2, fieldRefs: {title: {type: "custom", required: true, validator: {
        input: value => Number(value), isValue: value => typeof value === "number"
      }}}, assertData: () => true,
      runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", }
    };
    const data = new RuneData({rune: 2, stave: "sample", title: 1}, new OverrideEntity(entity));
    expect(data.updateKeys({title: "42"}, true).ok).toBe(true);
    expect(data.data.title).toBe(42);
  });

  test("uncloneable overwrite input returns failure instead of throwing", () => {
    const before = record[STORAGE_SNAPSHOT](true);
    const result = record.updateKeys({title: () => "invalid"}, true);
    expect(result.ok).toBe(false);
    expect(record[STORAGE_SNAPSHOT](true)).toEqual(before);
  });

  test("overwrite preserves required fields", () => {
    const entity = {
      rune: 2, fieldRefs: {title: {type: "custom", required: true, validator: {
        input: value => value, isValue: () => true
      }}}, assertData: () => true,
      runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", }
    };
    const data = new RuneData({rune: 2, stave: "sample", title: "required"}, new OverrideEntity(entity));
    expect(data.updateKeys({}, true).ok).toBe(false);
    expect(data.getKey("title").value).toBe("required");
  });

  test.each(["input", "isValue"])("overwrite captures %s callback failures before committing", hook => {
    const cause = new Error("callback failed");
    const validator = {input: value => value, isValue: () => true};
    const entity = {
      rune: 2, fieldRefs: {title: {type: "custom", required: false, validator}}, assertData: () => true,
      runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", }
    };
    const data = new RuneData({rune: 2, stave: "sample", title: "original"}, new OverrideEntity(entity));
    validator[hook] = () => { throw cause; };
    const result = data.updateKeys({title: "replacement"}, true);
    expect(result.ok).toBe(false);
    expect(result.error.cause).toBe(cause);
    expect(data.data.title).toBe("original");
  });
});

describe("RuneData child mutations", () => {
  test("string lookup returns the actual child instance", () => {
    const result = record.getBranch("home_page1");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(record.branches[0]);
    expect(result.value).toBeInstanceOf(RuneData);
  });

  test("missing string lookup returns an error even with existing children", () => {
    const result = record.getBranch("missing");
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.MISSING_REFERENCE);
  });

  test("adds and attaches a new child with parent, depth and index", () => {
    expect(record.addBranch({rune: 2, stave: "new_page", title: "New page"}).unwrap()).toBe(record.getBranch("new_page").unwrap());
    const child = record.branches.find(child => child.stave === "new_page");
    expect(child).toBeInstanceOf(RuneData);
    expect(child.parent).toBe(record);
    expect(child.depth).toBe(record.depth + 1);
    expect(child.index).toBe(3);
  });

  test.each(["home_page1", "home_page2"])("rejects duplicate child %s without mutation", sdKey => {
    const before = record[STORAGE_SNAPSHOT](true);
    expect(record.addBranch({rune: 2, stave: sdKey, title: "Duplicate"}).ok).toBe(false);
    expect(record[STORAGE_SNAPSHOT](true)).toEqual(before);
  });

  test("missing child entity is an error result", () => {
    const before = record[STORAGE_SNAPSHOT](true);
    const result = record.addBranch({rune: 63, stave: "missing", title: "Missing"});
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.MISSING_REFERENCE);
    expect(record[STORAGE_SNAPSHOT](true)).toEqual(before);
  });

  test("updateBranch changes the matched child's keys", () => {
    const child = record.branches[0];
    expect(record.updateBranch(child.stave, {rune: child.rune, stave: child.stave, title: "Updated"}).ok).toBe(true);
    expect(child.getKey("title").value).toBe("Updated");
    expect(record.updateBranch(child.stave, {title: "Patched"}).ok).toBe(true);
    expect(child.getKey("title").value).toBe("Patched");
  });

  test("updateBranch rejects missing, numeric on named parent, or mismatched children", () => {
    const before = record[STORAGE_SNAPSHOT](true);
    expect(record.updateBranch("missing", {rune: 2, title: "New"}).error.code).toBe(RuneTreeErrorCode.MISSING_REFERENCE);
    expect(record.updateBranch(0, {title: "Numeric on named"}).error.code).toBe(RuneTreeErrorCode.MISSING_REFERENCE);
    expect(record.updateBranch("home_page1", {rune: 3, stave: "home_page1", title: "New"}).ok).toBe(false);
    expect(record.updateBranch("home_page1", {stave: "home_page2", title: "New"}).ok).toBe(false);
    expect(record[STORAGE_SNAPSHOT](true)).toEqual(before);
  });

  test("deleteBranch rejects numeric index on named parent", () => {
    const before = record[STORAGE_SNAPSHOT](true);
    const res = record.deleteBranch(0);
    expect(res.ok).toBe(false);
    expect(res.error.code).toBe(RuneTreeErrorCode.MISSING_REFERENCE);
    expect(record[STORAGE_SNAPSHOT](true)).toEqual(before);
  });

  test("deleteBranch returns the removed runtime node and reindexes survivors", () => {
    const original = record.branches[1], before = original[STORAGE_SNAPSHOT](true);
    const result = record.deleteBranch(original.stave);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(original);
    expect(result.value).toBeInstanceOf(RuneData);
    expect(result.value[STORAGE_SNAPSHOT](true)).toEqual(before);
    expect(record.branches).not.toContain(original);
    expect(record.branches.map(child => child.index)).toEqual([0, 1]);
    expect(record.getBranchStaves()).toEqual(["home_page1", "home_page3"]);
  });
});

class OverrideEntity extends Rune {
  constructor(spec) { super({id: spec.rune, name: "test_entity", fields: []}); this.spec = spec; }
  get fieldRefs() { return this.spec.fieldRefs; }
  get runeSet() { return this.spec.runeSet; }
  assertData() { return true; }
}
