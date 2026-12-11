// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {RuneData, RuneTree, createInfoJD, tryCreatePortableRuneTree, tryCreateRuneTree,
  tryParsePortableRuneTree} from "../../src/index.ts";
import fixture from "../core/minimal-document.fixture.json";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {createEveryNode} from "../restoration.fixture.mjs";

class RestorableTree extends RuneTree {
  prepareState(target) {
    return this.prepareRestoreDocumentWithInsertions(target, createEveryNode(target));
  }
}

const input = tracked => {
  const doc = structuredClone(fixture);
  doc.runeSet.runes[0].dataInfo = tracked;
  return doc;
};

test.each([false, 0, "", null, undefined, [], {}])("malformed supplied rtInfo %j rejects with either tracking policy", rtInfo => {
  for (const tracked of [false, true]) {
    const doc = input(tracked);
    doc.data[0].rtInfo = rtInfo;
    const before = structuredClone(doc);
    expect(tryCreateRuneTree(doc).ok).toBe(false);
    expect(() => new RuneTree(doc)).toThrow();
    expect(tryCreatePortableRuneTree(doc).ok).toBe(false);
    // An own undefined is not JSON data. Serializing it would erase the supplied member.
    if (rtInfo !== undefined) expect(tryParsePortableRuneTree(JSON.stringify(doc)).ok).toBe(false);
    const tree = new RuneTree(input(tracked)), events = [];
    expect(() => new RuneData(doc.data[0], tree.runeSet.getRune(1))).toThrow();
    tree.subscribe(batch => events.push(batch));
    const saved = tree.toRTJ();
    expect(tree.addBranch("/", {...doc.data[0], stave: "another"}).ok).toBe(false);
    expect(tree.manage(draft => {
      draft.addBranch("/", {rune: 1, stave: "temporary", title: "Temporary"});
      draft.addBranch("/", {...doc.data[0], stave: "another"});
    }).ok).toBe(false);
    expect(tree.toRTJ()).toEqual(saved);
    expect(events).toEqual([]);
    expect(doc).toEqual(before);
    const restorable = new RestorableTree(input(tracked)), snapshot = restorable[STORAGE_SNAPSHOT]();
    const target = structuredClone(snapshot);
    target.data[0].rtInfo = rtInfo;
    expect(restorable.prepareState(target).ok).toBe(false);
    expect(restorable[STORAGE_SNAPSHOT]()).toEqual(snapshot);
  }
});

test.each([false, 0, ""])("malformed nested metadata %j cannot disappear during subtree conversion", rtInfo => {
  for (const tracked of [false, true]) {
    const doc = input(tracked);
    doc.runeSet.runes[0].parentIds = [0, 1];
    doc.runeSet.runes[0].childIds = [1];
    doc.data[0].branches = [{rune: 1, stave: "child", title: "Child", rtInfo}];
    expect(tryCreateRuneTree(doc).ok).toBe(false);
    const empty = structuredClone(doc);
    empty.data = [];
    const tree = new RuneTree(empty), before = tree.toRTJ();
    expect(tree.addBranch("/", doc.data[0]).ok).toBe(false);
    expect(tree.toRTJ()).toEqual(before);
  }
});

test.each([false, true])("omitted and valid supplied metadata keep their policies (tracked=%s)", tracked => {
  const doc = input(tracked);
  // Constructors generate omitted tracked metadata; portable readers require it in stored files.
  expect(Boolean(tryCreateRuneTree(doc).unwrap().toRTJ().data[0].rtInfo)).toBe(tracked);
  for (const omitted of [tryCreatePortableRuneTree(doc), tryParsePortableRuneTree(JSON.stringify(doc))]) {
    if (tracked) {
      expect(omitted.ok).toBe(false);
      expect(omitted.error.context.rule).toBe("record.info.required");
    } else {
      expect(omitted.unwrap().toRTJ().data[0]).not.toHaveProperty("rtInfo");
    }
  }
  const info = {...createInfoJD("catalog", true), created: 0, modified: -1};
  doc.data[0].rtInfo = info;
  for (const result of [tryCreateRuneTree(doc), tryCreatePortableRuneTree(doc), tryParsePortableRuneTree(JSON.stringify(doc))]) {
    const record = result.unwrap().toRTJ().data[0];
    if (tracked) expect(record.rtInfo).toEqual(info);
    else expect(record).not.toHaveProperty("rtInfo");
  }
  expect(doc.data[0].rtInfo).toEqual(info);
});
