---
title: Application API reference
description: Public entry points, Result semantics, RuneTree and RuneData contracts, portable and schema-only loaders, helpers, types, and exported package subpaths.
section: reference
keywords: [api, RuneTree, RuneData, RuneSet, Result, unwrap, tryParsePortableRuneTree, manage, subscribe, subpaths]
---

# Application API reference

This curated reference covers the public application entry points of `runetree`. TypeScript declarations ship with the package. Import application APIs from `runetree`; use `runetree/extend` only for the [maintained extension protocol](../trees/extending.md). Unexported module paths and storage symbols are internal.

For changes between releases, including `0.9.4-alpha.1` to `0.9.5-beta.2` (the builder's move to `runetree-utils/builder`, constructor inference, `addBranch`/`deleteBranch`/`getRootStaves` renames, leading `/` on `node.path`, and node-returning `addBranch`) and `0.9.5-beta.3` to `0.9.6`, see [Migration notes](../releases/migration.md).

## Results and construction

`Result<T>` is `{ok: true, value: T}` or `{ok: false, error: RuneTreeError}`, with `unwrap()` on either variant:

- `unwrap()` returns `value` on success and throws `error` on failure.
- `unwrap(defaultValue)` returns `defaultValue` only when `ok` is `false` (return type `T | Default`). Successful values including `false`, `0`, `""`, and `undefined` are preserved. Explicit `unwrap(undefined)` returns `undefined` on failure, whereas omitting the argument throws. Default expressions are evaluated eagerly, and exceptions thrown before a `Result` is returned are not caught.
- Narrow `.ok` before accessing `.value` or `.error`. `resultOk(value)` and `resultError(error)` construct Results for integrations.

| Export / call | Result and behavior |
| --- | --- |
| `typedRuneSet(literal)` | Validated frozen RuneSet JSON retaining literal types; throws. |
| `defineRuneSet` and the builder types | Moved to [`runetree-utils/builder`](https://github.com/runetree/runetree-ts-utils/blob/main/docs/builder.md) in `0.9.5-beta.2`: `defineRuneSet`, `normalizeFieldType`, `compileFieldConstraints`, `FieldType`, `FieldDefinitionOptions`, `RuneDeclaration`, `RuneEntries`, `DeclarationOfEntries`, `RuneSetDeclaration`, `RuneRulesShorthand`, `ModelOfDeclaration`. See [Migration notes](../releases/migration.md). |
| `new RuneSet(input)` / `tryCreateRuneSet(input)` | Validates an explicit definition; constructor throws, factory returns `Result<IRuneSet>`. |
| `new RuneTree(input, options?)` / `tryCreateRuneTree(input, options?)` | Accepts a RuneSet or full document; constructor throws, factory returns a `Result`. A definition with required roots needs valid complete initial data. |
| `RuneData` | Record class, primarily obtained through a tree. Application code normally uses `addBranch` instead of constructing detached records. |
| `RuneTreeDraft` | Synchronous transaction facade supplied by `tree.manage`; use only during that callback. |

`RuneTreeOptions` configures processing limits and an optional owned RuneSet; `RuneTreeCreateOptions` adds expected-RuneSet policies. Use the portable APIs below for strict file input. See [Authoring RuneSets](../runesets/runesets.md).

## Portable input and schema-only documents

| Function | Return value | Options |
| --- | --- | --- |
| `tryParsePortableRuneTree(textOrBytes, options?)` | `Result<IRuneTree>`; typed overloads retain a supplied typed expected model | `maxBytes`, `limits`, `expect`, `expectMode`, `versionPolicy` |
| `tryCreatePortableRuneTree(object, options?)` | `Result<IRuneTree>`; strict portable representation followed by semantic loading | Same policies except raw `maxBytes` |
| `tryValidatePortableRuneTree(textOrBytes, options?)` | `Result<RuneTreeJD>`; owned JSON after representation and declaration checks; no graph resolution, placement/count checks or stored field execution | `maxBytes`, `limits` |
| `tryParsePortableRuneSet(textOrBytes, options?)` | `Result<IRuneSet>`; strict standalone RuneSet with complete metadata, direct-reference and graph checks | `maxBytes`; fixed RuneSet processing budgets |
| `tryCreatePortableRuneSet(object)` | `Result<IRuneSet>`; the same strict standalone checks on a parsed object | No options; fixed RuneSet processing budgets |
| `tryParseSchemaDocument(textOrBytes, options?)` | `Result<SchemaDocument>` | `maxBytes`, `limits` |
| `tryLoadSchemaDocument(object, options?)` | `Result<SchemaDocument>` | `limits` |
| `tryExtractSchemaDocument(object, options?)` | `Result<SchemaDocument>`; validates populated sources before detaching their schema | `limits` |
| `exportSchemaDocument(schema)` | Detached `RuneTreeJD` with empty data; invalid handles throw | No options |
| `tryInstantiateDataDocument(schema, records, options?)` | `Result<IRuneTree>` after validating complete numeric-ID initial records | `limits`, `expect`, `expectMode`, `versionPolicy` |

`SchemaDocument` exposes `document` (the empty-data envelope) and `runeSet` (the validated definition). `expectMode` defaults to `"exact"` (alternative: `"enforce"`); `versionPolicy` defaults to `"exact"` (alternatives: `"ignore"` or a predicate). See [Saving, loading, and trust boundaries](../trees/persistence.md).

Standalone portable RuneSet readers return a finalized definition without instantiating required root records. `RuneSetParsePortableOptions` contains only `maxBytes`. Constructors/factories for trusted construction retain duplicate-reference normalization and all-zero-identity initialization; strict readers and the extension `assertRuneSetJD` reject those stored representations. Parsed-object readers cannot recover duplicate JSON member names already erased by an earlier `JSON.parse`.

## `RuneTree`

Signatures below omit typed overloads and show general runtime contracts. `RuneDataInput` permits symbolic rune names for live construction; file-shaped `RuneDataJD` uses numeric IDs.

| Member | Contract |
| --- | --- |
| `getBranch(path)` | `Result<IRuneData \| IRuneData[]>`; `/` or `.` selects the root array |
| `getRootStaves()` | Ordered `string[]` of root staves |
| `addBranch(parentPath, record)` | `Result<IRuneData>` (or inferred typed node). Validates and adds a complete record under `parentPath` (`/` or `.` for roots). |
| `updateBranch(path, patch, overwrite = false)` | `Result<boolean>`; patches the target record at `path` (supports partial field patches or full records; rejects `/` or `.`) |
| `deleteBranch(path)` | `Result<IRuneData>` containing the removed record |
| `renameBranch(path, newKey)` | `Result<boolean>`; validates a new named stave |
| `moveBranch(path, parentPath, index?)` | `Result<boolean>`; omitted index appends; explicit index is final position after removal |
| `reorderBranch(path, index)` | `Result<boolean>`; reorders within the same parent |
| `manage(callback)` | `Result<T>` containing the synchronous callback's return; rolls back when a draft step throws or the callback returns a failed `Result` |
| `setNameLang(name, lang?)` | `Result<boolean>`; updates document metadata/language |
| `subscribe(listener)` | Unsubscribe function; listener receives one `RuneTreeCommitBatch` per successful effective commit |
| `setObservationErrorHandler(handler?)` | Handles subscriber exceptions without undoing commits |
| `walk(visitor, order = "pre")` | Traverses records with `WalkContext`; also accepts `"post"` |
| `find(predicate)` | First matching node or `undefined` |
| `filter(predicate)` / `findAll(runeNameOrId)` | Matching node arrays |
| `toRTJ()` | Detached portable `RuneTreeJD` snapshot |
| `data`, `runeSet`, `rtInfo`, `lang` | Read access to roots, definition, metadata, and language; use methods for edits |

Draft methods inside `manage()` are `addBranch(parentPath, record)` (returns the new node), `get(path)` (one node), `set(path, key, value)`, `update(path, patch, overwrite = false)`, `deleteBranch(path)` (removed node), `move(path, parentPath, index?)`, `reorder(path, index)`, and `rename(path, newKey)`. Failed draft operations throw to trigger rollback. See [Editing trees](../trees/editing.md).

## `RuneData`

| Member | Contract |
| --- | --- |
| `getKey(key)` | `Result<JDValue \| undefined>`; unknown keys fail, absent optional keys succeed |
| `setKey(key, value)` | `Result<boolean>`; `undefined` removes an optional field |
| `deleteKey(key)` | `Result<boolean>`; success value says whether a property was removed |
| `updateKeys(patch, overwrite = false)` | `Result<boolean>`; an undeclared field key fails with `field.undeclared` and leaves the record unchanged |
| `getBranch(keyOrIndex)` | `Result<IRuneData>` for a direct child |
| `addBranch(record)` | `Result<IRuneData>` (or inferred typed node) |
| `updateBranch(keyOrIndex, patch, overwrite = false)` | `Result<boolean>`; patches a direct child selected by stave (or numeric index on indexed parents) |
| `deleteBranch(keyOrIndex)` | `Result<IRuneData>`; removes a direct child by stave (or numeric index on indexed parents, auto-reindexing survivors) |
| `getBranchStaves()` | Ordered direct child staves |
| `subscribe(listener, {children: false}?)` | Unsubscribe function; optionally includes descendant changes |
| `walk`, `find`, `filter`, `findAll` | Tree-style traversal scoped to this subtree |
| `ancestors()` / `siblings(includeSelf = false)` | Ancestor iterator / sibling array |
| `isRune(nameOrId)` | Boolean record-type check |
| `isValid()` | Boolean validation check for this record and its subtree |
| `toRTJ(withBranches = false)` | Detached record snapshot (`false` omits child branches; `toJSON()` calls `toRTJ(true)`) |
| `stave`, `rune`, `runeId`, `path`, `index`, `depth` | Identity and current position (`path` always starts with `/` and passes directly to tree path methods) |
| `parent`, `root`, `branches`, `isRoot`, `isLeaf`, `hasBranches` | Tree relationships |
| `rtInfo`, `runeDefinition`, `data` | Metadata (when enabled), rule definition, and record snapshot |

Do not interpret every successful boolean as "the value changed." For example, `setKey` success reports an assignment/removal was applied, while effective no-ops publish no commits. Use returned errors and commit subscriptions for their documented purposes.

## Definition inspection, helpers, and types

`IRuneSet` exposes `getRune(nameOrId)`, `getField(keyOrId)`, `getRuneRefs(idsOrNames)`, `getFieldRefs(idsOrKeys)`, `getFieldsByRune(nameOrId)`, `resolveRuneProps(rune)`, and `toRTJ()`, plus name, version, language, metadata, and field/rune arrays. Missing singular lookups return `undefined`. `IRune` exposes resolved structural IDs and field references with `isStruct`/`assertStruct`/`validateStruct` and `isData`/`assertData`/`validateData` (boolean, throwing, and `Result` forms). These are per-record checks, not whole-subtree checks: the `Data` forms check one record's own identity (`stave` is a valid record stave, `rune` a structural id), field values and, when present, its `rtInfo` (compact Info whose `name` is the record's stave; absence is not checked, since insertion creates metadata for `dataInfo` Runes and loading requires it), not `branches`; the `Struct` forms check one record's placement under an optional parent and its direct children (allowed Runes, unique child staves, child keys and index order, `minCount`/`maxCount`), not the record's own stave or deeper levels. Neither form checks that the record's `rune` matches the Rune it is called on. For a whole subtree, check every node against its parent, as `IRuneData.isValid()` does; insertion and loading apply the complete record rules. `RuneField` is a type export; obtain validated fields through a RuneSet.

| Group | Public exports and purpose |
| --- | --- |
| Identity helpers | `isStave(value)`, `isInfo(info, compact = false)`, `isLanguage(value)` return booleans; `makeIndexedStave(index)` formats an indexed key; `createInfoJD(name = "", compact = false)` creates metadata with a fresh UUID and timestamps |
| Constants | `VERSION`, `RuneFieldType`, `RUNETREE_SCHEMA`, `RUNE_SET_SCHEMA`, `RUNESET_LIMITS`, `DEFAULT_PROCESSING_LIMITS`, `PROCESSING_LIMIT_CEILINGS`, `DEFAULT_RAW_MAX_BYTES`, `RAW_MAX_BYTES_CEILING` |
| Errors | `RuneTreeError`, `RuneTreeErrorCode`, `ErrorArgs`, `ErrorContext`; see [Error rules](errors.md) |
| JSON and record types | `JDValue`, `JDRecord`, `JDArray`, `JDPrimitive`, `Info`, `RuneTreeJD`, `RuneSetJD`, `RuneJD`, `RuneFieldJD`, `RuneDataJD`; `*Input`/`RuneDataPatch` for construction and edits |
| Definition types | `IRuneTree`, `IRuneData`, `IRuneSet`, `IRune`, `IRuneField`, `FieldConstraint`, `RuneProps`, `ChildKeys` |
| Inference types | `RuneModelOf`, `ModelOfRuneSet`, `TypedRuneSet`, `TypedRuneTree`, `TypedRuneData`, field/key/record/path model types and literal types |
| Operation types | `Result`, `ResultOk`, `ResultError`, `WalkContext`, `NodeLocation`, `RuneTreeCommitBatch`, `RuneTreeCommitEffect`, loader/options types, `RuneTreeProcessingLimits`, expected-schema/comparison/version-policy types, `IFieldValidator`, `FuncValueInput`, `FuncJsonValueValidator` |

The installed declarations provide exact overloads and the full model-type vocabulary. The source export list is [src/index.ts](../../src/index.ts); generated declarations can be audited locally with `npm run docs:api`.

## Other exported subpaths

| Import | Purpose |
| --- | --- |
| `runetree/extend` | Definition classes, mutation/restoration types, and extension/inspection helpers; see [Extending RuneTree](../trees/extending.md) |
| `runetree/schema/runetree-schema.json` | Envelope JSON Schema |
| `runetree/schema/rune-set-schema.json` | RuneSet JSON Schema |
| `runetree/error-rules.json` | Machine-readable error rule catalog |
| `runetree/package.json` | Package metadata |

JSON Schema resources validate shape; semantic loading also validates graph, count, placement, and field rules. [Documentation index](../README.md).
