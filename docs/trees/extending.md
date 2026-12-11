---
title: Extending RuneTree
description: Extend RuneTree safely via runetree/extend using subclass factories, prepare/commit mutation hooks, transaction validation, atomic restoration, and native checks.
section: trees
keywords: [extend, runetree/extend, subclass, createDataNode, executeMutation, prepare, commit, restoration, isNativeDefinition, isNativeData]
---

# Extending RuneTree

Use the `runetree/extend` subpath to build custom node subclasses, commit recorders, undo/redo history restoration, or compiler integrations on top of core's maintained extension protocol.

Do not import unexported `dist/` paths, copy internal storage symbols, or mutate storage fields directly—protected visibility alone does not make internal helpers part of the compatibility contract.

## Maintained extension protocol

Protected methods on `RuneTree` and `RuneData` are called through a subclass, never as public application operations. Their exported types preserve the boundary between preparation, validation, storage commit, and observation:

| Protocol | Maintained hooks and helpers |
| --- | --- |
| Construction | `RuneTree.createDataNode` and `RuneData.createDataNode`; validated owned definitions and parent/node ownership remain mandatory. |
| Mutations | `executeMutation`, the declared operation-specific `prepare*` methods, and `commitPreparedMutation`, with exported `RuneMutation` / `PreparedMutation` types. |
| Managed commits | `validateManagedCommit` and `setCommitRecorder`; validation always precedes publication. |
| Restoration | `prepareRestoreDocumentWithInsertions` and `commitPreparedRestoration`, with exported target-binding and restoration types. |
| Compiler / native inspection | `resolveRuneSetRules`, `assertRuneSetJD`, `compareRuneSets`, `isNativeDefinition`, and `isNativeData`. |

## Subclassing nodes and trees

Override `createDataNode` on **both** `RuneTree` and `RuneData` so both root records and nested children instantiate your node subclass. Supply an owned definition (for example `definition.toRTJ()`) when constructing a custom tree:

```ts
import {RuneTree, RuneData, createInfoJD, RUNE_SET_SCHEMA, tryCreateRuneSet, type RuneDataJD, type IRune} from "runetree";
import {isNativeDefinition} from "runetree/extend";

class AppNode extends RuneData {
  protected override createDataNode(data: RuneDataJD, rune: IRune, parent?: RuneData): RuneData {
    return new AppNode(data, rune, parent);
  }
}
class AppTree extends RuneTree {
  protected override createDataNode(data: RuneDataJD, rune: IRune, parent?: RuneData): RuneData {
    return new AppNode(data, rune, parent);
  }
}
const definition = tryCreateRuneSet({
  $id: RUNE_SET_SCHEMA, rtInfo: createInfoJD("custom"),
  fields: [{id: 2, key: "title", type: "str", required: true}],
  runes: [{id: 1, name: "entry", fields: [2]}],
}).unwrap();
if (!isNativeDefinition(definition)) throw new Error("Expected native definitions");
const tree = new AppTree(definition.toRTJ());
tree.addBranch("/", {rune: "entry", stave: "one", title: "One"}).unwrap();
console.log(tree.getBranch("/one").unwrap() instanceof AppNode); // true
```

## Extension invariants

Extensions must uphold these boundaries:

- **Delegate through the base protocol:** Preserve constructor/factory validation, node ownership, and the prepare → validate → commit → observe lifecycle. Never modify internal storage directly, forge prepared plans, or publish an action before commit succeeds.
- **Single-use, runtime-bound plans:** Prepared mutation and restoration plans are bound to their owning runtime and guard state, are single-use, and cannot gain authority by copying or serialization. Stale or foreign plans fail.
- **Restoration keeps the same RuneSet:** Atomic restoration must target the tree's existing RuneSet, validate the complete proposed document, bind each retained live node to its owner, and explicitly request fresh nodes where needed. It cannot swap in a revised schema.
- **Native checks for fast paths:** Use `isNativeDefinition`, `isNativeData`, and `resolveRuneSetRules` instead of inspecting prototypes or internal storage symbols. Native-only fast paths may refuse subclasses or unsupported topologies.
- **Use one core instance:** Share one compatible `runetree` module instance across extensions so class identity and native checks match (verified on Node across both `import()` and `require(esm)`).
- **Extension state ownership:** An extension's own auxiliary state, persistence format, rollback behavior, and external side effects remain its responsibility.

> [!NOTE]
> Since `0.9.5-beta.2`, `prepareAddRoot` and `prepareAddBranch` return prepared `IRuneData` results instead of booleans; see [Migration notes](../releases/migration.md) before upgrading overrides.

[API reference](../reference/api.md) · [Compatibility](../reference/compatibility.md) · [Migration notes](../releases/migration.md) · [Documentation index](../README.md).
