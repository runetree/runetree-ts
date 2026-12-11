// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from "vitest";
import {
  RuneTree,
  RuneData,
  RuneSet,
  tryCreateRuneTree,
  tryCreateRuneSet,
  RuneTreeError,
  RuneTreeErrorCode,
  createInfoJD
} from "../../src/index.ts";
import {Rune, RuneField, resolveRuneSetRules} from "../../src/extend.ts";

describe("Phase 1 Core Terminology & Types Cutover", () => {
  test("classes and error types instantiate directly under new names", () => {
    const error = new RuneTreeError(RuneTreeErrorCode.INVALID_JD, "Testing RuneTree error");
    expect(error).toBeInstanceOf(RuneTreeError);
    expect(error.name).toBe("RuneTreeError");
    expect(error.code).toBe("invalid_jd");
    expect(error.message).toContain("Testing RuneTree error");
  });

  test("RuneSet and Rune/RuneField definitions instantiate cleanly", () => {
    const item = new RuneField({id: 2, key: "title", type: "str", required: true});
    expect(item).toBeInstanceOf(RuneField);
    expect(item.id).toBe(2);
    expect(item.key).toBe("title");
    expect(item.required).toBe(true);

    const rune = new Rune({id: 1, name: "folder", fields: [2], parentIds: [0], minCount: 1, props: {icon: "dir"}});
    expect(rune).toBeInstanceOf(Rune);
    expect(rune.id).toBe(1);
    expect(rune.name).toBe("folder");
    expect(rune.minCount).toBe(1);
    expect(rune.fields).toContain(2);
    expect(rune.props).toEqual({icon: "dir"});

    const set = new RuneSet({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
      rtInfo: createInfoJD("test_schema"),
      fields: [{id: 2, key: "title", type: "str"}],
      runes: [{id: 1, name: "folder", fields: [2], parentIds: [0]}]
    });
    expect(set).toBeInstanceOf(RuneSet);
    expect(set.name).toBe("test_schema");
    // Graph contains the declared entity plus the generated root entity (sdId: 0)
    expect(set.runes.length).toBeGreaterThanOrEqual(1);
    expect(set.getRune(1)).toBeInstanceOf(Rune);
  });

  test("RuneTree and RuneData construct and support tree operations", () => {
    const docJD = {
      $id: "https://schemas.runetree.dev/rtj/v1/runetree-schema.json",
      rtInfo: createInfoJD("test_tree.json"),
      runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
        rtInfo: createInfoJD("test_schema"),
        fields: [{id: 2, key: "title", type: "str"}],
        runes: [{id: 1, name: "folder", fields: [2], parentIds: [0, 1], childIds: [1]}]
      },
      data: [{rune: 1, stave: "root", title: "Root Folder"}]
    };

    const tree = new RuneTree(docJD);
    expect(tree).toBeInstanceOf(RuneTree);
    expect(tree.data).toHaveLength(1);

    const root = tree.data[0];
    expect(root).toBeInstanceOf(RuneData);
    expect(root.stave).toBe("root");
    expect(root.rune).toBe("folder");
    expect(root.runeId).toBe(1);
    expect(root.isRune("folder")).toBe(true);
    expect(root.isRune(1)).toBe(true);
    expect(root).not.toHaveProperty("sdChildren");
    expect(tree).not.toHaveProperty("sdInfo");
    expect(root.getKey("title").value).toBe("Root Folder");

    const addResult = tree.addBranch("/root", {rune: 1, stave: "subfolder", title: "Nested"});
    expect(addResult.ok).toBe(true);
    expect(root.hasBranches).toBe(true);
    expect(root.branches).toHaveLength(1);

    const child = tree.getBranch("/root/subfolder").value;
    expect(child).toBeInstanceOf(RuneData);
    expect(child.stave).toBe("subfolder");
    expect(child.rune).toBe("folder");
    expect(child.runeId).toBe(1);
  });

  test("tryCreateRuneTree and tryCreateRuneSet factory functions work as expected", () => {
    const validDesc = { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
      rtInfo: createInfoJD("schema"),
      fields: [{id: 2, key: "title", type: "str"}],
      runes: [{id: 1, name: "folder", fields: [2]}]
    };

    const setRes = tryCreateRuneSet(validDesc);
    expect(setRes.ok).toBe(true);
    expect(setRes.value).toBeInstanceOf(RuneSet);

    const treeRes = tryCreateRuneTree({
      $id: "https://schemas.runetree.dev/rtj/v1/runetree-schema.json",
      rtInfo: createInfoJD("tree.json"),
      runeSet: validDesc,
      data: [{rune: 1, stave: "folder1"}]
    });
    expect(treeRes.ok).toBe(true);
    expect(treeRes.value).toBeInstanceOf(RuneTree);
  });

  test("public construction rejects legacy SDJ shapes", () => {
    const legacySet = {sdInfo: createInfoJD("legacy"), items: [], graph: []};
    expect(() => new RuneSet(legacySet)).toThrow();
    expect(tryCreateRuneSet(legacySet).ok).toBe(false);
    expect(() => new RuneField({sdId: 2, sdKey: "title", type: "str"})).toThrow();
    expect(() => new Rune({sdId: 1, sdKey: "entry"})).toThrow();
    const legacyTree = {sdInfo: createInfoJD("legacy.rtj"), description: legacySet, data: []};
    expect(() => new RuneTree(legacyTree)).toThrow();
    expect(tryCreateRuneTree(legacyTree).ok).toBe(false);
  });

  test("public snapshots, rules, subclass factories, and restoration use RTJ", () => {
    const definition = { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
      rtInfo: createInfoJD("entry_set"),
      fields: [{id: 2, key: "title", type: "str", required: true}],
      runes: [{id: 1, name: "entry", fields: [2]}]
    };
    const rules = resolveRuneSetRules(definition);
    expect(rules.snapshot()).toEqual(new RuneSet(definition).toRTJ());
    expect(rules.fields[0]).toMatchObject({id: 2, key: "title", required: true});
    expect(rules.runes[0]).toMatchObject({id: 1, name: "entry", fieldIds: [2]});

    class CustomNode extends RuneData {
      prepareTitle(title) {
        return this.prepareSetKey("title", title);
      }
    }
    class CustomTree extends RuneTree {
      createDataNode(data, rune, parent) {
        expect(data).toHaveProperty("stave");
        expect(data).toHaveProperty("rune", 1);
        expect(data).not.toHaveProperty("sdId");
        return new CustomNode(data, rune, parent);
      }
      restore(snapshot) {
        return this.prepareRestoreDocumentWithInsertions(snapshot, [{path: "/record", node: this.data[0]}]);
      }
    }
    const tree = new CustomTree({
      rtInfo: createInfoJD("entries.rtj"),
      runeSet: definition,
      data: [{stave: "record", rune: 1, title: "An entry"}]
    });
    const snapshot = JSON.parse(JSON.stringify(tree));
    expect(snapshot).toEqual(tree.toRTJ());
    expect(tree.runeSet.getRune(1)).not.toHaveProperty("limiter");
    expect(tree.runeSet.getField(2)).not.toHaveProperty("sdId");
    expect(tree.data[0]).not.toHaveProperty("sdKey");
    expect(tree.data[0].data).toEqual(snapshot.data[0]);
    expect(tree.data[0].runeDefinition.isData(snapshot.data[0])).toBe(true);
    const update = tree.data[0].prepareTitle("Updated");
    if (!update.ok) throw update.error;
    expect(update.value.before).toEqual(snapshot.data[0]);
    expect(update.value.after).toEqual({...snapshot.data[0], title: "Updated"});
    const restored = tree.restore(snapshot);
    if (!restored.ok) throw restored.error;
    expect(() => new RuneData({rune: 1, stave: "old"}, tree.runeSet.getRune(1))).toThrow();
  });
});
