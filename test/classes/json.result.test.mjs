// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_ASSERT} from "../../src/core/internal.ts";
import {INTERNAL_CHILDREN} from "../../src/core/internal.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, describe, expect, test, vi} from "vitest";
import {RuneTree, tryCreateRuneTree} from "../../src/internal.ts";
import {RuneTreeErrorCode, RuneTreeError} from "../../src/util/error.ts";
import fixture from "../json/rtj/test-file-a.json";

afterEach(() => {
  vi.restoreAllMocks();

});

describe("tryCreateRuneSet", "tryCreateRuneTree", () => {
  test("returns a usable document on success", () => {
    const result = tryCreateRuneTree(structuredClone(fixture));
    expect(result.ok).toBe(true);
    expect(result.value).toBeInstanceOf(RuneTree);
    expect(result.value.getBranch("/home").value.getKey("title")).toEqual({ok: true, value: "Home"});
  });

  test("preserves an existing verification failure as the constructor error cause", () => {
    const error = new RuneTreeError(RuneTreeErrorCode.INVALID_JD, "Invalid document");
    vi.spyOn(RuneTree, STORAGE_ASSERT).mockImplementation(() => { throw error; });
    const result = tryCreateRuneTree(structuredClone(fixture));
    expect(result.ok).toBe(false);
    expect(result.error).toBeInstanceOf(RuneTreeError);
    expect(result.error.code).toBe(RuneTreeErrorCode.INVALID_JD);
    expect(result.error.context).toMatchObject({jdType: "RuneTree", operation: "new"});
    expect(result.error.cause).toBe(error);
  });

  test.each([new TypeError("unexpected failure"), "callback failure", undefined])(
    "returns the constructor's verification wrapper without losing its cause: %s", cause => {
      vi.spyOn(RuneTree, STORAGE_ASSERT).mockImplementation(() => { throw cause; });
      const result = tryCreateRuneTree(structuredClone(fixture));
      expect(result.ok).toBe(false);
      expect(result.error).toBeInstanceOf(RuneTreeError);
      expect(result.error.code).toBe(RuneTreeErrorCode.INVALID_JD);
      expect(result.error.cause).toBe(cause);
      expect(result.error.context).toMatchObject({jdType: "RuneTree", operation: "new"});
    }
  );
});

describe("RuneTree path operation results", () => {
  function createDocument() {
    const input = structuredClone(fixture);
    for (const page of input.data[0].branches) delete page.branches;
    return new RuneTree(input);
  }
  test("getBranch forwards the search result without replacing the node", () => {
    const doc = createDocument();
    const result = doc.getBranch("/home.home_page1");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(doc.data[0][INTERNAL_CHILDREN][0]);
  });

  test.each(["addBranch", "deleteBranch"])("%s preserves a failed path lookup and leaves data unchanged", method => {
    const doc = createDocument(), before = doc[STORAGE_SNAPSHOT]();
    const failure = doc.getBranch("/missing.path");
    expect(failure.ok).toBe(false);
    expect(failure.error).toBeInstanceOf(RuneTreeError);
    vi.spyOn(doc, "getBranch").mockReturnValue(failure);
    const result = method === "addBranch"
      ? doc.addBranch("/missing.path", {rune: 3, stave: "another", title: "Another"})
      : doc.deleteBranch("/missing.path");
    expect(result).toBe(failure);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  });

  test("deleteBranch removes an optional root and returns its runtime node", () => {
    const doc = createDocument(), root = doc.getBranch("/home").value;
    const result = doc.deleteBranch("/home");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(root);
    expect(doc.getRootStaves()).toEqual([]);
  });
});
