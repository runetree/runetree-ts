import {INTERNAL_CHILDREN} from "../../src/core/internal.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {assertJD} from "../../src/core/class-checks.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, describe, expect, test, vi} from "vitest";
import {RuneTreeErrorCode, RuneData, RuneSet, Rune} from "../../src/internal.ts";
import {createInfoJD} from "../../src/util/immutables.ts";
import fixture from "../json/rtj/test-file-a.json";
import {createDataFixture} from "../data.fixture.mjs";

afterEach(() => {
  vi.restoreAllMocks();

});

describe("RuneData construction and metadata", () => {
  test("drops supplied metadata on untracked runes; tracked runes preserve it and serialize independent copies", () => {
    const input = structuredClone(fixture);
    input.data[0].rtInfo = createInfoJD("home", true);
    const untracked = createDataFixture(structuredClone(input));
    expect(untracked.rtInfo).toBeUndefined();
    expect(untracked[STORAGE_SNAPSHOT]()).not.toHaveProperty("rtInfo");

    for (const entity of input.runeSet.runes) entity.dataInfo = true;
    const record = createDataFixture(input);
    expect(record[STORAGE_SNAPSHOT]().rtInfo).toEqual(input.data[0].rtInfo);
    const exported = record[STORAGE_SNAPSHOT]();
    exported.rtInfo.name = "changed";
    expect(record[STORAGE_SNAPSHOT]().rtInfo.name).toBe("home");
  });

  test("generates enabled metadata and propagates successful child timestamps", () => {
    const input = structuredClone(fixture);
    for (const entity of input.runeSet.runes) entity.dataInfo = true;
    const record = createDataFixture(input), child = record.getBranch(0).value;
    const before = record[STORAGE_SNAPSHOT](true);
    expect(before.rtInfo.name).toBe("home");
    expect(child[STORAGE_SNAPSHOT]().rtInfo.name).toBe("home_page1");
    vi.advanceTimersByTime(1000);
    expect(child.setKey("title", "Updated").ok).toBe(true);
    expect(record[STORAGE_SNAPSHOT]().rtInfo.modified).toBe(Date.now());
    expect(child[STORAGE_SNAPSHOT]().rtInfo.modified).toBe(Date.now());
    expect(record[STORAGE_SNAPSHOT]().rtInfo.created).toBe(before.rtInfo.created);
    const after = record[STORAGE_SNAPSHOT](true);
    vi.advanceTimersByTime(1000);
    expect(child.setKey("title", 42).ok).toBe(false);
    expect(record[STORAGE_SNAPSHOT](true)).toEqual(after);
  });

  test("wraps JSON conversion failures in constructor errors", () => {
    const description = new RuneSet(structuredClone(fixture.runeSet));
    const create = () => new RuneData({rune: 1, stave: "home", title: 1n}, description.getRune(1));
    expect(create).toThrow(expect.objectContaining({
      code: RuneTreeErrorCode.OPERATION_ILLEGAL,
      cause: expect.objectContaining({code: RuneTreeErrorCode.JSON_CONVERSION})
    }));
  });

  test("rejects an entity whose identity differs from the input", () => {
    const description = new RuneSet(structuredClone(fixture.runeSet));
    expect(() => new RuneData({rune: 2, stave: "page", title: "Page"}, description.getRune(1)))
      .toThrow(expect.objectContaining({code: RuneTreeErrorCode.OPERATION_ILLEGAL}));
  });

  test.each(["invalid name", "another_key"])("rejects metadata name %s", name => {
    const input = {rune: 1, stave: "home", title: "Home", rtInfo: createInfoJD(name, true)};
    expect(() => RuneData.assertJD(input)).toThrow();
  });

  test("ignores subtree fields and rejects mismatched metadata in key-only patches", () => {
    const record = createDataFixture(), before = record[STORAGE_SNAPSHOT](true);
    expect(record.updateKeys({title: "Updated", branches: []}).ok).toBe(true);
    expect(record[STORAGE_SNAPSHOT](true)).toEqual({...before, title: "Updated"});
    // Supplied metadata is validated like stored metadata; its name must equal the record's stave.
    const mismatch = record.updateKeys({title: "Again", rtInfo: createInfoJD("replacement", true)});
    expect(mismatch.ok).toBe(false);
    expect(mismatch.error.context.rule).toBe("record.update.info-name");
    expect(record[STORAGE_SNAPSHOT](true)).toEqual({...before, title: "Updated"});
  });
});

describe("RuneData child construction failures", () => {
  test("captures entity lookup failures and leaves the parent unchanged", () => {
    const record = createDataFixture(), before = record[STORAGE_SNAPSHOT](true);
    const cause = new Error("lookup unavailable");
    vi.spyOn(RuneSet.prototype, "getRune").mockImplementation(() => { throw cause; });
    const result = record.addBranch({rune: 2, stave: "another", title: "Another"});
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.MISSING_REFERENCE);
    expect(result.error.cause).toBe(cause);
    expect(record[STORAGE_SNAPSHOT](true)).toEqual(before);
  });

  test.each([
    ["invalid value", {rune: 2, stave: "another", title: 42}],
    ["invalid descendant", {rune: 2, stave: "another", title: "Another",
      branches: [{rune: 3, stave: "article", title: 42}]}],
    ["disallowed parent", {rune: 3, stave: "article", title: "Article"}]
  ])("rejects a child with %s without inserting a partial subtree", (_name, input) => {
    const record = createDataFixture(), before = record[STORAGE_SNAPSHOT](true);
    expect(record.addBranch(input).ok).toBe(false);
    expect(record[STORAGE_SNAPSHOT](true)).toEqual(before);
    expect(record.isValid()).toBe(true);
  });

  test("handles structure validators returning false in strict mode", () => {
    const record = createDataFixture(), before = record[STORAGE_SNAPSHOT](true);
    vi.spyOn(Rune.prototype, "assertStruct").mockReturnValue(false);
    const result = record.addBranch({rune: 2, stave: "another", title: "Another"});
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.DATA_STRUCTURE);
    expect(record[STORAGE_SNAPSHOT](true)).toEqual(before);
  });

  test("detaches an entire subtree and recalculates descendant paths and depths", () => {
    const record = createDataFixture(), page = record.getBranch(0).value;
    const article = page.getBranch(0).value;
    expect(record.deleteBranch(page.stave)).toEqual({ok: true, value: page});
    expect(page.parent).toBeNull();
    expect(page.path).toBe("/home_page1");
    expect(page.depth).toBe(0);
    expect(article.parent).toBe(page);
    expect(article.path).toBe("/home_page1/article1");
    expect(article.depth).toBe(1);
    expect(page.index).toBe(0);
    expect(record[INTERNAL_CHILDREN].map(child => child.index)).toEqual([0, 1]);
  });

  test("a leaf reports missing children without changing its data", () => {
    const leaf = createDataFixture().getBranch(0).value.getBranch(0).value;
    const before = leaf[STORAGE_SNAPSHOT]();
    expect(leaf.hasBranches).toBe(false);
    expect(leaf.getBranchStaves()).toEqual([]);
    expect(leaf.getBranch(0).error.code).toBe(RuneTreeErrorCode.MISSING_REFERENCE);
    expect(leaf.deleteBranch("missing").error.code).toBe(RuneTreeErrorCode.MISSING_REFERENCE);
    expect(leaf[STORAGE_SNAPSHOT]()).toEqual(before);
  });
});
