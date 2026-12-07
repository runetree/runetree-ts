// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {describe, expect, test, vi} from "vitest";
import {RuneData, RuneTree, RUNETREE_SCHEMA, createInfoJD} from "../../src/internal.ts";
import {commitMutation} from "../../src/tree/mutations.ts";

function createDoc() {
  return new RuneTree({
    $id: RUNETREE_SCHEMA[0],
    rtInfo: createInfoJD("test.json"),
    runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
      rtInfo: createInfoJD("test_description"),
      fields: [
        {id: 2, key: "title", type: "str", required: true},
        {id: 3, key: "value", type: "numb"}
      ],
      runes: [
        {id: 1, name: "root", fields: [2], parentIds: [0], childIds: [2]},
        {id: 2, name: "item", fields: [2, 3], parentIds: [1], childIds: [2]}
      ]
    },
    data: [
      {
        rune: 1,
        stave: "rootNode",
        title: "Root",
        branches: [
          {rune: 2, stave: "child1", title: "Child 1", value: 42}
        ]
      }
    ]
  });
}

describe("Phase 4: Subtree Snapshot Memory Mitigation on Structural Mutations", () => {
  test("prepareAddBranch attaches frozen snapshot accessible via plan.after", () => {
    const doc = createDoc();
    const root = doc.getBranch("/rootNode").value;

    class TestNode extends RuneData {
      createDataNode(...args) {
        return new TestNode(...args);
      }
      prepare(data) {
        return this.prepareAddBranch(data);
      }
    }
    const testDoc = new (class extends RuneTree {
      createDataNode(...args) {
        return new TestNode(...args);
      }
    })(doc[STORAGE_SNAPSHOT]());

    const testRoot = testDoc.getBranch("/rootNode").value;
    const prepResult = testRoot.prepare({
      rune: 2,
      stave: "lazyChild",
      title: "Lazy",
      value: 99
    });
    expect(prepResult.ok).toBe(true);
    const plan = prepResult.value;

    // Read plan.after
    const after = plan.after;
    expect(after.stave).toBe("lazyChild");
    expect(after.title).toBe("Lazy");
    expect(Object.isFrozen(after)).toBe(true);

    // Reading again uses cached value
    const afterAgain = plan.after;
    expect(afterAgain).toBe(after);

    // Commit works as expected
    const commitResult = commitMutation(plan);
    expect(commitResult.ok).toBe(true);
    expect(testRoot.getBranch("lazyChild").ok).toBe(true);
  });

  test("prepareDeleteBranch defers snapshot until plan.before is read, then caches and freezes", () => {
    const doc = createDoc();
    const root = doc.getBranch("/rootNode").value;

    class TestNode extends RuneData {
      prepareDel(key) {
        return this.prepareDeleteBranch(key);
      }
    }
    const testDoc = new (class extends RuneTree {
      createDataNode(...args) {
        return new TestNode(...args);
      }
    })(doc[STORAGE_SNAPSHOT]());

    const testRoot = testDoc.getBranch("/rootNode").value;
    const prepResult = testRoot.prepareDel("child1");
    expect(prepResult.ok).toBe(true);
    const plan = prepResult.value;

    // Access plan.before
    const before = plan.before;
    expect(before.stave).toBe("child1");
    expect(before.value).toBe(42);
    expect(Object.isFrozen(before)).toBe(true);

    // Read again is cached
    expect(plan.before).toBe(before);

    // Commit works as expected
    const commitResult = commitMutation(plan);
    expect(commitResult.ok).toBe(true);
    expect(testRoot.getBranch("child1").ok).toBe(false);
  });

  test("plan properties are read-only and throw on modification", () => {
    const doc = createDoc();
    const root = doc.getBranch("/rootNode").value;

    class TestNode extends RuneData {
      createDataNode(...args) {
        return new TestNode(...args);
      }
      prepare(data) {
        return this.prepareAddBranch(data);
      }
    }
    const testDoc = new (class extends RuneTree {
      createDataNode(...args) {
        return new TestNode(...args);
      }
    })(doc[STORAGE_SNAPSHOT]());

    const testRoot = testDoc.getBranch("/rootNode").value;
    const plan = testRoot.prepare({
      rune: 2,
      stave: "item2",
      title: "Item 2",
      value: 12
    }).value;

    expect(() => {
      // @ts-expect-error read-only property assignment
      plan.after = {rune: 2, stave: "tampered"};
    }).toThrow(TypeError);

    expect(() => {
      plan.after.value = 999;
    }).toThrow(TypeError);
  });
});
