// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, describe, expect, test, vi} from "vitest";
import {RuneTree} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

const start = Date.parse("2026-10-05T12:00:00Z");
beforeEach(() => {

  vi.setSystemTime(start);
});

function metadataInput() {
  const input = structuredClone(fixture);
  for (const entity of input.runeSet.runes) entity.dataInfo = true;
  input.rtInfo.created = start;
  input.rtInfo.modified = start;
  return input;
}
const createDocument = () => new RuneTree(metadataInput());

describe("document operation atomicity", () => {

  test.each([
    ["duplicate root", doc => doc.addBranch("/", structuredClone(fixture.data[0]))],
    ["invalid root value", doc => doc.addBranch("/", {rune: 1, stave: "another_root", title: 42})],
    ["duplicate child", doc => doc.addBranch("/home", {rune: 2, stave: "home_page1", title: "Duplicate"})],
    ["invalid child update", doc => doc.updateBranch("/home/home_page1", {rune: 2, stave: "home_page1", title: 42})],
    ["missing deletion path", doc => doc.deleteBranch("/home/missing")],
    ["invalid filename", doc => doc.setNameLang("", "fr")],
    ["invalid language", doc => doc.setNameLang("renamed.json", "en_US")]
  ])("%s preserves all document and subtree metadata after time advances", (_name, operation) => {
    const doc = createDocument(), before = doc[STORAGE_SNAPSHOT]();
    vi.advanceTimersByTime(1500);
    expect(operation(doc).ok).toBe(false);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  });

  test("a rejected required-child deletion preserves data and metadata", () => {
    const input = metadataInput();
    Object.assign(input.runeSet.runes[2], {minCount: 1, maxCount: 0, childKeys: "named"});
    for (const page of input.data[0].branches) page.branches = page.branches.slice(0, 1);
    const doc = new RuneTree(input), before = doc[STORAGE_SNAPSHOT]();
    vi.advanceTimersByTime(1500);
    expect(doc.deleteBranch("/home/home_page1/article1").ok).toBe(false);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  });
});

describe("node timestamp propagation", () => {
  test.each([
    ["setKey", article => article.setKey("title", "Updated")],
    ["updateKeys", article => article.updateKeys({title: "Updated"})],
    ["deleteKey", article => article.deleteKey("htmlText")]
  ])("%s updates the changed node and its ancestors, preserving siblings", (_name, operation) => {
    const input = metadataInput();
    input.data[0].branches[0].branches[0].htmlText = "Optional";
    const doc = new RuneTree(input);
    const root = doc.getBranch("/home").value, page = root.getBranch(0).value;
    const article = page.getBranch(0).value;
    const siblingBefore = page.getBranch(1).value[STORAGE_SNAPSHOT](true);
    const nodes = [root, page, article], before = nodes.map(node => node.rtInfo);
    vi.advanceTimersByTime(1500);
    expect(operation(article).ok).toBe(true);
    nodes.forEach((node, index) => {
      expect(node.rtInfo).toMatchObject({modified: start + 1500,
        created: before[index].created, uniqId: before[index].uniqId});
    });
    expect(page.getBranch(1).value[STORAGE_SNAPSHOT](true)).toEqual(siblingBefore);
  });
});

describe("document construction and detached-root isolation", () => {

  test("removed roots and their descendants no longer notify the former document", () => {
    const doc = createDocument();
    vi.advanceTimersByTime(1000);
    const removed = doc.deleteBranch("/home");
    expect(removed.ok).toBe(true);
    const before = doc[STORAGE_SNAPSHOT]();
    vi.advanceTimersByTime(1000);
    expect(removed.value.setKey("title", "Detached root edit").ok).toBe(true);
    expect(removed.value.getBranch(0).value.getBranch(0).value.setKey("title", "Detached descendant edit").ok).toBe(true);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  });

  test("construction preserves timestamps and root relationships", () => {
    const input = metadataInput();
    input.rtInfo.modified = start - 1000;
    const doc = new RuneTree(input), root = doc.getBranch("/home").value;
    expect(doc.rtInfo.modified).toBe(start - 1000);
    expect(root.parent).toBeNull();
    expect(root).not.toHaveProperty("$parentRef");
    expect(root.depth).toBe(0);
    expect(root.path).toBe("/home");
    expect(doc.getRootStaves()).toEqual(["home"]);
    expect(doc[STORAGE_SNAPSHOT]().data).toHaveLength(1);
    expect(doc[STORAGE_SNAPSHOT]().data[0].stave).toBe("home");
    expect(JSON.parse(JSON.stringify(doc[STORAGE_SNAPSHOT]()))).toEqual(doc[STORAGE_SNAPSHOT]());
  });
});

describe("document modification timestamp propagation", () => {
  function docWithDataInfo(enabled) {
    const input = structuredClone(fixture);
    for (const entity of input.runeSet.runes) entity.dataInfo = enabled;
    input.rtInfo.created = start;
    input.rtInfo.modified = start;
    return new RuneTree(input);
  }

  test.each([true, false])("updates document rtInfo.modified across field, collection, structural, and name/lang edits (dataInfo=%s)", dataInfo => {
    const doc = docWithDataInfo(dataInfo);
    const original = doc.rtInfo, originalRuneSetInfo = doc.runeSet.rtInfo;
    const assertModifiedAt = (expectedTime, expectedName = original.name) => {
      expect(doc.rtInfo).toEqual({...original, name: expectedName, modified: expectedTime});
      expect(doc.toRTJ().rtInfo).toEqual({...original, name: expectedName, modified: expectedTime});
      expect(doc.runeSet.rtInfo).toEqual(originalRuneSetInfo);
    };

    // Descendant field set / update / delete
    const article = doc.getBranch("/home/home_page1/article1").value;
    vi.setSystemTime(start + 1000);
    expect(article.setKey("title", "Edited").ok).toBe(true);
    assertModifiedAt(start + 1000);

    vi.setSystemTime(start + 2000);
    expect(article.updateKeys({htmlText: "Body"}).ok).toBe(true);
    assertModifiedAt(start + 2000);

    vi.setSystemTime(start + 3000);
    expect(article.deleteKey("htmlText").ok).toBe(true);
    assertModifiedAt(start + 3000);

    // Nested add / delete
    vi.setSystemTime(start + 4000);
    expect(doc.addBranch("/home/home_page1", {rune: 3, stave: "article_new", title: "New"}).ok).toBe(true);
    assertModifiedAt(start + 4000);

    vi.setSystemTime(start + 5000);
    expect(doc.deleteBranch("/home/home_page1/article_new").ok).toBe(true);
    assertModifiedAt(start + 5000);

    // Structural rename / reorder / cross-parent move
    vi.setSystemTime(start + 6000);
    expect(doc.renameBranch("/home/home_page1/article1", "article_renamed").ok).toBe(true);
    assertModifiedAt(start + 6000);

    vi.setSystemTime(start + 7000);
    expect(doc.reorderBranch("/home/home_page1/article_renamed", 1).ok).toBe(true);
    assertModifiedAt(start + 7000);

    // Root add / root delete + detached subtree edit isolation
    vi.setSystemTime(start + 8000);
    expect(doc.addBranch("/", {rune: 1, stave: "extra_root", title: "Extra", branches: [
      {rune: 2, stave: "extra_page", title: "Page"}
    ]}).ok).toBe(true);
    assertModifiedAt(start + 8000);

    vi.setSystemTime(start + 9000);
    const removed = doc.deleteBranch("/extra_root");
    expect(removed.ok).toBe(true);
    assertModifiedAt(start + 9000);

    vi.setSystemTime(start + 10000);
    expect(removed.value.setKey("title", "Detached root edit").ok).toBe(true);
    expect(removed.value.branches[0].setKey("title", "Detached child edit").ok).toBe(true);
    assertModifiedAt(start + 9000);

    // Document name and normalized language changes
    vi.setSystemTime(start + 11000);
    expect(doc.setNameLang("renamed-doc.rtj", "FR").ok).toBe(true);
    expect(doc.lang).toBe("fr");
    assertModifiedAt(start + 11000, "renamed-doc.rtj");

    // Same-millisecond edit keeps equal timestamp without inventing monotonic increments
    expect(article.setKey("title", "Same ms").ok).toBe(true);
    assertModifiedAt(start + 11000, "renamed-doc.rtj");
  });

  test.each([true, false])("preserves document rtInfo.modified on genuine no-ops and read/subscription activity (dataInfo=%s)", dataInfo => {
    const doc = docWithDataInfo(dataInfo);
    const article = doc.getBranch("/home/home_page1/article1").value;
    const initialTitle = article.getKey("title").value;
    const stopTree = doc.subscribe(() => {});
    const stopNode = article.subscribe(() => {});

    vi.setSystemTime(start + 5000);
    expect(article.setKey("title", initialTitle).ok).toBe(true);
    expect(article.updateKeys({title: initialTitle}).ok).toBe(true);
    expect(article.deleteKey("htmlText").ok).toBe(true);
    expect(doc.renameBranch("/home/home_page1/article1", "article1").ok).toBe(true);
    expect(doc.reorderBranch("/home/home_page1/article1", 0).ok).toBe(true);
    expect(doc.setNameLang(doc.rtInfo.name, "EN").ok).toBe(true);
    doc.toRTJ();
    stopNode();
    stopTree();

    expect(doc.rtInfo.modified).toBe(start);
    expect(doc.toRTJ().rtInfo.modified).toBe(start);
  });

  test("observer callbacks see the updated document timestamp, receive one batch with document metadata, and isolate reentrant edits", () => {
    class ObservedTree extends RuneTree {
      record(listener) { this.setCommitRecorder(listener); }
    }
    const input = structuredClone(fixture);
    for (const entity of input.runeSet.runes) entity.dataInfo = false;
    input.rtInfo.created = start;
    input.rtInfo.modified = start;
    const doc = new ObservedTree(input);
    const article = doc.getBranch("/home/home_page1/article1").value;
    const seen = [];

    doc.record(batch => seen.push(["recorder", batch.revision, doc.rtInfo.modified, batch.effects[0].metadata]));
    doc.subscribe(batch => {
      seen.push(["tree", batch.revision, doc.rtInfo.modified, doc.toRTJ().rtInfo.modified]);
      if (batch.revision === 1) {
        vi.setSystemTime(start + 3000);
        expect(article.setKey("title", "Reentrant").ok).toBe(true);
      }
    });
    article.subscribe(() => seen.push(["node", doc.rtInfo.modified]));

    vi.setSystemTime(start + 1500);
    expect(article.setKey("title", "First").ok).toBe(true);

    expect(seen.map(entry => entry.slice(0, 3))).toEqual([
      ["recorder", 1, start + 1500],
      ["tree", 1, start + 1500],
      ["recorder", 2, start + 3000],
      ["node", start + 3000],
      ["tree", 2, start + 3000],
      ["node", start + 3000]
    ]);
    const firstDocMeta = seen[0][3].filter(entry => entry.path === "/");
    expect(firstDocMeta).toHaveLength(1);
    expect(firstDocMeta[0].before.modified).toBe(start);
    expect(firstDocMeta[0].after.modified).toBe(start + 1500);
    expect(Object.isFrozen(firstDocMeta[0])).toBe(true);
    const secondDocMeta = seen[2][3].filter(entry => entry.path === "/");
    expect(secondDocMeta).toHaveLength(1);
    expect(secondDocMeta[0].before.modified).toBe(start + 1500);
    expect(secondDocMeta[0].after.modified).toBe(start + 3000);
  });

  test("root-to-child and child-to-root moves update document rtInfo.modified", () => {
    const input = structuredClone(fixture);
    input.runeSet.runes[0].childIds.push(1);
    input.runeSet.runes[0].parentIds.push(1);
    input.rtInfo.created = start;
    input.rtInfo.modified = start;
    input.data.push({rune: 1, stave: "second_root", title: "Second"});
    const doc = new RuneTree(input);

    vi.setSystemTime(start + 2000);
    expect(doc.moveBranch("/second_root", "/home").ok).toBe(true);
    expect(doc.rtInfo.modified).toBe(start + 2000);

    vi.setSystemTime(start + 4000);
    expect(doc.moveBranch("/home/second_root", "/").ok).toBe(true);
    expect(doc.rtInfo.modified).toBe(start + 4000);
  });
});
