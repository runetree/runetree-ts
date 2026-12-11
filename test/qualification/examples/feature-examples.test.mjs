// SPDX-FileCopyrightText: 2026 Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {readExample as read} from "./fixtures.mjs";
import {afterEach, expect, test} from "vitest";
import {actions, load} from "../actions.mjs";



test("studioPlanning keeps real-file coverage for every standard action", () => {
  const doc = load(read("studioPlanning"));
  for (const action of actions) expect(action.select(doc), `${action.name}: ${action.reason}`).toBeTruthy();
});

test("reading queue selectors reach positive indexed branches", () => {
  const doc = load(read("indexedReadingQueue"));
  for (const name of ["clone child subtree and remove it", "reorder siblings preserves live objects and values"]) {
    const node = actions.find(action => action.name === name).select(doc);
    expect(node.parent.runeDefinition.childKeys).toBe("indexed");
    expect(node.parent.branches.length).toBeGreaterThan(1);
  }
});

test("workspace demonstrates Single Rune and Required Rune combinations", () => {
  const doc = load(read("projectWorkspace"));
  expect(doc.runeSet.runes.some(rune=>(rune.minCount > 0) && !(rune.maxCount === 0))).toBe(true);
  expect(doc.runeSet.runes.some(rune=>!(rune.minCount > 0) && !(rune.maxCount === 0))).toBe(true);
  expect(doc.runeSet.runes.some(rune=>(rune.minCount > 0) && (rune.maxCount === 0))).toBe(true);
  expect(actions.find(action => action.name === "optional field removal and restoration").select(doc)).toBeTruthy();
});
