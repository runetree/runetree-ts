---
title: RuneTree documentation
description: Index of RuneTree guides, RuneSet schema docs, live tree and RTJ docs, API/limits/error references, and release records.
section: index
keywords: [documentation, index, guides, runesets, trees, reference, releases]
---

# RuneTree documentation

These guides start at **0.9.6**, the first supported beta, and frozen **RTJ v1 `rtj-v1-2026-12-12`**. Earlier versions and contract revisions are unsupported. No changes to the current core API or contract are planned until further notice. Start with the [README quickstart](../README.md#install-and-run), then browse by concern below.

## Guides

- [Model a document](guides/modeling.md) — schema versus nodes, placement, fields versus children, counts, and identity
- [Overview and library comparison](guides/overview.md) — what RuneTree is for, deliberate exclusions, and comparison with Zod, Valibot, TypeBox, and Ajv
- [Workspace tutorial](guides/workspace-tutorial.md) — build a nested document, observe rejections, and save/reopen RTJ
- [Browser integration](guides/browser-integration.md) — current Vite/TypeScript browser recipe and reproducible checks
- [Troubleshooting](guides/troubleshooting.md) — symptom-to-action guide for rejected operations and load errors

## RuneSets

- [Authoring RuneSets](runesets/runesets.md) — RuneSet JSON, `typedRuneSet`, `tryCreateRuneSet`, schema `.rtj` files, TS inference, stable IDs, schema evolution, and the code-first builder in `runetree-utils/builder`
- [Runes and structural rules](runesets/runes.md) — the 8 presets, `rule` shorthands, custom `minCount`/`maxCount`, `childKeys`, nesting, and `extends`
- [Field types and constraints](runesets/fields.md) — all 26 built-in field types, 14 constraint keywords, contradictions, collection `enum`, and recipes

## Trees and RTJ

- [Reading and editing trees](trees/editing.md) — paths, mutations, indexed children & `rtIdxN`, `manage()` rollback, `subscribe()`, and `rtInfo.modified`
- [Saving, loading, and trust boundaries](trees/persistence.md) — loader selection, untrusted uploads, `expect`/`versionPolicy`, and schema-only documents
- [RTJ file format](trees/rtj-format.md) — wire envelope, numeric Rune IDs, validation stages, round-trip guarantees, JSON Schemas, and RTJ v1 contract
- [Extending RuneTree](trees/extending.md) — `runetree/extend`, subclass factories, prepare/commit/restore hooks, and native checks

## Reference

- [Vocabulary](reference/vocabulary.md) — Runes, nodes, fields, values, branches, dictionaries, and exact API names

- [Application API reference](reference/api.md) — public classes, functions, `Result`/`unwrap()`, types, and exported subpaths
- [Hard limits and processing budgets](reference/limits.md) — fixed RuneSet caps, configurable document budgets, `maxBytes`, and identifier/metadata rules
- [Error rules](reference/errors.md) — generated catalog of every error rule ID, code, and argument name
- [multipleOf implementation equivalence](reference/multipleof-equivalence.md) — ECMAScript shortcut reasoning, independent binary64 oracle and measured limits
- [Performance and workload profile](reference/performance.md) — bundle sizes, Node/Chrome latencies, 45k/75k ceilings, and interactive editor guidance
- [Compatibility and maintenance policy](reference/compatibility.md) — supported imports, guarantees, portability evidence, versioning, and stability

## Support and evidence

- [0.9.6 evidence](reference/evidence.md) — current artifact identities, scope, and limitations
- [Qualification and evidence](releases/qualification.md) — what package, runtime, browser, and fixture checks establish
- [Installation and package versions](releases/installation.md) — exact-version installs and npm dist-tags
- [Supported runtimes](reference/runtimes.md) — Node ≥22.13 floor and browser requirements

---

Packaged RTJ examples: [projectWorkspace.rtj](../examples/projectWorkspace.rtj), [indexedReadingQueue.rtj](../examples/indexedReadingQueue.rtj), and [runeStructures.rtj](../examples/runeStructures.rtj) ([sample data conventions](../examples/sample-data.md)). The [frozen RTJ v1 specification](https://github.com/runetree/public-schemas/blob/main/spec/rtj/v1/specification.md) is the normative format authority.
