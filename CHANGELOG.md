# Changelog

All notable changes to `runetree` are recorded in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Before 1.0, pre-releases may change APIs. The locally frozen RTJ v1 file contract is maintained separately; see [Compatibility and maintenance](docs/compatibility.md#versions-deprecation-and-corrections).

Each release is tagged `v<VERSION>`. Entries that affect compatibility start with one of these labels:

- **Accepted data:** files or values that load differently.
- **Schema:** JSON Schema resources, schema IDs or schema bytes.
- **Error rules:** rule IDs or argument names (see [Error rules](docs/errors.md)).
- **Limits:** fixed limits, processing-budget defaults or ceilings.
- **Extension:** `runetree/extend` protocols and hooks.

## [Unreleased]

Initial public release of `runetree`, planned as `0.9.4-alpha.1`.

### Added

- Portable `.rtj` documents that carry their RuneSet (schema) with their records, with `tryParsePortableRuneTree`, `tryCreatePortableRuneTree` and `toRTJ()`.
- RuneSet authoring with `defineRuneSet` and `typedRuneSet`: 26 built-in field types, constraints, 8 structural presets, custom `minCount`/`maxCount` and rune inheritance.
- Live editing that validates every change: `addData`, `setKey`, `updateBranch`, `moveBranch`, `renameBranch`, `reorderBranch`, `deleteBranch`, `manage()` transactions with rollback, and `subscribe()`.
- Hardened loading of untrusted uploads: byte limit and pre-parse scan before `JSON.parse`, strict UTF-8 and duplicate-member rejection, processing budgets, and checks against a trusted RuneSet with `expect`, `expectMode` and `versionPolicy`.
- Schema-only `.rtj` documents: `tryExtractSchemaDocument`, `exportSchemaDocument`, `tryParseSchemaDocument` and `tryInstantiateDataDocument`.
- JSON Schema resources `runetree/schema/runetree-schema.json` and `runetree/schema/rune-set-schema.json`.
- Errors with stable rule IDs in `error.context.rule` and arguments in `error.context.args`, listed in [Error rules](docs/errors.md) and shipped as `runetree/error-rules.json`.
- `runetree/extend` for subclass factories, mutation and restoration hooks, resolved-rule inspection and RuneSet comparison.

[Unreleased]: https://github.com/runetree/runetree-ts/commits/main
