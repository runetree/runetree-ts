---
title: Workspace tutorial
description: Hands-on tutorial for adding nested records, observing rejected edits, and saving and reopening RTJ files.
section: guides
keywords: [tutorial, workspace, quickstart, nested, addBranch, tryParsePortableRuneTree, expect, rtIdxN]
---

# Workspace tutorial

Start with the [README first run](../../README.md#install-and-run). Keep its `workspace.mjs`, installed package, and saved `workspace.rtj` in the same working directory. That example uses a deliberately small two-rune schema; the packaged [projectWorkspace.rtj](../../examples/projectWorkspace.rtj) is a separate, larger workspace schema, not interchangeable with `taskRunes`.

## Add nested work and reject misplaced work

Save this as `workspace-next.mjs`. Importing `workspace.mjs` reruns the first example, resets its saved file, and prints its three output lines before this tutorial runs.

```js
// workspace-next.mjs
import "./workspace.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { tryParsePortableRuneTree, tryParseSchemaDocument } from "runetree";

// Application-owned rules from taskRunes.rtj, not rules obtained from the uploaded file.
const taskRunes = tryParseSchemaDocument(readFileSync("taskRunes.rtj")).unwrap().runeSet;
const tree = tryParsePortableRuneTree(readFileSync("workspace.rtj"), {
  expect: taskRunes,
}).unwrap();
const candidate = { rune: "task", stave: "rtIdxN", title: "Wash car", done: false };
tree.addBranch("/weekend", candidate).unwrap();

// The same task type cannot sit at the document root.
const before = JSON.stringify(tree.toRTJ());
const rejected = tree.addBranch("/", { ...candidate, stave: "washCar" });
if (!rejected.ok) {
  console.log(`Cannot add task at root: ${rejected.error.context.rule}`);
  console.log("Choose a task list as the destination, then retry.");
}
console.log(`Rejected add preserved document: ${before === JSON.stringify(tree.toRTJ())}`);

const task = tree.getBranch("/weekend/rtIdx1").unwrap();
if (Array.isArray(task)) throw new Error("Expected one task");
console.log(`Nested task: ${task.getKey("title").unwrap()}`);
writeFileSync("workspace-next.rtj", JSON.stringify(tree.toRTJ(), null, 2));
const reopened = tryParsePortableRuneTree(readFileSync("workspace-next.rtj"), {
  expect: taskRunes,
}).unwrap();
console.log(`Reopened tasks: ${reopened.findAll("task").length}`);
```

Run `node workspace-next.mjs`. After the first example's output, it prints:

```text
Cannot add task at root: record.structure
Choose a task list as the destination, then retry.
Rejected add preserved document: true
Nested task: Wash car
Reopened tasks: 2
```

The saved `workspace-next.rtj` contains this `data` excerpt. Rune IDs are numeric in files: `taskRunes.rtj` gives `task` ID 1 and `taskList` ID 2.

```json
"data": [
  {
    "rune": 2,
    "stave": "weekend",
    "name": "Weekend chores",
    "branches": [
      { "rune": 1, "stave": "rtIdx0", "title": "Buy groceries", "done": true },
      { "rune": 1, "stave": "rtIdx1", "title": "Wash car", "done": false }
    ]
  }
]
```

`/weekend/1` also selects the second child. An indexed stave is a current position, not a durable identity: removing or moving siblings can renumber it. Retain a separate application ID field when a task needs identity across reordering.

## Explore the larger fixture

In a source checkout or installed package, [projectWorkspace.rtj](../../examples/projectWorkspace.rtj) demonstrates a workspace with multiple record types and nested placement. Inspect its `runeSet.runes` and numeric `parentIds`/`childIds` before editing it. Its embedded rules explain the file but do not establish your application's trust: retain a reviewed copy of that RuneSet and supply it as `expect` when accepting files of that schema. Do not load it against the unrelated two-rune definition above.

Next: [RuneSet authoring](../runesets/runesets.md), [editing trees](../trees/editing.md), or [loading and persistence](../trees/persistence.md). [Documentation index](../README.md).
