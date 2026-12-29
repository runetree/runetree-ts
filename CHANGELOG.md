# Changelog

All notable changes to `runetree` are recorded in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Before 1.0, pre-releases may change APIs. The RTJ v1 file contract is maintained separately; see [Compatibility and maintenance](docs/reference/compatibility.md#versions-deprecation-and-corrections).

Each release is tagged `v<VERSION>`. Entries that affect compatibility start with one of these labels:

- **Accepted data:** files or values that load differently.
- **Schema:** JSON Schema resources, schema IDs or schema bytes.
- **Error rules:** rule IDs or argument names (see [Error rules](docs/reference/errors.md)).
- **Limits:** fixed limits, processing-budget defaults or ceilings.
- **Extension:** `runetree/extend` protocols and hooks.

## [Unreleased]

## [0.9.7] - 2026-12-28

- **Security:** `setKey` copies a value once before validating it, so a Proxy that changes between reads can no longer store a value that violates its field.
- **API:** `node.addBranch` resolves symbolic Rune names nested under a node given by numeric Rune ID.
- **Accepted data / Error rules:** portable readers (`tryParsePortableRuneTree`, `tryCreatePortableRuneTree`, `tryInstantiateDataDocument`) with `expectMode: "enforce"` now require node `rtInfo` for every Rune that has `dataInfo: true` in either the file's embedded RuneSet or the supplied `expect` (`record.info.required`). Previously, enforce mode read the requirement only from the embedded RuneSet, so a node whose `expect` Rune required metadata loaded without it and the reader generated new metadata. RTJ v1 readers never generate node metadata. A file whose embedded RuneSet requires metadata that a node omits stays invalid even when `expect` does not track that Rune. Supplied metadata on Runes that `expect` does not track is validated and then dropped.
- **Accepted data / Error rules:** with `expectMode: "enforce"`, `tryCreateRuneTree` and the portable readers now reject a document whose embedded RuneSet is invalid on its own, such as an inheritance diamond, a Rune ID gap, a missing field reference or a mandatory child cycle (`doc.runeset.init`, `invalid_jd`, with the specific rule in `error.cause`). Previously enforce mode skipped semantic validation of the embedded RuneSet and accepted these files, which RTJ v1 readers must reject. Records-only enforce input without a `runeSet` is unaffected.
- **Accepted data / API:** `new RuneTree` and `tryCreateRuneTree` reject a document whose `rtInfo` is missing or is not a valid metadata object (`doc.input`, `invalid_jd`). Previously a missing `rtInfo`, `{}`, or an object with a non-string `name` produced default metadata named `document.json`. The `{name}` shorthand still creates new metadata, and the all-zero identity still means "assign a new identity" in construction input.
- **API:** `isInfo(info, compact)` now validates stored metadata only. It returns `false` for the all-zero UUID (`00000000-0000-0000-0000-000000000000`, compact `AAAAAAAAAAAAAAAAAAAAAA`), for non-plain containers (arrays, class instances, `Date`), for accessor or symbol-keyed members, and, with `compact = true`, for the reserved node names `$id`, `rtIdx` and `rtRootBase`. Editor inputs that use the all-zero identity are unaffected.
- **API:** `RuneTreeJD.data` is now a required `RuneDataJD[]` in the TypeScript declarations, matching the required RTJ envelope member and what `toRTJ()` always returns. Code that builds a `RuneTreeJD` without `data` no longer type-checks.
- **API:** `RuneDataPatch`, typed `updateBranch` patches, typed `updateKeys` and typed `draft.update` accept an optional `rtInfo: Info`, matching the runtime [node metadata on edits](docs/trees/editing.md#node-metadata-on-edits) rules.
- **Extension:** `resolveRuneSetRules` (`runetree/extend`) returns field constraints in their canonical export form, the same as `snapshot()` and `toRTJ()`: no-op keywords such as `minLength: 0`, `minItems: 0`, `minProperties: 0` and `uniqueItems: false` are omitted, a constraint left empty is omitted, and duplicate enum choices are removed in first-occurrence order. Effective validation is unchanged.
- **Security / Error rules:** with `expect` in the default `"exact"` mode, the embedded RuneSet's rules are compared before any node is built. Previously a crafted file of about 2 MB with an expensive embedded RuneSet was built in full, taking about 10 seconds, before `expect.mismatch` refused it. A file that has both different rules and invalid nodes now reports `expect.mismatch` instead of the node error. Version matching still runs last, and a version predicate is still called at most once per load.
- **Security / Performance:** loading and root insertion check each node against its direct children only, instead of rescanning every descendant at every level. Work on deeply nested files no longer multiplies with depth. Checks, limits and results are unchanged.
- **Security / Error rules:** error messages quote path segments that are not plain identifiers and escape control, line-separator and text-direction characters in paths and arguments, so document text cannot add lines or terminal codes to a log. `context.path` and `context.args` keep their values.
- **Documentation:** added the exhaustive editing matrix report for the published 0.9.6 archive.
- **Documentation:** Runtime support updates; documentation uses "node" for stored document data.

## [0.9.6] - 2026-12-12

- **API / Error rules:** `tryCreateRuneTree` and the portable loaders reject `expectMode` or `versionPolicy` given without an `expect` RuneSet (`options.expect.required`, `config_error`) instead of silently loading without schema pinning. An expectation option whose value is `undefined` counts as not given, so optional configuration such as `{expect: config.trusted}` can be passed through unchanged. Version predicates must return synchronous booleans; invalid returns and thrown callbacks produce `config_error` (`options.version-policy.result` / `options.version-policy.failed`), and rejected promises are handled.
- **API / Error rules:** per-node placement validators reject supplied parents whose Rune ID is absent from the RuneSet (`structure.parent.unknown`, `data_structure`).
- **Accepted data:** expected RuneSets are cached only when their entire object graph is frozen, so changes to nested rules in shallow-frozen definitions are honored on subsequent loads.
- **Accepted data / Limits:** `tryInstantiateDataDocument` validates candidate nodes before copying them, rejecting accessors and symbol properties without normalization and enforcing processing budgets before allocation of a candidate copy.
- **Error rules:** every invalid `reorderBranch` / draft `reorder` index (negative, non-integer, missing or past the end) now fails with `tree.reorder.index` (`operation_illegal`, args `max`) and `context.path` naming the node. Previously negative and non-integer indexes gave `tree.reorder.index` (`operation_failed`, no args) while indexes past the end gave `tree.move.index`.
- **Performance:** structural edits no longer copy a parent's child list once per sibling. Deleting, moving, reordering or appending under a parent with many children is now linear in that parent's size instead of quadratic (for example, deleting the first of 20,000 indexed children drops from about 2 s to about 60 ms; appending 40,000 nodes in one `manage` from about 16 s to about 2 s). Observed commit batches are unchanged.
- **API:** `manage` rejects promise-returning callbacks in TypeScript and handles rejected promises during runtime rejection/rollback, preventing unhandled async callback failures.

## [0.9.5-beta.3] - 2026-12-11

- **API:** `IRune` `validateData` (and `isData`/`assertData`) now applies record construction's own-record rules: `stave` must be a valid record stave and `rune` a structural id (`definition.key.missing`, `definition.key.format`, `definition.id.missing`, `definition.id.range`), and a present `rtInfo` must be compact Info whose `name` is the record's stave (`record.info.invalid`, `record.info.name`, `record.info.stave-mismatch`). Absent metadata is still accepted. Record construction and `validateData` share one implementation of these rules.
- **API / Error rules:** `IRune` `validateStruct` (and `isStruct`/`assertStruct`) now rejects duplicate staves among the record's direct children with `record.children.duplicate` (`invalid_jd`), as record construction does. Documents with duplicate sibling staves were already rejected and still are; the load error now names `record.children.duplicate` under `record.structure` instead of ending in `record.children.shape`.
- **Documentation:** the API reference states that the `IRune` `Data` and `Struct` forms are per-record checks and points to `IRuneData.isValid()` for whole-subtree validation.

## [0.9.5-beta.2] - 2026-12-10

First published beta (npm, 2026-12-11 UTC). The `0.9.5-beta.1` candidate below was qualified locally for a bounded scope but never published; its changes ship in this release. Aligns the implementation with the RTJ v1 contract, frozen as `rtj-v1-2026-12-12` from candidate `rtj-v1-2026-12-10`; the freeze record pins this release's archive.

- **Schema / Documentation:** RTJ v1 is frozen as `rtj-v1-2026-12-12`, adopting candidate `rtj-v1-2026-12-10`. The bundled JSON Schemas carry the frozen lifecycle `$comment`; their validation keywords are unchanged.
- **Schema / Documentation:** the active RTJ v1 alpha contract became `rtj-v1-2026-12-10`, because changes since `rtj-v1-2026-12-08` alter acceptance (see the change list in the public-schemas specification). The schema `$comment` revision, the `dataInfo` description (record metadata is required and never generated when true) and record metadata `name` exclusions (`$id`, `rtIdx`, `rtRootBase`) were updated. Earlier assessments keep their original revision and hashes.
- **Accepted data / Error rules:** an `rtIdxN` append under an indexed parent rejects any supplied `rtInfo` object, including the all-zero identity (`record.child.append-info`). Omit `rtInfo`; metadata is created when the rune has `dataInfo: true`. Under a named parent `rtIdxN` remains a literal stave.
- **API:** re-indexing siblings under an indexed parent after `moveBranch`, `reorderBranch` or draft `move`/`reorder` now updates only their metadata `name`; their `modified` is unchanged, as already done for `deleteBranch`. The moved record itself still advances `modified`.

- **Accepted data / Schema:** user fields of the system types `rune` and `stave` no longer accept any `constraint` (numeric, length, `enum` or `const`), matching vectors. Declare a general type such as `int32` or `str` when bounds or choices are needed. The RuneSet schema rejects these declarations too.
- **Accepted data / Error rules:** portable readers (`tryParsePortableRuneTree`, `tryCreatePortableRuneTree`, `tryValidatePortableRuneTree`, schema-document readers and `tryExtractSchemaDocument`) reject a record of a `dataInfo: true` rune that has no `rtInfo` (`record.info.required`). Readers no longer generate record metadata, so reading the same file twice gives the same result. Constructors and editing APIs still generate it.
- **API / Error rules:** `updateBranch`, `updateKeys` and `draft.update` apply a supplied `rtInfo` instead of ignoring it: the same identity only advances `modified`; a different identity replaces the identity and `created`; the all-zero identity creates new metadata. Invalid or mismatched metadata fails the update (`record.update.info-invalid`, `record.update.info-name`). On runes without `dataInfo` it is validated and discarded.
- **Error rules:** `doc.name.set` and `doc.lang.set` (`setNameLang`) now report `invalid_jd` instead of `internal_validator`; `value.builtin` is now a plain `TypeError`.
- **Documentation:** the RTJ v1 contract and docs say "all-zero UUID" instead of "nil", and state that a rune's `fields` may list 0 or 1, which readers ignore and writers never emit.

- **Internal:** schema-only raw parsing reuses its validated owned representation instead of repeating the envelope pass. Removed unused retired C# exchange-path constants; historical evidence remains unchanged.

- **Documentation / Schema:** reconcile premature December 9 freeze claims to active editable alpha `rtj-v1-2026-12-08`, pending freeze and not assessed for a new freeze. Only schema lifecycle comments changed; schema validation keywords and semantic/assessment policy bytes are unchanged. Historical package/corpus snapshots and assessment reports retain their original hashes and scope.

- **API / Accepted data:** added `tryCreatePortableRuneSet` and `tryParsePortableRuneSet` (`RuneSetParsePortableOptions`) for strict standalone definitions. They reject nil stored metadata and duplicate direct references before constructor normalization. Trusted RuneSet constructors retain those conveniences; extension `assertRuneSetJD` now asserts strict portable validity.
- **Accepted data:** `tryValidatePortableRuneTree` now enforces shared declaration rules, structural ID ranges, shallow field values and matching record metadata names. It remains a representation/declaration pre-check; graph resolution, placement/count validation and stored field execution require full loading. Standalone Rune construction also rejects reserved user rune names and unusable props.

## 0.9.5-beta.1 (unpublished candidate) - 2026-12-09

Never published or tagged; these changes ship in `0.9.5-beta.2`.


**Lifecycle correction (2026-12-09):** freeze wording in the historical beta entries below records the prepared release claims. The active local contract is editable alpha `rtj-v1-2026-12-08`, pending freeze; these entries do not establish a current freeze or qualify later working-tree bytes.

First beta. It includes every change of the local `0.9.4-alpha.2` candidate, which was never published. Upgrading from `0.9.4-alpha.1` changes imports and API names before anything else; see [Migration notes](docs/releases/migration.md).

- **Schema / Accepted data:** RTJ v1 is frozen for beta as `rtj-v1-2026-12-09`, adopting the `rtj-v1-2026-12-08` alpha revision listed below byte for byte (the schemas differ only in their `$comment`). The schema `$id` URLs are unchanged, but the schema bytes differ from those shipped in `0.9.4-alpha.1`; files saved by alpha.1 that use the stricter stave, key and uniqId patterns or empty `constraint` objects are now rejected.

### Removed

- **API:** the code-first shorthand builder moved to `runetree-utils/builder`: `defineRuneSet`, `normalizeFieldType`, `compileFieldConstraints` and the types `RuneRulesShorthand`, `FieldType`, `FieldDefinitionOptions`, `RuneDeclaration`, `RuneEntries`, `DeclarationOfEntries`, `RuneSetDeclaration` and `ModelOfDeclaration` are no longer exported by `runetree`. Change the import to `runetree-utils/builder`; behavior, errors and inferred types are unchanged. Core keeps `RuneSet`, `tryCreateRuneSet`, `typedRuneSet` and symbolic `RuneSetInput`. The monolithic ESM bundle shrinks by 7,217 bytes minified (−5.0%). See [Migration notes](docs/releases/migration.md#the-shorthand-builder-moved-to-runetree-utilsbuilder).
- **Error rules:** the 17 `builder.*` rules and `internal.builder.incomplete` are owned by `runetree-utils` and no longer listed in `runetree/error-rules.json` (352 → 334 rules). Builder errors keep their IDs, codes, arguments and message format.

### Changed

- **API:** `updateKeys` and `updateBranch` reject an undeclared field key with `field.undeclared` and leave the record unchanged. `stave`, `rune`, `branches`, and `rtInfo` remain record-frame keys, not field writes.
- **TypeScript API:** `new RuneTree(typedRules)` preserves the inferred model. Typed live inputs accept rune names; literal numeric IDs remain supported for explicit-ID schemas. Builder-generated broad numeric IDs require the general runtime API rather than claiming a specific record type.
- **TypeScript API:** inferred node types are retained through add results, guarded lookups, child operations, traversal/search, commit node references, and synchronous drafts. Invalid typed edits are rejected at compilation as well as validated at runtime.
- **TypeScript API:** tightened `FieldType` (added `"enum-int"`, removed `string & {}`), removed unused `FieldDefinitionOptions.default`, removed redundant `RuneOf`/`FieldOf` aliases, replaced `defineRuneSet`'s `RuneSet & RuneSetJD` return intersection with `RuneSet & RuneModelCarrier<...>` (the builder and its types are now in `runetree-utils/builder`), widened `expect` options to accept `RuneSetJD | IRuneSet`, added typed `tryInstantiateDataDocument` overloads, exported `IFieldValidator` and `NodeLocation`, and eliminated leaked internal symbols from public declarations.
- **API / Naming:** renamed `RuneTree.addData` and `RuneTreeDraft.addData` to `addBranch`, `RuneTree.getRootKeys` to `getRootStaves`, and `RuneTreeDraft.remove` to `deleteBranch`; removed `RuneData.remove` (use `deleteBranch`) and `RuneData.canonicalPath`.
- **API / Paths:** unified `RuneData.path` and `runetree/extend` protocol paths (`PreparedMutation`, `NodeLocation`, `ReindexedChild`, `MetadataChange`, `RestorationBinding`, `RestorationTargetBinding`) to always use a leading `/` (with `"/"` for document root).
- **API / Branch editing:** `addBranch` (and protected `prepareAddRoot`/`prepareAddBranch`) now returns the created live node (`Result<IRuneData>` / `Result<TypedRuneData<...>>`) instead of `Result<boolean>`. Aligned `tree.updateBranch(targetPath, patch, overwrite?)` and `node.updateBranch(childRef, patch, overwrite?)` to take the target path / child reference first (matching `deleteBranch`/`renameBranch`/`moveBranch`/`reorderBranch`). `node.updateBranch` and `node.deleteBranch` accept numeric indexes on indexed parents (`childKeys: "indexed"`), automatically reindexing surviving siblings on deletion. Added `RuneTreeDraft.reorder(path, index)` and tightened draft parameter types.
- **API / Transactions & Immutability:** fixed `tree.manage()` so `void`/`undefined` callbacks return `resultOk(undefined)` instead of replacing `undefined` with the tree instance (while preserving rollback on `{ok: false}` results). Changed `RUNETREE_SCHEMA` from `string[]` to `string` (matching `RUNE_SET_SCHEMA`), froze `RuneFieldType`, `RuneTreeErrorCode`, and `RuneMutation`, and removed runtime mutation setters (`runes`, `fields`, `name`, `lang`) from `RuneSet`.
- **Accepted data / Schema / Error rules:** adopt the alpha contract `rtj-v1-2026-12-08` (frozen for this release as `rtj-v1-2026-12-09`). Remove legacy fields/entity name bans; reject unusable field names, invalid enum alternatives and bounded integer/encoding/unique-domain contradictions; accept positive safe-integer RuneSet revisions. Canonical public exports omit defaults, empty declaration containers and simple no-op constraints, deduplicate enum choices, and normalize schema-only exports. The adopted Scale-to-Integer multipleOf evaluator is unchanged. New declaration errors are listed in the generated rule catalog.
- **Accepted data / Schema:** reject empty field `constraint` objects in definitions, builders, document loaders, and RTJ v1 schemas. Omit `constraint` when no rules apply; vectors must always omit it. Part of `rtj-v1-2026-12-08`.
- **Error rules:** added `tree.update.root` and `builder.rune.relation-conflict` (throws when both `canContain`+`branches` or `mustBeInside`+`parents` are supplied on the same rune; owned by `runetree-utils` since the builder moved); removed 13 unused `RuneSet` setter rules. See [migration examples](docs/releases/migration.md) and [Error rules](docs/reference/errors.md).
- **Documentation:** the README quickstart loads a schema-only `.rtj` file (`examples/taskRunes.rtj`, repository only) with core APIs instead of declaring rules with the builder.
- **Documentation/examples:** add a pinned Vite/TypeScript browser consumer with measured small-import/editor/full-API bundles, exact artifact reports and real-Chromium edit/reject/download/reopen checks. No package splitting or runtime API changes.
- **Documentation:** clarify exact alpha installation, dated npm tag observations, staging-release history and future release checks; distinguish self-describing RTJ from independently qualified cross-language exchange. No registry or frozen-format changes.
- **Performance:** native move/reorder/rename validation avoids constructing a replacement tree, and restoration clones local record data once. Full validation, custom extension fallback, rollback and retained node identity are preserved. See `docs/reference/performance.md` for measurements and limits.

### Fixed

- **Canonical output:** omit empty record `branches` immediately after live edits and remove rune field references inherited through any ancestor. Preserve effective field rules and canonical reload/export stability; RuneSet comparison now treats these redundant declarations equivalently. RTJ v1 schema bytes and APIs are unchanged.

## [0.9.4-alpha.1] - 2026-12-07

Initial public release of `runetree`. Published artifact and qualification identities are recorded in [Runtime support](docs/releases/runtime-support.md). This is an API alpha; the RTJ v1 contract (then frozen as `rtj-v1-2026-12-07`) is maintained separately.

### Added

- Portable `.rtj` documents that carry their RuneSet (schema) with their records, with `tryParsePortableRuneTree`, `tryCreatePortableRuneTree` and `toRTJ()`.
- RuneSet authoring with `defineRuneSet` and `typedRuneSet`: 26 built-in field types, constraints, 8 structural presets, custom `minCount`/`maxCount` and rune inheritance.
- Live editing that validates every change: `addData`, `setKey`, `updateBranch`, `moveBranch`, `renameBranch`, `reorderBranch`, `deleteBranch`, `manage()` transactions with rollback, and `subscribe()`.
- Hardened loading of untrusted uploads: byte limit and pre-parse scan before `JSON.parse`, strict UTF-8 and duplicate-member rejection, processing budgets, and checks against a trusted RuneSet with `expect`, `expectMode` and `versionPolicy`.
- Schema-only `.rtj` documents: `tryExtractSchemaDocument`, `exportSchemaDocument`, `tryParseSchemaDocument` and `tryInstantiateDataDocument`.
- JSON Schema resources `runetree/schema/runetree-schema.json` and `runetree/schema/rune-set-schema.json`.
- Errors with stable rule IDs in `error.context.rule` and arguments in `error.context.args`, listed in [Error rules](docs/reference/errors.md) and shipped as `runetree/error-rules.json`.
- `runetree/extend` for subclass factories, mutation and restoration hooks, resolved-rule inspection and RuneSet comparison.

[Unreleased]: https://github.com/runetree/runetree-ts/compare/v0.9.7...HEAD
[0.9.7]: https://github.com/runetree/runetree-ts/compare/v0.9.6...v0.9.7
[0.9.6]: https://github.com/runetree/runetree-ts/compare/v0.9.5-beta.3...v0.9.6
[0.9.5-beta.3]: https://github.com/runetree/runetree-ts/compare/v0.9.5-beta.2...v0.9.5-beta.3
[0.9.5-beta.2]: https://github.com/runetree/runetree-ts/compare/v0.9.4-alpha.1...v0.9.5-beta.2
[0.9.4-alpha.1]: https://github.com/runetree/runetree-ts/releases/tag/v0.9.4-alpha.1
