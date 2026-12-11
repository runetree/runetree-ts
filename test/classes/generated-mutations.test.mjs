// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {INTERNAL_CHILDREN} from "../../src/core/internal.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, expect, test, vi} from "vitest";
import {RuneTree} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";


// Fixed seeds make failures repeatable; a simple model tracks expected children.
test.each([1, 42, 2026, 65535])("generated mutations preserve invariants, seed %i", seed => {

  const input = structuredClone(fixture);
  input.data = [{rune: 1, stave: "home", title: "Home", branches: []}];
  const doc = new RuneTree(input), root = doc.data[0], model = new Map();
  let state = seed;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state >>> 8; };
  for (let step = 0; step < 60; step++) {
    const operation = random() % 6, key = `page_${random() % 8}`;
    const before = doc[STORAGE_SNAPSHOT]();
    vi.advanceTimersByTime(1000);
    let result, success;
    if (operation === 0 || operation === 1) {
      success = !model.has(key);
      result = root.addBranch({rune: 2, stave: key, title: `Title ${step}`});
      if (success) model.set(key, `Title ${step}`);
    } else if (operation === 2) {
      success = model.has(key);
      result = doc.deleteBranch(`/home/${key}`);
      if (success) {
        model.delete(key);
        expect(result.value.parent).toBeNull();
        expect(result.value.depth).toBe(0);
      }
    } else {
      success = operation !== 3 && model.has(key);
      result = doc.updateBranch(`/home/${key}`, {rune: 2, stave: key,
        title: operation === 3 ? 42 : `Updated ${step}`}, operation === 5);
      if (success) model.set(key, `Updated ${step}`);
    }
    expect(result.ok, `seed=${seed}, step=${step}, operation=${operation}, key=${key}`).toBe(success);
    if (!success) expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
    expect(root.getBranchStaves()).toEqual([...model.keys()]);
    for (const [index, child] of (root[INTERNAL_CHILDREN] ?? []).entries()) {
      expect(child.index).toBe(index);
      expect(child.parent).toBe(root);
      expect(child.path).toBe(`/home/${child.stave}`);
      expect(child.depth).toBe(1);
      expect(child.getKey("title").value).toBe(model.get(child.stave));
      expect(child.isValid()).toBe(true);
    }
    const serialized = JSON.parse(JSON.stringify(doc[STORAGE_SNAPSHOT]()));
    expect(new RuneTree(serialized)[STORAGE_SNAPSHOT]()).toEqual(serialized);
  }
});
