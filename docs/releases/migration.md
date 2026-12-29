---
title: Migration notes
description: Upgrading between runetree releases — 0.9.6 to 0.9.7 (stricter enforce mode, document metadata, isInfo), 0.9.5-beta.3 to 0.9.6 (expectation options, version predicates, synchronous manage, reorder diagnostics), 0.9.5-beta.2 to 0.9.5-beta.3 (per-record checks), and 0.9.4-alpha.1 to 0.9.5-beta.2, including the builder's move to runetree-utils/builder, constructor type inference, addBranch/deleteBranch/getRootStaves renames, leading-slash node.path, node-returning add operations, required record metadata in files, and rune/stave field constraints.
section: releases
keywords: [migration, beta, upgrade, 0.9.7, 0.9.6, expect, expectMode, versionPolicy, reorderBranch, defineRuneSet, runetree-utils/builder, addBranch, deleteBranch, getRootStaves, inference, TypedRuneData, prepareAddBranch, rtInfo, dataInfo, setNameLang]
---

# Migration notes

> **Historical record.** Earlier packages and contracts are unsupported. Current documentation starts at [0.9.7](../reference/compatibility.md); see [current evidence](../reference/evidence.md). Statements below retain their original dated applicability and do not establish current support or instructions.

Each section covers one upgrade step; apply them in order when skipping releases. Every change is also listed in the [CHANGELOG](../../CHANGELOG.md). `runetree-utils` releases in lockstep with core: upgrade both to the same version.

## 0.9.6 to 0.9.7

```sh
npm install --save-exact runetree@0.9.7 runetree-utils@0.9.7
```

Some input that 0.9.6 accepted is now rejected, mostly where RTJ v1 already required it:

- **`expectMode: "enforce"` checks the embedded RuneSet.** A document whose embedded RuneSet is invalid on its own, such as an inheritance diamond or a Rune ID gap, fails with `doc.runeset.init`. Records-only input without a `runeSet` is unaffected.
- **`enforce` requires node metadata.** Portable readers reject a node without `rtInfo` when its Rune has `dataInfo: true` in either the embedded RuneSet or `expect` (`record.info.required`). Earlier, a Rune tracked only by `expect` got generated metadata.
- **Constructors need document metadata.** `new RuneTree` and `tryCreateRuneTree` reject a document whose `rtInfo` is missing or invalid (`doc.input`). `{name}` still creates new metadata.
- **`isInfo` checks stored metadata only.** It returns `false` for the all-zero identity and, with `compact = true`, for reserved node names.
- **Mismatch errors come first.** With `expect` in `"exact"` mode, a file with both different rules and invalid nodes now reports `expect.mismatch` instead of the node error.
- **TypeScript.** `RuneTreeJD.data` is required. Patches for `updateBranch`, `updateKeys` and `draft.update` accept an optional `rtInfo`.
- **Error messages.** Path segments that are not plain identifiers are quoted and unsafe characters escaped. `context.path` and `context.args` keep their values.
- **Extension.** `resolveRuneSetRules` returns constraints in canonical export form, without no-op keywords or duplicate enum choices.

## 0.9.5-beta.3 to 0.9.6

`0.9.6` is still an API beta, published under the `beta` tag; only the version format changed (no prerelease suffix).

```sh
npm install --save-exact runetree@0.9.6 runetree-utils@0.9.6
```

- **Expectation options need `expect`.** `tryCreateRuneTree` and the portable loaders reject `expectMode` or `versionPolicy` without an `expect` RuneSet (`options.expect.required`, `config_error`). Earlier betas ignored them and loaded the file without pinning. An option whose value is `undefined` counts as not given, so optional configuration still passes through unchanged:

  ```ts
  // Loads unpinned when config.trustedRuneSet is undefined; pinned otherwise.
  tryParsePortableRuneTree(bytes, {expect: config.trustedRuneSet});
  // Fails with options.expect.required when config.trustedRuneSet is undefined.
  tryParsePortableRuneTree(bytes, {expect: config.trustedRuneSet, expectMode: "exact"});
  ```

- **Version predicates return booleans.** A `versionPolicy` function must return `true` or `false` synchronously. Other results fail with `options.version-policy.result`; a predicate that throws fails with `options.version-policy.failed` (both `config_error`) inside the returned `Result`.
- **`manage()` callbacks are synchronous.** TypeScript now rejects a callback that returns a promise. At runtime such a callback still fails with `tree.manage.async`, and its rejected promise is handled rather than surfacing as an unhandled rejection.
- **Reorder diagnostics.** Every invalid `reorderBranch` or draft `reorder` index fails with `tree.reorder.index` (`operation_illegal`, argument `max`), and `context.path` names the node. Previously negative and fractional indexes gave `tree.reorder.index` with `operation_failed`, and indexes past the end gave `tree.move.index`. Update code that matched either form.
- **Placement checks.** Per-node placement validators reject a parent whose Rune ID is not in the RuneSet (`structure.parent.unknown`, `data_structure`).
- **Schema instantiation.** `tryInstantiateDataDocument` rejects accessors and symbol-keyed properties in candidate nodes instead of normalizing them, and applies processing budgets before copying.
- **Expected RuneSet caching.** An `expect` RuneSet is cached only when its whole object graph is frozen, so edits to nested rules of a shallow-frozen definition are honored on later loads.
- **Performance.** Structural edits under large parents are much faster; no code changes are needed. See [Performance](../reference/performance.md#structural-edit-improvements).
- **runetree-utils.** `runetree-utils@0.9.6` declares `runetree` as a `^0.9.6` peer dependency instead of an exact pin. Its TypeScript codegen now types `stave` as `` `rtIdx${number}` `` for Runes that sit only under indexed parents, so nodes typed with the generated interfaces must use position keys there.

## 0.9.5-beta.2 to 0.9.5-beta.3

- **Per-record checks.** `IRune` `validateData` (and `isData`/`assertData`) applies record construction's own-record rules: a valid record `stave`, a structural `rune` id, and, when present, compact `rtInfo` whose `name` is the stave.
- **Duplicate sibling staves.** `IRune` `validateStruct` (and `isStruct`/`assertStruct`) rejects duplicate staves among a record's direct children with `record.children.duplicate`. Documents with duplicate sibling staves were already rejected; the load error now names that rule under `record.structure`.

## 0.9.4-alpha.1 to 0.9.5-beta.2

These notes cover upgrading from published `runetree@0.9.4-alpha.1` to `0.9.5-beta.2`, the first beta to be published (2026-12-11). It includes every change of the unpublished `0.9.4-alpha.2` and `0.9.5-beta.1` candidates. Since 2026-12-11 npm `latest` follows the beta, so an unpinned `npm install runetree` receives these changes. Start with the import and API changes below, then check [File, metadata and error changes](#file-metadata-and-error-changes) against your saved files. Every change is listed in the [CHANGELOG](../../CHANGELOG.md).

### The shorthand builder moved to `runetree-utils/builder`

From `0.9.5-beta.2`, core no longer exports the code-first builder. Install [`runetree-utils`](https://github.com/runetree/runetree-ts-utils) and change the import; behavior, errors (including rule IDs and messages) and inferred types are unchanged, and `defineRuneSet` still returns a core `RuneSet`.

```ts
// before
import {defineRuneSet, normalizeFieldType, compileFieldConstraints} from "runetree";
// after
import {defineRuneSet, normalizeFieldType, compileFieldConstraints} from "runetree-utils/builder";
```

| Moved export | Kind |
| --- | --- |
| `defineRuneSet`, `normalizeFieldType`, `compileFieldConstraints` | Functions |
| `RuneRulesShorthand`, `FieldType`, `FieldDefinitionOptions`, `RuneDeclaration`, `RuneEntries`, `DeclarationOfEntries`, `RuneSetDeclaration`, `ModelOfDeclaration` | Types |

- **Error rules:** the 17 `builder.*` rules and `internal.builder.incomplete` are now owned by `runetree-utils`. They no longer appear in `runetree/error-rules.json` or [Error rules](../reference/errors.md); `runetree-utils/errors` still formats them, and they are still `RuneTreeError` instances with the same codes.
- **Without the builder:** write RuneSet JSON for `tryCreateRuneSet` or a schema-only `.rtj` file (as the [README quickstart](../../README.md#install-and-run) does), or use `typedRuneSet` for literal TypeScript inference. Declarations written as RuneSet JSON have no builder defaults: fields are optional unless `required: true`, and no length or count bounds are added. To keep an existing builder schema byte for byte, save `defineRuneSet(...).toRTJ()` once and use that JSON.
- Core keeps symbolic `RuneSetInput` (rune names in `parents`/`branches`/`extends`) accepted by `new RuneSet` and `RuneTree`.

### Summary of API changes

- `new RuneTree(rules)` preserves the schema model inferred by `typedRuneSet` or by `defineRuneSet` (now in `runetree-utils/builder`).
- `tree.addData` / `draft.addData` renamed to `addBranch`; `getRootKeys` renamed to `getRootStaves`; `draft.remove` renamed to `deleteBranch`; `draft.reorder(path, index)` added.
- `node.remove` and `canonicalPath` removed; `node.path` and `runetree/extend` protocol paths (`PreparedMutation`, `NodeLocation`, `ReindexedChild`, `MetadataChange`, `RestorationBinding`) always include a leading `/` (with `"/"` for document root).
- `tree.updateBranch(path, patch, overwrite?)` and `node.updateBranch(childRef, patch, overwrite?)` align with `deleteBranch`/`renameBranch`/`moveBranch`/`reorderBranch` by taking the target path or child reference first. Both `node.updateBranch` and `node.deleteBranch` accept numeric indexes on indexed parents (`childKeys: "indexed"`).
- `addBranch` (and `prepareAddRoot` / `prepareAddBranch`) returns the created live node (`Result<IRuneData>` or `Result<TypedRuneData<...>>`) instead of `Result<boolean>`.
- `RUNETREE_SCHEMA` is now a `string` (matching `RUNE_SET_SCHEMA`) instead of `string[]`; `RuneFieldType`, `RuneTreeErrorCode`, and `RuneMutation` are frozen; `RuneSet` is read-only after construction (runtime setters removed).
- `defineRuneSet` (now in `runetree-utils/builder`) throws `builder.rune.relation-conflict` if both `canContain` and `branches`, or both `mustBeInside` and `parents`, are supplied on the same rune. `tree.manage()` returns `resultOk(undefined)` when the callback returns `undefined`.

### Construct a schema-aware tree

`new RuneTree(rules)` now preserves the model inferred by `defineRuneSet` (from `runetree-utils/builder`) or `typedRuneSet`, matching the typed factory and expected-schema loader path. There is still one runtime `RuneTree` class; subclass factories, `instanceof`, runtime validation, and numeric RTJ IDs are unchanged.

```ts
import {RuneTree} from "runetree";
import {defineRuneSet} from "runetree-utils/builder";

const rules = defineRuneSet("taskRules", [
  {taskList: {childKeys: "indexed", branches: ["task"], fields: {name: "str"}}},
  {task: {parents: ["taskList"], fields: {
    title: "str", done: "bool", note: {type: "str", required: false},
  }}},
]);
const tree = new RuneTree(rules);
const list = tree.addBranch("/", {rune: "taskList", stave: "weekend", name: "Weekend"}).unwrap();
const task = list.addBranch({rune: "task", stave: "rtIdxN", title: "Buy milk", done: false}).unwrap();
const done: boolean = task.getKey("done").unwrap();
const note: string | undefined = task.getKey("note").unwrap();
task.setKey("done", true).unwrap();
console.log(done, note, task.rune, task.toRTJ().rune);
```

For this schema, the last line prints `false undefined task 1`: live `.rune` is the name, while `.runeId` and exported `rune` are numeric. `done` holds the previously read boolean and does not track later edits.

TypeScript rejects unknown runes/fields, missing required fields, extra fields, wrong value types, and removing required fields on this path. JavaScript and external data still receive full runtime validation. An arbitrary dynamic path does not prove a record's type—narrow with `Array.isArray` and `node.isRune("task")` before accessing task-specific fields (`findAll("task")` retains the known task type).

Name-based inputs also work through the typed factory, child updates, and typed drafts. Draft `get` requires the same rune guard for dynamic paths; prefer editing the known node returned by `draft.addBranch` when possible. Draft `set`/`update` on an unknown path allow only keys/values safe across the possible record types.

Builder-generated numeric IDs remain broad `number` at compile time, so typed live calls use rune names. Explicit-ID `typedRuneSet` literals also retain known numeric-ID inputs. General trees built from unbranded runtime definitions still accept numeric IDs and validate at runtime. File-shaped exports/loaders continue using numeric IDs; no schema bytes or file semantics changed.

### Keep inferred node types at integration boundaries

Let `const task = ...unwrap()` retain its inferred schema-aware type. Assigning a schema-specific node to the general mutable `IRuneData` interface can fail because the general interface permits operations outside that schema. Use the inferred type or an appropriate `TypedRuneData` model instead. Integrations that intentionally use the general runtime can continue constructing a general tree from `rules.toRTJ()`.

### Add operations return their live node

`tree.addBranch(parentPath, record)` and `node.addBranch(record)` now return `Result<IRuneData>` (or `Result<TypedRuneData<...>>` on the inferred API), containing the actual node created by the mutation (including its resolved indexed stave).

Before:

```js
tree.addData("/weekend", record).unwrap();
const task = tree.getBranch("/weekend/rtIdx0").unwrap();
```

Now:

```js
const task = tree.addBranch("/weekend", record).unwrap();
```

Code checking `.ok`, `.error`, or ignoring the success value continues working. Update code that compares `.value`/`unwrap()` with `true` or assigns it to a `boolean`. `setKey`, update, move, and other boolean-returning methods keep their existing return contracts.

A downstream command service promising `Result<boolean>` should adapt the add result at its boundary:

```js
import {resultOk} from "runetree";
// Inside a command that still promises Result<boolean>:
const added = tree.addBranch(parentPath, record);
return added.ok ? resultOk(true) : added;
```

The protected hooks `prepareAddRoot` and `prepareAddBranch` now prepare `IRuneData` results as well; extensions overriding them must update their signatures (see [Extending RuneTree](../trees/extending.md)).

The returned node preserves object identity across supported moves and reorders even if reentrant subscribers move or remove it before `addBranch` returns. A later save/reload creates new runtime objects—use an application-owned ID field for durable identity across files.

### File, metadata and error changes

These changes follow the RTJ v1 contract, frozen as `rtj-v1-2026-12-12` from candidate `rtj-v1-2026-12-10`. Re-check representative saved files and any code that writes record metadata.

- **No constraints on `rune` and `stave` fields:** user fields of these system types accept no `constraint` (numeric, length, `enum` or `const`), like vectors. A RuneSet that declares one is rejected, by the RuneSet JSON Schema too. Declare `int32` or `str` when you need bounds or choices.
- **Record metadata is required in files:** every stored record of a rune with `dataInfo: true` must carry `rtInfo`. Portable readers reject a record without it (`record.info.required`) and no longer create metadata while reading. Hand-written or generated files must include it; `createInfoJD(stave, true)` builds valid record metadata. Constructors and editing APIs still create it.
- **Supplied metadata on updates:** `updateBranch`, `updateKeys` and `draft.update` apply a supplied `rtInfo` instead of ignoring it. The same identity advances only `modified`, a different identity replaces the identity and `created`, and the all-zero identity creates new metadata. Invalid or mismatched metadata fails the update (`record.update.info-invalid`, `record.update.info-name`). See [Record metadata on edits](../trees/editing.md#record-metadata-on-edits).
- **`rtIdxN` appends:** an `rtIdxN` append under an indexed parent rejects any supplied `rtInfo`, including the all-zero identity (`record.child.append-info`). Omit it.
- **Re-indexed siblings:** after a move or reorder under an indexed parent, renumbered siblings change only their metadata `name`; their `modified` stays unchanged, as for deletes. The moved record itself still advances `modified`.
- **`setNameLang`:** an invalid name or language returns `invalid_jd` (rules `doc.name.set`, `doc.lang.set`) instead of `internal_validator`.
- **`value.builtin`:** now thrown as a plain `TypeError`, not a `RuneTreeError`. Code that caught it by error code should catch `TypeError`.
- **New strict readers:** `tryParsePortableRuneSet` and `tryCreatePortableRuneSet` read standalone RuneSet JSON. `tryValidatePortableRuneTree` now also checks shared declaration rules, structural ID ranges, shallow field values and record metadata names.

[API reference](../reference/api.md) · [Qualification](qualification.md) · [Installation](installation.md) · [Documentation index](../README.md).
