// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {describe, expect, test, vi} from "vitest";
import {
  RuneTree,
  RuneData,
  RuneSet,
  resultError,
  createInfoJD
} from "../../src/index.ts";

describe("Phase 3 4.C: Transactional Manage Blocks (tree.manage)", () => {
  const schema = new RuneSet({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
    rtInfo: createInfoJD("manage_schema"),
    fields: [
      {id: 2, key: "title", type: "str"},
      {id: 3, key: "status", type: "str"}
    ],
    runes: [
      {id: 1, name: "folder",  parentIds: [0, 1], childIds: [1, 2], fields: [2, 3]},
      {id: 2, name: "task",  parentIds: [1], fields: [2, 3]}
    ]
  });

  function createTestTree() {
    return new RuneTree({
      rtInfo: createInfoJD("manage_test_tree.json"),
      runeSet: schema.toRTJ(),
      data: [
        {
          stave: "workspace",
          rune: 1,
          title: "My Workspace",
          status: "active",
          branches: [
            {
              stave: "task_1",
              rune: 2,
              title: "Old Task",
              status: "pending"
            }
          ]
        }
      ]
    });
  }

  test("nested rollback restores the entry object after replacement at the same path", () => {
    const tree = createTestTree(), path = "/workspace/task_1";
    const original = tree.getBranch(path).value;
    let replacement, retainedDraft;
    const result = tree.manage(outer => {
      outer.set(path, "title", "Outer title");
      const inner = tree.manage(draft => {
        retainedDraft = draft;
        draft.deleteBranch(path);
        expect(original.setKey("title", "Detached title").ok).toBe(true);
        replacement = draft.addBranch("/workspace", {stave: "task_1", rune: 2, title: "Replacement"});
        throw new Error("abort inner");
      });
      expect(inner.ok).toBe(false);
      expect(outer.get(path)).toBe(original);
      expect(original.getKey("title").value).toBe("Outer title");
      expect(() => retainedDraft.get(path)).toThrow("draft.ended");
    });
    expect(result.ok).toBe(true);
    expect(replacement.setKey("title", "Independent title").ok).toBe(true);
    expect(tree.getBranch(path).value).toBe(original);
    expect(original.getKey("title").value).toBe("Outer title");
  });

  test("rejects a thenable callback and rolls back synchronous edits", () => {
    const tree = createTestTree(), path = "/workspace/task_1";
    const original = tree.getBranch(path).value;
    const result = tree.manage(draft => {
      draft.set(path, "title", "Temporary title");
      return Promise.resolve();
    });
    expect(result.ok).toBe(false);
    expect(tree.getBranch(path).value).toBe(original);
    expect(original.getKey("title").value).toBe("Old Task");
  });

  test("tree observers receive ordered committed mutations and successful scopes", () => {
    const tree = createTestTree(), path = "/workspace/task_1", node = tree.getBranch(path).value,
      events = [];
    const stop = tree.subscribe(batch => {
      events.push(batch);
      if (batch.revision === 1) {
        node.setKey("status", "Reentrant");
      }
    });
    node.setKey("title", "First");
    tree.manage(draft => {
      draft.set(path, "title", "Committed");
      tree.manage(inner => {
        inner.set(path, "status", "Discarded");
        throw new Error("abort");
      });
      draft.set(path, "status", "Committed");
    });
    expect(events.map(({revision, kind, effects}) => [revision, kind, effects.length])).toEqual([
      [1, "mutation", 1], [2, "mutation", 1], [3, "transaction", 2]
    ]);
    expect(Object.isFrozen(events[2].effects)).toBe(true);
    stop();
    stop();
    node.setKey("title", "After unsubscribe");
    expect(events).toHaveLength(3);
  });

  test("Stave scopes distinguish child edits, moves, renames, and detached edits", () => {
    const tree = createTestTree(), root = tree.data[0], child = root.branches[0], calls = [];
    tree.addBranch("/workspace", {stave: "folder", rune: 1});
    const folder = root.branches[1];
    root.subscribe(() => calls.push("root"));
    root.subscribe(() => calls.push("root children"), {children: true});
    folder.subscribe(() => calls.push("folder children"), {children: true});
    child.subscribe(() => calls.push("child"));
    expect(calls).toEqual([]);
    expect(tree.moveBranch("/workspace/task_1", "/workspace/folder").ok).toBe(true);
    expect(calls.splice(0).sort()).toEqual(["child", "folder children", "root children"]);
    expect(tree.renameBranch("/workspace/folder/task_1", "renamed").ok).toBe(true);
    expect(calls.splice(0).sort()).toEqual(["child", "folder children"]);
    expect(tree.deleteBranch("/workspace/folder/renamed").ok).toBe(true);
    expect(calls.splice(0).sort()).toEqual(["child", "folder children"]);
    expect(child.setKey("title", "Detached").ok).toBe(true);
    expect(calls).toEqual(["child"]);
  });

  test("same-parent reorder invalidates the immediate child list once", () => {
    const tree = createTestTree(), root = tree.data[0], child = root.branches[0], calls = [];
    tree.addBranch("/workspace", {stave: "task_2", rune: 2});
    root.subscribe(() => calls.push("list"), {children: true});
    child.subscribe(() => calls.push("child"));
    expect(tree.moveBranch("/workspace/task_1", "/workspace", 1).ok).toBe(true);
    expect(root.branches[1]).toBe(child);
    expect(calls).toEqual(["list"]);
  });

  test("listener errors and unsubscription preserve the current delivery snapshot", () => {
    const tree = createTestTree(), node = tree.data[0], events = [], errors = [];
    tree.setObservationErrorHandler(error => { errors.push(error); throw new Error("handler"); });
    node.subscribe(() => { stop(); throw new Error("listener"); });
    const stop = node.subscribe(() => events.push("second"));
    expect(node.setKey("title", "One").ok).toBe(true);
    expect(node.setKey("title", "Two").ok).toBe(true);
    expect(node.setKey("title", "Two").ok).toBe(true);
    expect(events).toEqual(["second"]);
    expect(errors.map(error => error.message)).toEqual(["listener", "listener"]);
  });

  test("subtree payloads are stable when first read after later commits", () => {
    const tree = createTestTree(), effects = [];
    tree.subscribe(batch => effects.push(...batch.effects));
    const result = tree.manage(draft => {
      draft.addBranch("/workspace", {stave: "archive", rune: 1, branches: [
        {stave: "archived", rune: 2, title: "At insertion"}
      ]});
      draft.set("/workspace/archive/archived", "title", "At deletion");
      const removed = draft.deleteBranch("/workspace/archive");
      removed.branches[0].setKey("title", "After deletion");
    });
    expect(result.ok).toBe(true);
    const [add, , remove] = effects;
    expect(typeof Object.getOwnPropertyDescriptor(add, "after").get).toBe("function");
    expect(add.after.branches[0].title).toBe("At insertion");
    expect(remove.before.branches[0].title).toBe("At deletion");
    expect(Object.isFrozen(add.after.branches[0])).toBe(true);
  });

  test("recorder runs before observers and managed validation can reject a batch", () => {
    class RecordedTree extends RuneTree {
      record(listener) { this.setCommitRecorder(listener); }
      validateManagedCommit() { return resultError(new Error("rejected")); }
    }
    const tree = new RecordedTree(createTestTree().toRTJ()), node = tree.data[0], order = [];
    tree.record(() => { order.push("recorder"); throw new Error("recorder error"); });
    tree.subscribe(() => order.push("observer"));
    tree.setObservationErrorHandler(() => {});
    tree.setObservationErrorHandler();
    const report = vi.fn();
    vi.stubGlobal("reportError", report);
    try {
      expect(node.setKey("title", "Committed").ok).toBe(true);
      expect(order).toEqual(["recorder", "observer"]);
      expect(report).toHaveBeenCalledWith(expect.objectContaining({message: "recorder error"}));
      expect(tree.manage(draft => draft.set("/workspace", "title", "Rejected")).ok).toBe(false);
      expect(node.getKey("title").value).toBe("Committed");
      expect(order).toEqual(["recorder", "observer"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("draft resolves inserted nodes and can rename them", () => {
    const tree = createTestTree();
    expect(tree.manage(draft => {
      const lookup = tree.getBranch.bind(tree);
      const lookupInserted = vi.spyOn(tree, "getBranch")
        .mockImplementation(path => path === "/extra" || path === "/extra/task" ? {ok: false} : lookup(path));
      const root = draft.addBranch("/", {stave: "extra", rune: 1});
      lookupInserted.mockImplementation(path => path === "/extra/task" ? {ok: false} : lookup(path));
      const child = draft.addBranch("/extra", {stave: "task", rune: 2});
      lookupInserted.mockRestore();
      draft.rename("/extra/task", "renamed");
      expect(root.branches[0]).toBe(child);
      expect(child.stave).toBe("renamed");
    }).ok).toBe(true);
  });

  test("last Stave registration can be removed and installed again", () => {
    const tree = createTestTree(), node = tree.data[0], calls = [];
    const stop = node.subscribe(() => calls.push("removed"));
    stop();
    node.subscribe(() => calls.push("active"));
    node.setKey("title", "Changed");
    expect(calls).toEqual(["active"]);
  });

  test("a batch committed before unsubscription skips listeners removed before its delivery", () => {
    const tree = createTestTree(), node = tree.data[0], calls = [];
    const stop = tree.subscribe(batch => {
      calls.push(batch.revision);
      if (calls.length === 1) {
        node.setKey("title", "Queued");
        stop();
      }
    });
    node.setKey("title", "First");
    expect(calls).toEqual([1]);
  });

  test("successful manage block applies multi-step mutations and commits", () => {
    const tree = createTestTree();

    const result = tree.manage((draft) => {
      // 1. Add new folder
      const archive = draft.addBranch("/workspace", {stave: "archive", rune: "folder", title: "Archive"});
      expect(archive).toBeInstanceOf(RuneData);
      expect(archive.stave).toBe("archive");

      // 2. Move task_1 into archive
      draft.move("/workspace/task_1", "/workspace/archive");

      // 3. Update task_1 properties
      draft.update("/workspace/archive/task_1", {status: "completed"});

      // 4. Add a new task in workspace
      draft.addBranch("/workspace", {stave: "task_2", rune: 2, title: "Next Task", status: "in_progress"});

      return "transaction_done";
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe("transaction_done");

    // Verify mutations committed to live tree
    const archiveNode = tree.getBranch("/workspace/archive").value;
    expect(archiveNode).toBeDefined();
    expect(archiveNode.branches).toHaveLength(1);

    const task1 = tree.getBranch("/workspace/archive/task_1").value;
    expect(task1.getKey("status").value).toBe("completed");

    const task2 = tree.getBranch("/workspace/task_2").value;
    expect(task2.getKey("title").value).toBe("Next Task");
  });

  test("manage block rolls back completely when an operation throws or schema validation fails", () => {
    const tree = createTestTree();
    const originalJSON = JSON.stringify(tree[STORAGE_SNAPSHOT]());

    const result = tree.manage((draft) => {
      // 1. Add a valid node
      draft.addBranch("/workspace", {stave: "temp_folder", rune: "folder", title: "Temp"});
      expect(tree.getBranch("/workspace/temp_folder").ok).toBe(true);

      // 2. Perform illegal operation: add non-existent Rune archetype
      draft.addBranch("/workspace/temp_folder", {stave: "bad_node", rune: "NonExistentRune"});
    });

    expect(result.ok).toBe(false);

    // Verify tree topology and state rolled back completely
    expect(tree.getBranch("/workspace/temp_folder").ok).toBe(false);
    expect(JSON.stringify(tree[STORAGE_SNAPSHOT]())).toBe(originalJSON);
  });

  test("manage block rolls back when duplicate sibling key is inserted", () => {
    const tree = createTestTree();
    const originalJSON = JSON.stringify(tree[STORAGE_SNAPSHOT]());

    const result = tree.manage((draft) => {
      draft.addBranch("/workspace", {stave: "step1", rune: "folder"});
      // Duplicate stave 'task_1' under workspace
      draft.addBranch("/workspace", {stave: "task_1", rune: "task"});
    });

    expect(result.ok).toBe(false);
    expect(tree.getBranch("/workspace/step1").ok).toBe(false);
    expect(JSON.stringify(tree[STORAGE_SNAPSHOT]())).toBe(originalJSON);
  });

  test("manage block rolls back when scope function returns a failed Result", () => {
    const tree = createTestTree();
    const originalJSON = JSON.stringify(tree[STORAGE_SNAPSHOT]());

    const result = tree.manage((draft) => {
      draft.addBranch("/workspace", {stave: "temporary", rune: "folder"});
      return {ok: false, error: new Error("Custom rollback requested")};
    });

    expect(result.ok).toBe(false);
    expect(tree.getBranch("/workspace/temporary").ok).toBe(false);
    expect(JSON.stringify(tree[STORAGE_SNAPSHOT]())).toBe(originalJSON);
  });

  test("updateBranch accepts patch with stave only or symbolic rune and rejects mismatched rune", () => {
    const tree = createTestTree();

    // Update root child via tree.updateBranch("/workspace", ...) without stave or rune
    const rootPatch = tree.updateBranch("/workspace", {title: "Updated Workspace"});
    expect(rootPatch.ok).toBe(true);
    expect(tree.getBranch("/workspace").value.getKey("title").value).toBe("Updated Workspace");
    // Root collection path "/" is rejected
    expect(tree.updateBranch(".", {stave: "workspace", title: "Nope"}).ok).toBe(false);

    // Update nested child via parent.updateBranch without rune or stave
    const workspace = tree.getBranch("/workspace").value;
    const childPatch = workspace.updateBranch("task_1", {title: "Updated Task"});
    expect(childPatch.ok).toBe(true);
    expect(tree.getBranch("/workspace/task_1").value.getKey("title").value).toBe("Updated Task");

    // Update with symbolic rune name succeeds
    const symPatch = workspace.updateBranch("task_1", {rune: "task", status: "done"});
    expect(symPatch.ok).toBe(true);
    expect(tree.getBranch("/workspace/task_1").value.getKey("status").value).toBe("done");

    // Update with mismatched rune fails
    const badRune = workspace.updateBranch("task_1", {rune: "folder", title: "Bad"});
    expect(badRune.ok).toBe(false);

    // draft.reorder commits and rolls back atomically
    const reorderRes = tree.manage((draft) => {
      draft.addBranch("/workspace", {stave: "task_2", rune: "task", title: "Second Task"});
      draft.reorder("/workspace/task_2", 0);
    });
    expect(reorderRes.ok).toBe(true);
    expect(workspace.getBranchStaves()).toEqual(["task_2", "task_1"]);

    const badReorder = tree.manage((draft) => {
      draft.reorder("/workspace/task_2", 1);
      draft.reorder("/workspace/task_2", 99);
    });
    expect(badReorder.ok).toBe(false);
    expect(workspace.getBranchStaves()).toEqual(["task_2", "task_1"]);
  });

  test("draft.move rejects nonexistent destination and supports dot notation and root", () => {
    const tree = createTestTree();

    // Moving to nonexistent path fails instead of silently moving to parent
    const badMove = tree.manage((draft) => {
      draft.addBranch("/workspace", {stave: "archive", rune: "folder", title: "Archive"});
      draft.move("/workspace/task_1", "/workspace/archive/nonexistent");
    });
    expect(badMove.ok).toBe(false);

    // Dot-notation move succeeds
    const dotMove = tree.manage((draft) => {
      draft.addBranch(".workspace", {stave: "archive", rune: "folder", title: "Archive"});
      draft.move(".workspace.task_1", ".workspace.archive");
    });
    expect(dotMove.ok).toBe(true);
    expect(tree.getBranch("/workspace/archive/task_1").ok).toBe(true);

    // Moving a folder to root "/" succeeds
    const rootMove = tree.manage((draft) => {
      draft.move("/workspace/archive", "/");
    });
    expect(rootMove.ok).toBe(true);
    expect(tree.getBranch("/archive/task_1").ok).toBe(true);
  });

  test("manage finalizes document rtInfo.modified once on outer commit and preserves it on no-op or rollback", () => {
    const start = Date.parse("2026-12-05T12:00:00Z");
    vi.useFakeTimers();
    vi.setSystemTime(start);
    try {
      const tree = createTestTree();
      const batches = [];
      let observedInSubscriber;
      tree.subscribe(batch => {
        batches.push(batch);
        observedInSubscriber = tree.rtInfo.modified;
      });
      expect(tree.rtInfo.modified).toBe(start);

      // Empty transaction preserves modified and returns ResultOk(undefined)
      vi.setSystemTime(start + 1000);
      const emptyResult = tree.manage(() => {});
      expect(emptyResult.ok).toBe(true);
      expect(emptyResult.value).toBeUndefined();
      expect(tree.manage(() => undefined).unwrap()).toBeUndefined();
      expect(tree.rtInfo.modified).toBe(start);
      expect(batches).toHaveLength(0);

      // All-no-op transaction preserves modified
      vi.setSystemTime(start + 2000);
      expect(tree.manage(draft => {
        draft.set("/workspace/task_1", "title", "Old Task");
      }).ok).toBe(true);
      expect(tree.rtInfo.modified).toBe(start);
      expect(batches).toHaveLength(0);

      // Failed transaction rolls back document modified
      vi.setSystemTime(start + 3000);
      expect(tree.manage(draft => {
        draft.set("/workspace/task_1", "title", "Will Rollback");
        throw new Error("abort");
      }).ok).toBe(false);
      expect(tree.rtInfo.modified).toBe(start);
      expect(batches).toHaveLength(0);

      // Multi-edit transaction with nested scope finalizes document modified once at outer commit
      vi.setSystemTime(start + 4000);
      let midOuterModified, afterInnerModified;
      expect(tree.manage(outer => {
        outer.set("/workspace/task_1", "title", "Step 1");
        midOuterModified = tree.rtInfo.modified;
        vi.setSystemTime(start + 5000);
        expect(tree.manage(inner => {
          inner.set("/workspace/task_1", "status", "in_progress");
        }).ok).toBe(true);
        afterInnerModified = tree.rtInfo.modified;
        vi.setSystemTime(start + 6000);
      }).ok).toBe(true);
      expect(midOuterModified).toBe(start);
      expect(afterInnerModified).toBe(start);
      expect(tree.rtInfo.modified).toBe(start + 6000);
      expect(tree.toRTJ().rtInfo.modified).toBe(start + 6000);
      expect(observedInSubscriber).toBe(start + 6000);
      expect(batches).toHaveLength(1);
      expect(batches[0].kind).toBe("transaction");
      expect(batches[0].effects).toHaveLength(2);
      const docMeta = batches[0].effects.at(-1).metadata.filter(entry => entry.path === "/");
      expect(docMeta).toHaveLength(1);
      expect(docMeta[0].before.modified).toBe(start);
      expect(docMeta[0].after.modified).toBe(start + 6000);

      // Transaction that performs real edits and restores starting values still counts as a committed edit
      vi.setSystemTime(start + 7000);
      expect(tree.manage(draft => {
        draft.set("/workspace/task_1", "title", "Temporary");
        draft.set("/workspace/task_1", "title", "Step 1");
      }).ok).toBe(true);
      expect(tree.rtInfo.modified).toBe(start + 7000);
      expect(batches).toHaveLength(2);

      // Rejected validateManagedCommit preserves document modified
      class RejectingTree extends RuneTree {
        validateManagedCommit() { return resultError(new Error("rejected")); }
      }
      const guarded = new RejectingTree(tree.toRTJ());
      guarded.subscribe(() => {});
      vi.setSystemTime(start + 8000);
      expect(guarded.manage(draft => {
        draft.set("/workspace/task_1", "title", "Blocked");
      }).ok).toBe(false);
      expect(guarded.rtInfo.modified).toBe(start + 7000);

      // manage() without any subscribers or recorders still updates document modified
      const silent = createTestTree();
      vi.setSystemTime(start + 9000);
      expect(silent.manage(draft => {
        draft.set("/workspace/task_1", "title", "Silent Commit");
      }).ok).toBe(true);
      expect(silent.rtInfo.modified).toBe(start + 9000);
      expect(silent.toRTJ().rtInfo.modified).toBe(start + 9000);
    } finally {
      vi.useRealTimers();
    }
  });
});
