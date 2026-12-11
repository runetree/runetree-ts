// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from "vitest";
import {
  RuneTree,
  RuneData,
  RuneSet,
  createInfoJD
} from "../../src/index.ts";

describe("Phase 3 4.A: Symbolic Rune Identification & Auto-Slotting", () => {
  test("RuneSet auto-allocates integer slot IDs deterministically from string definitions", () => {
    const set = new RuneSet({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
      rtInfo: createInfoJD("symbolic_schema"),
      fields: [
        {key: "title", type: "str", required: true},
        {key: "count", type: "numb"}
      ],
      runes: [
        // Intentionally provide names in non-alphabetical order without numeric IDs
        {name: "Task",  parents: ["Folder"], fields: ["title", "count"]},
        {name: "Folder", childKeys: "indexed", parents: ["root"], branches: ["Task"], fields: ["title"]}
      ]
    });

    // Runes are sorted alphabetically for deterministic slot allocation:
    // Folder -> id 1, Task -> id 2
    const folderRune = set.getRune("Folder");
    expect(folderRune).toBeDefined();
    expect(folderRune?.id).toBe(1);
    expect(folderRune?.name).toBe("Folder");
    expect(folderRune?.childKeys).toBe("indexed");
    expect(folderRune?.parentIds).toEqual([0]); // "root" -> 0
    expect(folderRune?.childIds).toEqual([2]);  // "Task" -> 2

    const taskRune = set.getRune("Task");
    expect(taskRune).toBeDefined();
    expect(taskRune?.id).toBe(2);
    expect(taskRune?.name).toBe("Task");
    expect(taskRune?.parentIds).toEqual([1]);   // "Folder" -> 1

    // Fields: title -> 2, count -> 3 (0 and 1 are system reserved)
    const titleField = set.getField("title");
    expect(titleField).toBeDefined();
    expect(titleField?.id).toBe(2);
    expect(titleField?.required).toBe(true);

    const countField = set.getField("count");
    expect(countField).toBeDefined();
    expect(countField?.id).toBe(3);

    // Serialization to RTJ produces valid integer-slotted JSON
    const rtj = set.toRTJ();
    expect(rtj.runes.find((r) => r.name === "Folder")?.id).toBe(1);
    expect(rtj.runes.find((r) => r.name === "Task")?.id).toBe(2);
    expect(rtj.fields.find((f) => f.key === "title")?.id).toBe(2);
  });

  test("polymorphic data ingestion accepts string Rune names or numeric slot IDs", () => {
    const set = new RuneSet({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
      rtInfo: createInfoJD("app_schema"),
      fields: [
        {key: "name", type: "str", required: true}
      ],
      runes: [
        {name: "Folder",  parents: ["root"], branches: ["Task"], fields: ["name"]},
        {name: "Task",  parents: ["Folder"], fields: ["name"]}
      ]
    });

    const tree = new RuneTree({
      rtInfo: createInfoJD("app_data.json"),
      runeSet: set.toRTJ(),
      data: [
        {
          stave: "work",
          rune: "Folder", // String name
          name: "Work Projects"
        }
      ]
    });

    const root = tree.data[0];
    expect(root.stave).toBe("work");
    expect(root.rune).toBe("Folder");
    expect(root.runeId).toBe(1);
    expect(root.isRune("Folder")).toBe(true);
    expect(root.isRune(1)).toBe(true);

    // Add child using string rune name
    const addResult1 = root.addBranch({stave: "spec_task", rune: "Task", name: "Write Spec"});
    expect(addResult1.ok).toBe(true);

    // Add sibling child using numeric rune slot ID
    const addResult2 = root.addBranch({stave: "review_task", rune: 2, name: "Review Spec"});
    expect(addResult2.ok).toBe(true);

    const specNode = tree.getBranch("/work/spec_task").value;
    expect(specNode.rune).toBe("Task");
    expect(specNode.runeId).toBe(2);
    expect(specNode.isRune("Task")).toBe(true);

    const reviewNode = tree.getBranch("/work/review_task").value;
    expect(reviewNode.rune).toBe("Task");
    expect(reviewNode.runeId).toBe(2);
  });

  test("ingestion fast-fails with descriptive error when Rune is not found in RuneSet", () => {
    const set = new RuneSet({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
      rtInfo: createInfoJD("strict_schema"),
      fields: [{key: "title", type: "str"}],
      runes: [
        {name: "Container",  parents: ["root"], fields: ["title"]}
      ]
    });

    const tree = new RuneTree({
      rtInfo: createInfoJD("strict_tree.json"),
      runeSet: set.toRTJ(),
      data: [{stave: "main", rune: "Container", title: "Main"}]
    });

    const badAdd = tree.addBranch("/main", {stave: "bad", rune: "NonExistentRune"});
    expect(badAdd.ok).toBe(false);
    if (!badAdd.ok) {
      expect(badAdd.error.message).toContain("rune.unknown");
    }
  });

  test("exported .rtj v1 canonicalizes rune to integer slot IDs", () => {
    const set = new RuneSet({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
      rtInfo: createInfoJD("export_schema"),
      fields: [{key: "title", type: "str"}],
      runes: [
        {name: "Item",  parents: ["root"], fields: ["title"]}
      ]
    });

    const tree = new RuneTree({
      rtInfo: createInfoJD("export_tree.json"),
      runeSet: set.toRTJ(),
      data: [
        {stave: "first", rune: "Item", title: "First Item"} // passed as string
      ]
    });

    const rtjPayload = tree.toRTJ();
    expect(rtjPayload.data[0].stave).toBe("first");
    expect(rtjPayload.data[0].rune).toBe(1); // Canonical integer wire invariant!
    expect(typeof rtjPayload.data[0].rune).toBe("number");
  });
});
