---
title: RuneTree documentation
description: Index of RuneTree guides, RuneSet schema docs, live tree and RTJ docs, API/limits/error references, and release records.
section: index
keywords: [documentation, index, guides, runesets, trees, reference, releases]
---

# RuneTree documentation

Library documentation is authored here and structured for the `docs.runetree.dev` viewer. Start with the [README quickstart](../README.md#install-and-run), then browse by concern below.

## Guides

- [Overview and library comparison](guides/overview.md) — what RuneTree is for, deliberate exclusions, and comparison with Zod, Valibot, TypeBox, and Ajv
- [Workspace tutorial](guides/workspace-tutorial.md) — build a nested document, observe rejections, and save/reopen RTJ
- [Browser integration](guides/browser-integration.md) — Vite/TypeScript browser recipe, bundle sizes, and real-Chromium checks
- [Troubleshooting](guides/troubleshooting.md) — symptom-to-action guide for rejected operations and load errors

## RuneSets

- [Authoring RuneSets](runesets/runesets.md) — RuneSet JSON, `typedRuneSet`, `tryCreateRuneSet`, schema `.rtj` files, TS inference, stable IDs, schema evolution, and the code-first builder in `runetree-utils/builder`
- [Runes and structural rules](runesets/runes.md) — the 8 presets, `rule` shorthands, custom `minCount`/`maxCount`, `childKeys`, nesting, and `extends`
- [Field types and constraints](runesets/fields.md) — all 26 built-in field types, 14 constraint keywords, contradictions, collection `enum`, and recipes

## Trees and RTJ

- [Reading and editing trees](trees/editing.md) — paths, mutations, indexed children & `rtIdxN`, `manage()` rollback, `subscribe()`, and `rtInfo.modified`
- [Saving, loading, and trust boundaries](trees/persistence.md) — loader selection, untrusted uploads, `expect`/`versionPolicy`, and schema-only documents
- [RTJ file format](trees/rtj-format.md) — wire envelope, numeric rune IDs, validation stages, round-trip guarantees, JSON Schemas, and RTJ v1 contract
- [Extending RuneTree](trees/extending.md) — `runetree/extend`, subclass factories, prepare/commit/restore hooks, and native checks

## Reference

- [Application API reference](reference/api.md) — public classes, functions, `Result`/`unwrap()`, types, and exported subpaths
- [Hard limits and processing budgets](reference/limits.md) — fixed RuneSet caps, configurable document budgets, `maxBytes`, and identifier/metadata rules
- [Error rules](reference/errors.md) — generated catalog of every error rule ID, code, and argument name
- [multipleOf implementation equivalence](reference/multipleof-equivalence.md) — ECMAScript shortcut reasoning, independent binary64 oracle and measured limits
- [Performance and workload profile](reference/performance.md) — bundle sizes, Node/Chrome latencies, 45k/75k ceilings, and interactive editor guidance
- [Compatibility and maintenance policy](reference/compatibility.md) — supported imports, guarantees, portability evidence, versioning, and stability

## Releases and evidence

- [npm releases and publishing policy](releases/publishing.md) — published artifact hashes, dist-tags, exact-install policy, and release checklist
- [Migration notes](releases/migration.md) — upgrading between releases: `0.9.5-beta.3` to `0.9.6` (expectation options, reorder diagnostics, synchronous `manage`), `0.9.5-beta.2` to `0.9.5-beta.3`, and `0.9.4-alpha.1` to `0.9.5-beta.2` (the builder's move to `runetree-utils/builder`, API renames, typing, node-returning `addBranch`, and file and metadata rule changes)
- [Supported runtimes](releases/runtime-support.md) — Node ≥22.13 floor and hosted CI smoke evidence
- [Artifact qualification](releases/qualification.md) — qualification record for the unpublished `0.9.4-alpha.2` archive (history) and conformance fixture pointers
- [Structural-edit performance evidence](releases/structural-performance.md) — profiling findings and before/after benchmark evidence

---

Packaged RTJ examples: [projectWorkspace.rtj](../examples/projectWorkspace.rtj), [indexedReadingQueue.rtj](../examples/indexedReadingQueue.rtj), and [runeStructures.rtj](../examples/runeStructures.rtj) ([sample data conventions](../examples/sample-data.md)). The [current alpha RTJ v1 specification](https://github.com/runetree/public-schemas/blob/main/spec/rtj/v1/specification.md) is the normative format authority.
