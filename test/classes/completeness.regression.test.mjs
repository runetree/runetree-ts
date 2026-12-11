// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, describe, expect, test} from "vitest";
import {RuneTree} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";
import {createDataFixture} from "../data.fixture.mjs";

// Document-operation checks need only pages, not article descendants.
// Full nested construction is tested separately by the 3IGVng2gT5mextUzh-aVUw suites.
function createDocument() {
  const input = structuredClone(fixture);
  for (const page of input.data[0].branches) delete page.branches;
  return new RuneTree(input);
}


describe("mutation invariants (completeness review)", () => {
  test.each([false])(
    "rejects a second %s child without changing the valid parent", rule => {
      const input = structuredClone(fixture);
      input.runeSet.runes[2].maxCount = rule ? 0 : 1;
      for (const page of input.data[0].branches) page.branches = page.branches.slice(0, 1);
      const page = createDataFixture(input).getBranch("home_page1").value;
      expect(page.isValid()).toBe(true);
      const before = page[STORAGE_SNAPSHOT](true);

      const result = page.addBranch({rune: 3, stave: "another", title: "Another"});

      expect.soft(result.ok).toBe(false);
      expect.soft(page[STORAGE_SNAPSHOT](true)).toEqual(before);
      expect(page.isValid()).toBe(true);
    }
  );

  test("REQ_ONE allows multiple children but protects the last required child", () => {
    const input = structuredClone(fixture);
    Object.assign(input.runeSet.runes[2], {minCount: 1, maxCount: 0, childKeys: "named"});
    for (const page of input.data[0].branches) page.branches = page.branches.slice(0, 1);
    const page = createDataFixture(input).getBranch("home_page1").value;
    const originalKey = page.getBranchStaves()[0];

    expect(page.addBranch({rune: 3, stave: "another", title: "Another"}).unwrap()).toBe(page.getBranch("another").unwrap());
    expect(page.isValid()).toBe(true);
    expect(page.deleteBranch("another").ok).toBe(true);
    const before = page[STORAGE_SNAPSHOT](true);
    expect(page.deleteBranch(originalKey).ok).toBe(false);
    expect(page[STORAGE_SNAPSHOT](true)).toEqual(before);
    expect(page.isValid()).toBe(true);
  });

  test("adds a complete subtree containing two different required child types", () => {
    const input = structuredClone(fixture);
    input.runeSet.runes[1].childIds.push(4);
    Object.assign(input.runeSet.runes[2], {minCount: 1, maxCount: 0, childKeys: "named"});
    input.runeSet.runes.push({
      id: 4, name: "summary", fields: [2, 3], parentIds: [2], minCount: 1
    });
    for (const page of input.data[0].branches) {
      page.branches.push({rune: 4, stave: "summary", title: "Summary"});
    }
    const root = createDataFixture(input);
    const subtree = {
      rune: 2, stave: "new_page", title: "New page",
      branches: [
        {rune: 3, stave: "article", title: "Article"},
        {rune: 4, stave: "summary", title: "Summary"}
      ]
    };

    expect(root.addBranch(subtree).unwrap()).toBe(root.getBranch("new_page").unwrap());
    expect(root.getBranch("new_page").value[STORAGE_SNAPSHOT](true)).toEqual(subtree);
    expect(root.isValid()).toBe(true);
  });

  // Contract proposal: public read access must not permit unvalidated writes.
  // Either defensive copies or readonly runtime views satisfy these assertions.
  test("editing a data view cannot invalidate the stored record", () => {
    const record = createDataFixture();
    const before = record[STORAGE_SNAPSHOT](true);
    try { record.data.title = 42; } catch (error) {
      if (!(error instanceof TypeError)) throw error; // Frozen views may reject assignment.
    }
    expect.soft(record[STORAGE_SNAPSHOT](true)).toEqual(before);
    expect(record.isValid()).toBe(true);
  });

  test("editing the root array view cannot inject an unvalidated node", () => {
    const doc = createDocument();
    const roots = [...doc.data];
    try { doc.data.push({rune: 999, stave: "invalid"}); } catch (error) {
      if (!(error instanceof TypeError)) throw error;
    }
    expect(doc.data).toEqual(roots);
  });
});

describe("document editing (completeness review)", () => {
  test("addChild attaches a valid node at the requested parent path", () => {
    const doc = createDocument();
    const input = {rune: 3, stave: "another", title: "Another"};
    expect(doc.addBranch("/home.home_page1", input).unwrap()).toBe(doc.getBranch("/home.home_page1.another").unwrap());
    expect(doc.getBranch("/home.home_page1.another").value?.[STORAGE_SNAPSHOT]()).toEqual(input);
  });

  test("updateBranch edits the target record and preserves its sibling", () => {
    const doc = createDocument();
    const sibling = doc.getBranch("/home.home_page2").value[STORAGE_SNAPSHOT](true);
    const input = {rune: 2, stave: "home_page1", title: "Updated"};
    expect.soft(doc.updateBranch("/home.home_page1", input)).toEqual({ok: true, value: true});
    expect.soft(doc.getBranch("/home.home_page1").value.getKey("title").value).toBe("Updated");
    expect(doc.getBranch("/home.home_page2").value[STORAGE_SNAPSHOT](true)).toEqual(sibling);
  });

  test("deleteBranch removes the selected node and returns it in a result", () => {
    const doc = createDocument();
    const before = doc.getBranch("/home.home_page1").value[STORAGE_SNAPSHOT](true);
    const removed = doc.deleteBranch("/home.home_page1");
    expect.soft(removed.ok).toBe(true);
    expect.soft(removed.value?.[STORAGE_SNAPSHOT](true)).toEqual(before);
    expect.soft(doc.getBranch("/home.home_page1").ok).toBe(false);
    expect(doc.getBranch("/home.home_page2").ok).toBe(true);
  });
});
