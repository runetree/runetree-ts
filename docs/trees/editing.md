---
title: Reading and editing trees
description: Navigate paths, read and mutate fields and branches, work with indexed children and rtIdxN, group edits in manage() transactions, subscribe to commits, and track rtInfo.modified.
section: trees
keywords: [editing, paths, getBranch, addBranch, updateBranch, deleteBranch, moveBranch, reorderBranch, manage, draft, rollback, subscribe, rtIdxN, modified]
---

# Reading and editing trees

Continue in the [first-run directory](../../README.md#install-and-run). Save the complete example below as `editing.mjs`, then run `node editing.mjs`. Importing `workspace.mjs` resets the first-run file and prints its output before this example.

```js
import "./workspace.mjs";
import { readFileSync } from "node:fs";
import { tryParsePortableRuneTree } from "runetree";

// This local file was just produced by our first-run script.
// For uploads, supply your retained application RuneSet as expect.
const tree = tryParsePortableRuneTree(readFileSync("workspace.rtj")).unwrap();
const list = tree.getBranch("/weekend").unwrap();
if (Array.isArray(list)) throw new Error("Expected a list");
console.log(list.getBranch(0).unwrap().getKey("title").unwrap()); // Buy groceries

tree.addBranch("/", { rune: "taskList", stave: "later", name: "Later" }).unwrap();
tree.addBranch("/weekend", {
  rune: "task", stave: "rtIdxN", title: "Wash car", done: false,
}).unwrap();
tree.updateBranch("/weekend/rtIdx1", { title: "Wash and dry car" }).unwrap();
tree.reorderBranch("/weekend/rtIdx1", 0).unwrap();
tree.moveBranch("/weekend/rtIdx0", "/later").unwrap();
tree.renameBranch("/later", "nextWeek").unwrap();
tree.deleteBranch("/nextWeek/rtIdx0").unwrap();

const before = JSON.stringify(tree.toRTJ());
const failed = tree.manage((draft) => {
  draft.set("/weekend/rtIdx0", "done", false);
  draft.set("/weekend/rtIdx0", "done", "yes"); // rejected: bool required
});
console.log(`Transaction rejected: ${!failed.ok}`);
console.log(`Rolled back: ${JSON.stringify(tree.toRTJ()) === before}`);

let batches = 0;
const unsubscribe = tree.subscribe(() => { batches += 1; });
tree.manage((draft) => {
  draft.set("/weekend/rtIdx0", "done", false);
  draft.addBranch("/weekend", {
    rune: "task", stave: "rtIdxN", title: "Tidy desk", done: false,
  });
}).unwrap();
unsubscribe();
console.log(`Committed batches: ${batches}`); // 1
console.log(`Remaining tasks: ${tree.findAll("task").length}`); // 2
```

The last four lines report `Transaction rejected: true`, `Rolled back: true`, `Committed batches: 1`, and `Remaining tasks: 2`.

## Paths, reads, and traversal

Tree paths start with `/` or `.`. Either alone selects the root record array; a record path such as `/weekend/rtIdx0` selects one record. Narrow `Array.isArray(result.value)` when working with the general `IRuneTree` return type. Node `getBranch(0)` looks up a direct child by numeric position; tree `/weekend/0` also accepts an indexed position (string local key `"0"` is not an alias).

`getKey` returns a `Result`: an unknown field fails, while a declared optional field can successfully return `undefined`. Use `setKey` for one field or `updateKeys` for a record patch. `deleteKey` removes an optional field; required fields cannot be removed, and stored `null` is unsupported. Updates default to `overwrite: false`; replacing fields with `overwrite: true` still requires the resulting record to satisfy required-field rules. `undefined` in a patch removes a declared optional field. A patch key that is not a declared field fails with `field.undeclared` and leaves the record unchanged. `stave` and `rune` may be repeated when they match the target. `branches` is a record-frame key, not a field write; an `rtInfo` in a patch follows [Record metadata on edits](#record-metadata-on-edits).

`tree.updateBranch(path, patch, overwrite = false)` patches the record at `path` (matching `deleteBranch`, `renameBranch`, `moveBranch`, and `reorderBranch`). It accepts either a partial field patch or a whole record object (when `stave` or `rune` are included they must match the target record). On a parent node, `node.updateBranch(childRef, patch, overwrite = false)` patches a direct child selected by stave (or numeric index on indexed parents), while `node.updateKeys(patch)` patches the node itself. Inside `manage()`, use `draft.update(path, patch)`.

`find(predicate)` returns the first match or `undefined`; `filter(predicate)` and `findAll(runeNameOrId)` return arrays. `walk(visitor, "pre" | "post")` visits nodes with traversal context; returning `false` or calling `context.skip()` in pre-order skips that node's descendants. Node traversal is scoped to its subtree.

## Indexed children and `rtIdxN`

Named staves can be renamed if the destination key is available and valid. Indexed children (`childKeys: "indexed"`) use contiguous position-derived keys (`rtIdx0`, `rtIdx1`, …) across all permitted child rune types and automatically renumber after deletes, moves, and reorders. The packaged [indexedReadingQueue.rtj](../../examples/indexedReadingQueue.rtj) demonstrates indexed children. Do not use indexed positions as permanent application identities—add an explicit ID field when identity must survive structural edits.

### Live append with `rtIdxN`

Under an indexed parent, passing `stave: "rtIdxN"` to a direct live add call (`tree.addBranch`, `node.addBranch`, or `draft.addBranch`) appends using the current direct-child count:

- Stored records, commit effects, and exports always receive the resolved concrete key (such as `rtIdx3`).
- Sequential `draft.addBranch` calls see prior draft edits; a rejected add consumes no index and rollback restores state.
- **No `rtInfo`:** an `rtIdxN` append must not carry `rtInfo`. Any supplied `rtInfo` object, including the all-zero identity, fails with `record.child.append-info`, because the stave (and so the metadata `name`) is only known on insertion. Omit it; records of a `dataInfo: true` rune receive new metadata. To supply metadata, add with the concrete next key instead.
- **Live-add only:** Only direct live addition resolves the exact case-sensitive token `rtIdxN`. Construction, portable loading, schema-only instantiation, nested subtree input, patches, restoration/replay, lookup, deletion, rename, and move all require concrete keys. Under a named parent, `rtIdxN` is treated as an ordinary literal stave.

### `rtIdxN` under a named parent

> **Warning:** check the parent's `childKeys` before appending with `rtIdxN`. Root collections are always named, and `childKeys` defaults to `"named"`.

Under a named parent, `rtIdxN` is not an append. The first add succeeds and stores a child whose stave is literally `rtIdxN`; the next `rtIdxN` add to the same parent then fails as a duplicate (`record.child.duplicate`, or `record.root.duplicate` at the root). Concrete keys such as `rtIdx0` are likewise ordinary names under a named parent: they carry no position and are never renumbered. Moving a child from an indexed parent to a named one keeps its `rtIdx<position>` key as such a literal name; rename it afterwards if the name matters.

RTJ v1 defines this behavior, so files that contain these staves are valid and the runtime accepts them. To avoid the mistake:

- Append with `rtIdxN` only where `node.runeDefinition.childKeys === "indexed"`; under named parents, pass a meaningful concrete stave.

## Structural edits and transactions

`moveBranch(path, parentPath, index?)` appends when `index` is omitted; an explicit `index` is the final position after source removal. `reorderBranch(path, index)` changes sibling order. An invalid index fails with `tree.reorder.index` for a reorder and `tree.move.index` for a move; both report the largest valid index as `max`. Retained live record objects preserve their JavaScript identity through supported moves and reorders even when their `path` and `index` change; export/reload constructs new runtime objects.

`deleteBranch` returns the removed record, detached from the tree. A detached record and its descendants can still be read and edited, but those edits never reach the document, and paths describe positions inside the detached subtree: a deleted record reports `isRoot: true`, `parent: null` and a path such as `/name`, which may now name a different live record. Drop retained references to deleted records rather than reusing their paths.

Each structural edit (add, delete, move, reorder, rename) re-checks the whole document, so its cost grows with document size. `getBranch` and `node.branches` return a fresh copy of the sibling list on every call: to visit many children, read `node.branches` once and iterate it rather than calling `getBranch` per index. See [Performance](../reference/performance.md#6-practical-guidance-for-interactive-editors).

All edits enforce placement, fields, counts, and processing limits, and rejected edits leave state unchanged.

`manage(callback)` accepts a synchronous callback and returns its value wrapped in a `Result`:

- Draft methods (`addBranch`, `get`, `set`, `update`, `deleteBranch`, `move`, `reorder`, `rename`) throw when a step fails; let that failure escape the callback so core rolls back the entire transaction.
- Do not use an `async` callback or retain the draft after `manage()` returns.
- Rollback undoes document changes only, not external application I/O or arbitrary callback side effects.

## Subscriptions and `rtInfo.modified`

`tree.subscribe(listener)` delivers committed state as one `RuneTreeCommitBatch` (with an ordered `revision`) per successful effective edit or transaction. Rejected edits, rolled-back transactions, and edits that change neither data nor metadata publish nothing. An equal-value field write can still update tracked record/ancestor metadata and emit a batch whose effect has `changesData: false`, while document `rtInfo.modified` stays unchanged.

- **Delivery order:** Protected commit recorders run before public tree subscribers, which run before affected node subscribers (`node.subscribe(listener, {children: false})`). Reentrant notifications are queued.
- **Error isolation:** Subscriber exceptions are routed to `setObservationErrorHandler(handler?)` and never roll back a committed edit.

### When `rtInfo.modified` updates

RuneTree updates document `rtInfo.modified` (Unix milliseconds) whenever an attached tree commits an effective edit—including field changes on any root or descendant (regardless of `dataInfo`), additions, deletions, renames, moves, reorders, and normalized document name/language changes:

- **Preserved without change:** Equal-value field writes (even when tracked record/ancestor metadata changes and a batch is emitted), genuine no-ops (deleting an absent optional field, same normalized name/language, same location/order), failed or rolled-back edits, reads/exports, subscriptions, and edits to detached subtrees do not advance `rtInfo.modified`.
- **Inside `manage()`:** Document `rtInfo.modified` finalizes once for the outer successful transaction (if it committed at least one data or document name/language change, even if later steps restored starting values; record-metadata-only changes do not advance it) before recorders and subscribers run; nested scopes do not emit separate timestamp updates.
- **Not a revision counter:** Same-millisecond commits can share an equal timestamp; use commit-batch `revision` to order commits.
- **Load & restore:** Loading preserves supplied document metadata (and record metadata on runes with `dataInfo: true`, which portable readers require), and explicit snapshot restoration preserves the restored document's `rtInfo.modified`. Optional per-record `rtInfo.modified` updates on runes that enable `dataInfo`.

Next: [Loading and persistence](persistence.md) · [API reference](../reference/api.md) · [Troubleshooting](../guides/troubleshooting.md) · [Documentation index](../README.md).

### Record metadata on edits

For a rune with `dataInfo: true`, editing APIs create and maintain each record's `rtInfo`. Created metadata has `name` equal to the stave, a new compact identity, and `created`/`modified` set to the edit time. Supplied record metadata is validated exactly like stored metadata (`createInfoJD(stave, true)` builds a valid one), with one exception: the all-zero identity `AAAAAAAAAAAAAAAAAAAAAA` means "create new metadata". Its `name` must equal the record's stave. Malformed metadata fails the edit (`record.update.info-invalid`, `record.update.info-name`) and is never repaired.

| Edit | Supplied `rtInfo` | Result |
| --- | --- | --- |
| Construct, load into a constructor, or `addBranch` | Absent or all-zero identity | New metadata |
| Construct, load into a constructor, or `addBranch` | Valid | Kept as supplied |
| `addBranch` with `stave: "rtIdxN"` under an indexed parent | Any `rtInfo` object | Rejected (`record.child.append-info`) |
| `updateBranch` / `updateKeys` / `draft.update` | Absent | Identity and `created` kept; `modified` follows [When `rtInfo.modified` updates](#when-rtinfomodified-updates) |
| `updateBranch` / `updateKeys` / `draft.update` | Same identity as the record | Only `modified` changes, to the update time |
| `updateBranch` / `updateKeys` / `draft.update` | Different identity | Supplied identity and `created` replace the record's; `modified` becomes the update time |
| `updateBranch` / `updateKeys` / `draft.update` | All-zero identity | New metadata |

On updates, a supplied `modified` is validated but never stored; constructors and adds keep valid supplied metadata as given, including `modified`. On runes without `dataInfo`, supplied metadata is validated and then discarded. Renames set the metadata `name` to the new stave and advance `modified`. Indexed renumbering is required by the RTJ contract and is not an edit of the shifted siblings: their metadata `name` follows the new stave while identity, `created` and `modified` stay unchanged, because their data has not changed. The record that is itself moved or reordered advances `modified`. A metadata-only update reports `changesData: false`; its commit batch carries the before/after metadata.
