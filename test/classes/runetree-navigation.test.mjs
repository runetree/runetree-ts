// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from "vitest";
import {
  RuneTree,
  RuneData,
  RuneSet,
  createInfoJD
} from "../../src/index.ts";

describe("Phase 3 4.B: First-Class Tree Navigation & Traversal", () => {
  const schema = new RuneSet({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
    rtInfo: createInfoJD("navigation_schema"),
    fields: [
      {id: 2, key: "title", type: "str"}
    ],
    runes: [
      {id: 1, name: "folder",  parentIds: [0, 1], childIds: [1, 2], fields: [2]},
      {id: 2, name: "item",  parentIds: [1], fields: [2]}
    ]
  });

  function createTestTree() {
    return new RuneTree({
      rtInfo: createInfoJD("nav_tree.json"),
      runeSet: schema.toRTJ(),
      data: [
        {
          stave: "root_dir",
          rune: 1,
          title: "Root Directory",
          branches: [
            {
              stave: "sub_dir",
              rune: 1,
              title: "Sub Directory",
              branches: [
                {
                  stave: "file_a",
                  rune: 2,
                  title: "File A"
                },
                {
                  stave: "file_b",
                  rune: 2,
                  title: "File B"
                }
              ]
            },
            {
              stave: "file_c",
              rune: 2,
              title: "File C"
            }
          ]
        }
      ]
    });
  }

  test("hierarchy references: parent, root, isRoot, and isLeaf", () => {
    const tree = createTestTree();
    const root = tree.data[0];
    const subDir = tree.getBranch("/root_dir/sub_dir").value;
    const fileA = tree.getBranch("/root_dir/sub_dir/file_a").value;
    const fileC = tree.getBranch("/root_dir/file_c").value;

    // isRoot & parent
    expect(root.isRoot).toBe(true);
    expect(root.parent).toBeNull();
    expect(subDir.isRoot).toBe(false);
    expect(subDir.parent).toBe(root);
    expect(fileA.parent).toBe(subDir);
    expect(fileC.parent).toBe(root);

    // root reference
    expect(root.root).toBe(root);
    expect(subDir.root).toBe(root);
    expect(fileA.root).toBe(root);
    expect(fileC.root).toBe(root);

    // isLeaf
    expect(root.isLeaf).toBe(false);
    expect(subDir.isLeaf).toBe(false);
    expect(fileA.isLeaf).toBe(true);
    expect(fileC.isLeaf).toBe(true);

    // path always starts with / and works directly with tree.getBranch
    expect(root.path).toBe("/root_dir");
    expect(subDir.path).toBe("/root_dir/sub_dir");
    expect(fileA.path).toBe("/root_dir/sub_dir/file_a");
    expect("canonicalPath" in root).toBe(false);
    expect(tree.getBranch(fileA.path).value).toBe(fileA);
  });

  test("kinship traversal: ancestors() generator and siblings() collection", () => {
    const tree = createTestTree();
    const root = tree.data[0];
    const subDir = tree.getBranch("/root_dir/sub_dir").value;
    const fileA = tree.getBranch("/root_dir/sub_dir/file_a").value;
    const fileB = tree.getBranch("/root_dir/sub_dir/file_b").value;
    const fileC = tree.getBranch("/root_dir/file_c").value;

    // ancestors() from deep leaf
    const ancestorsA = Array.from(fileA.ancestors());
    expect(ancestorsA).toEqual([subDir, root]);

    // ancestors() from root
    expect(Array.from(root.ancestors())).toEqual([]);

    // siblings(includeSelf = false)
    expect(fileA.siblings()).toEqual([fileB]);
    expect(fileB.siblings()).toEqual([fileA]);
    expect(subDir.siblings()).toEqual([fileC]);

    // siblings(includeSelf = true)
    expect(fileA.siblings(true)).toEqual([fileA, fileB]);
    expect(root.siblings(true)).toEqual([root]);
  });

  test("tree walking: pre-order and post-order traversal with pruning", () => {
    const tree = createTestTree();

    // Pre-order collection
    const preVisited = [];
    tree.walk((node) => {
      preVisited.push(node.stave);
    }, "pre");
    expect(preVisited).toEqual(["root_dir", "sub_dir", "file_a", "file_b", "file_c"]);

    // Post-order collection
    const postVisited = [];
    tree.walk((node) => {
      postVisited.push(node.stave);
    }, "post");
    expect(postVisited).toEqual(["file_a", "file_b", "sub_dir", "file_c", "root_dir"]);

    // Pruning with return false
    const prunedList = [];
    tree.walk((node) => {
      prunedList.push(node.stave);
      if (node.stave === "sub_dir") {
        return false; // Skip sub_dir children
      }
    });
    expect(prunedList).toEqual(["root_dir", "sub_dir", "file_c"]);

    // Context depth
    const depths = [];
    tree.walk((node, ctx) => {
      depths.push({stave: node.stave, depth: ctx.depth});
    });
    expect(depths).toEqual([
      {stave: "root_dir", depth: 0},
      {stave: "sub_dir", depth: 1},
      {stave: "file_a", depth: 2},
      {stave: "file_b", depth: 2},
      {stave: "file_c", depth: 1}
    ]);
  });

  test("query methods: filter(), find(), and findAll()", () => {
    const tree = createTestTree();

    // filter on tree
    const allFiles = tree.filter((node) => node.rune === "item");
    expect(allFiles.map((n) => n.stave)).toEqual(["file_a", "file_b", "file_c"]);

    // find on tree
    const foundB = tree.find((node) => node.stave === "file_b");
    expect(foundB).toBeDefined();
    expect(foundB?.stave).toBe("file_b");

    const notFound = tree.find((node) => node.stave === "non_existent");
    expect(notFound).toBeUndefined();

    // findAll by string name or numeric ID
    const foldersByName = tree.findAll("folder");
    expect(foldersByName.map((n) => n.stave)).toEqual(["root_dir", "sub_dir"]);

    const itemsById = tree.findAll(2);
    expect(itemsById.map((n) => n.stave)).toEqual(["file_a", "file_b", "file_c"]);

    // Subtree queries on RuneData instance
    const subDir = tree.getBranch("/root_dir/sub_dir").value;
    expect(subDir.findAll("item").map((n) => n.stave)).toEqual(["file_a", "file_b"]);
  });
});
