import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {assertJD} from "../../src/core/class-checks.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, describe, expect, test, vi} from "vitest";
import {RuneTreeErrorCode, RuneTree, tryCreateRuneTree, RuneTreeError} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

afterEach(() => {
  vi.restoreAllMocks();

});

const createDocument = () => new RuneTree(structuredClone(fixture));

describe("RuneTree construction boundaries", () => {
  test("wraps invalid storage values with their validation cause", () => {
    const input = structuredClone(fixture);
    input.data[0].htmlText = 1n;
    const result = tryCreateRuneTree(input);
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.INVALID_JD);
    expect(result.error.cause.code).toBe(RuneTreeErrorCode.DATA_STRUCTURE);
    expect(result.error.cause).toBeInstanceOf(RuneTreeError);
    expect(result.error.context.operation).toBe("new");
  });


  test("rejects an invalid root value during runtime construction", () => {
    const input = structuredClone(fixture);
    input.data[0].title = 42;
    const result = tryCreateRuneTree(input);
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.INVALID_JD);
    expect(result.error.cause.context.operation).toBe("buildStruct");
  });

  test("rejects a descendant whose entity disallows its parent", () => {
    const input = structuredClone(fixture);
    input.data[0].branches[0].branches = [
      {rune: 1, stave: "wrong_parent", title: "Folder"}
    ];
    const result = tryCreateRuneTree(input);
    expect(result.ok).toBe(false);
    expect(result.error.cause.context.operation).toBe("validateStruct");
    expect(result.error.cause.cause).toBeInstanceOf(Error);
  });

  test("rejects an invalid description-only input with constructor context", () => {
    const input = structuredClone(fixture.runeSet);
    input.fields = {};
    const result = tryCreateRuneTree(input);
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.INVALID_JD);
    expect(result.error.context.operation).toBe("new");
  });

  test("rejects an existing runtime document as serialized input", () => {
    expect(() => RuneTree.assertJD(createDocument())).toThrow(/doc\.input\.nested-tree/);
  });

  test("rejects an empty serialized display label", () => {
    const input = structuredClone(fixture);
    input.rtInfo.name = "";
    expect(() => RuneTree.assertJD(input)).toThrow(/doc\.info\.missing/);
  });
});

describe("RuneTree edit rejection and metadata", () => {
  test.each([
    ["unknown entity", {rune: 63, stave: "new_root", title: "New"}, RuneTreeErrorCode.MISSING_REFERENCE],
    ["invalid root value", {rune: 1, stave: "new_root", title: 42}, RuneTreeErrorCode.DATA_STRUCTURE],
    ["entity requiring a parent", {rune: 3, stave: "new_root", title: "Article"}, RuneTreeErrorCode.DATA_STRUCTURE],
    ["invalid child relationship", {
      rune: 1, stave: "new_root", title: "New",
      branches: [{rune: 3, stave: "article", title: "Article"}]
    }, RuneTreeErrorCode.DATA_STRUCTURE]
  ])("rejects root insertion with %s atomically", (_name, input, code) => {
    const doc = createDocument(), before = doc[STORAGE_SNAPSHOT]();
    const result = doc.addBranch("/", input);
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(code);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  });

  test.each([false, true])(
    "protects the last required %s root", rule => {
      const input = structuredClone(fixture);
      Object.assign(input.runeSet.runes[0],{minCount: 1,maxCount: rule ? 0 : 1});
      // A required folder also becomes required under folders that allow it.
      // Restrict this fixture to document-level folders to isolate root deletion.
      input.runeSet.runes[0].childIds = [2];
      input.runeSet.runes[0].parentIds = [0];
      const doc = new RuneTree(input), before = doc[STORAGE_SNAPSHOT]();
      expect(doc.deleteBranch("/home").ok).toBe(false);
      expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
    }
  );

  test("forwards failed update lookups without modifying the document", () => {
    const doc = createDocument(), before = doc[STORAGE_SNAPSHOT]();
    const failure = doc.getBranch("/missing");
    vi.spyOn(doc, "getBranch").mockReturnValue(failure);
    expect(doc.updateBranch("/missing", {title: "Changed"})).toBe(failure);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  });

  test("failed child edits preserve document metadata even after time advances", () => {
    const doc = createDocument(), before = doc[STORAGE_SNAPSHOT]();
    vi.advanceTimersByTime(1000);
    expect(doc.addBranch("/home", {rune: 2, stave: "home_page1", title: "Duplicate"}).ok).toBe(false);
    expect(doc.updateBranch("/home", {stave: "home_page1", title: 42}).ok).toBe(false);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  });

  test("invalid language leaves a valid proposed filename and metadata uncommitted", () => {
    const doc = createDocument(), before = doc[STORAGE_SNAPSHOT]();
    vi.advanceTimersByTime(1000);
    const result = doc.setNameLang("renamed.json", "en_US");
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.INVALID_JD);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  });

  test("serializes a nondefault language and commits the filename", () => {
    const doc = createDocument(), created = doc.rtInfo.created;
    vi.advanceTimersByTime(1000);
    expect(doc.setNameLang("renamed.json", "fr")).toEqual({ok: true, value: true});
    expect(doc.lang).toBe("fr");
    expect(doc[STORAGE_SNAPSHOT]().lang).toBe("fr");
    expect(doc.rtInfo).toMatchObject({name: "renamed.json", created});

    expect(new RuneTree(doc[STORAGE_SNAPSHOT]())[STORAGE_SNAPSHOT]()).toEqual(doc[STORAGE_SNAPSHOT]());
  });
});
