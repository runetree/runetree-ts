---
title: Compatibility and maintenance policy
description: Supported package imports, runtime guarantees, RTJ portability evidence boundaries, version identities, deprecation policy, and error rule stability.
section: reference
keywords: [compatibility, policy, stability, imports, versioning, deprecation, portability, error stability, beta]
---

# Compatibility and maintenance policy

This policy applies to the API beta of TypeScript core `runetree` (**0.9.6**), including `runetree/extend`. Changes between releases are documented in [Migration notes](../releases/migration.md). Public APIs and extension protocols may still change before 1.0. RTJ v1 file semantics are frozen as `rtj-v1-2026-12-12`.

## Supported imports

| Import | Supported surface |
| --- | --- |
| `runetree` | Application classes/interfaces, RuneSet authoring and typed models, portable/schema-only loaders, results/errors, commit-batch types, and exported limits/helpers. |
| `runetree/extend` | Definition classes, mutation/restoration types, protected extension protocol, resolved-rule inspection, native checks, and RuneSet comparison. See [Extending RuneTree](../trees/extending.md). |
| `runetree/schema/runetree-schema.json` | Document JSON Schema resource. |
| `runetree/schema/rune-set-schema.json` | RuneSet JSON Schema resource. |
| `runetree/error-rules.json` | Machine-readable error rule catalog. |
| `runetree/package.json` | Package metadata, including version, exports, and runtime requirements. |

The `package.json` export map and shipped TypeScript declarations define the public surface. Files under `src/`, unexported `dist/` paths, storage symbols, and private helpers are implementation details. Bundled files are deployment artifacts, not additional public module subpaths. Use one compatible core instance when extensions share classes, definitions, or native checks.

## What applications can depend on

- **Results & errors:** Handle `Result` via `.ok`/`.value`/`.error`, or deliberately call `unwrap()` to throw on failure. Constructors may throw. Error codes, rule IDs (`context.rule`), rule argument names (`context.args`), and documented context fields carry semantic meaning; message wording and stack traces may change.
- **Validation & atomicity:** Ordinary loading and live edits enforce definition, field, placement, and count rules. Rejected edits leave the live document unchanged. A successful `manage()` callback publishes one transaction commit batch; a failed transaction rolls back document mutations and publishes no commit batch (rollback does not undo external application I/O). Detached exports never grant permission to mutate live storage or swap a tree's RuneSet.
- **Order & identity:** Root and child order is observable. Indexed containers (`childKeys: "indexed"`) maintain a contiguous `rtIdx0`, `rtIdx1`, … sequence across all permitted child rune types, with per-rune `minCount`/`maxCount` checks. Paths and indices can change after structural edits, while retained live record objects keep their JS identity through supported moves/reorders. Export/reload creates fresh objects.
- **Subscriptions:** Subscribers observe committed state only (order: protected commit recorder → tree subscribers → affected node subscribers; reentrant delivery is queued). Subscriber exceptions route to the observation error handler and never roll back a commit.

For deliberate non-goals (no `null`, no foreign keys, no live RuneSet swapping, no auto-migration), see [Overview and library comparison](../guides/overview.md#deliberate-exclusions). For schema retention and `defineRuneSet` ID assignment, see [Authoring RuneSets](../runesets/runesets.md#retain-definitions-and-evolve-schemas).

## Portability and qualified implementations

RTJ is inspectable UTF-8 JSON carrying its own definition, so any conforming implementation can validate records without fetching a separate schema. That is a format capability, not proof that every JSON parser implements RTJ semantic validation.

The frozen revision `rtj-v1-2026-12-12` and the qualification run that assessed it are recorded in the [public-schemas manifest](https://github.com/runetree/public-schemas/blob/main/rtj/v1/contract.json), [revision record](https://github.com/runetree/public-schemas/blob/main/rtj/v1/revision.json) and freeze record (`rtj/v1/freeze.json`). That evidence applies to its identified archive, fixtures and environment. Prior reports retain their original artifact, case-set and hash applicability. No independent implementation in another language is qualified by these records. Future cross-language claims require identified implementation artifacts, processing profiles, exchanged fixtures, and recorded round-trip validation results in both directions.

Format and TypeScript API revisions are separate identities: the v1 contract is frozen as `rtj-v1-2026-12-12`, while the TypeScript API is in beta. Optional transformation helpers remain deferred and are not part of core.

## Reader/writer and identity compatibility

| Identity | Meaning in this release |
| --- | --- |
| Core package / `VERSION` | `0.9.6` (published under npm `beta`, which `latest` follows; `alpha` remains `0.9.4-alpha.1`). Identifies the TypeScript package; see [Publishing](../releases/publishing.md). |
| RTJ schema resource IDs | `https://schemas.runetree.dev/rtj/v1/runetree-schema.json` and `https://schemas.runetree.dev/rtj/v1/rune-set-schema.json`. No other schema IDs, aliases, or network fetches are accepted. |
| RTJ format metadata | v1 frozen as `rtj-v1-2026-12-12` (adopted candidate `rtj-v1-2026-12-10`) in [public-schemas](https://github.com/runetree/public-schemas); no `formatVersion` member is added to document data. |
| Specification revision | `rtj-v1-2026-12-12` (frozen; adopted candidate `rtj-v1-2026-12-10`). |
| `runeSet.version` | Author-controlled schema version, independent of package and format versions. |

Readers validate current rules within their configured processing budgets. There is no blanket forward-reading guarantee, and malformed or unsafe input has no promise of continued acceptance. Core export/reload preserves semantic content, not raw byte formatting (see [RTJ file format](../trees/rtj-format.md#what-a-save-preserves)).

## Versions, deprecation, and corrections

- **API beta:** Public APIs and extension protocols are intended to stay stable through the `0.9.x` beta line; breaking changes before 1.0 remain possible and are listed in the CHANGELOG with migration steps. The code-first builder and its defaults version with `runetree-utils`, which releases in lockstep with core under the same version number. RTJ v1 acceptance is governed by the frozen contract `rtj-v1-2026-12-12`; its bytes change only through the public-schemas maintenance process (errata or a new format version). Pin exact versions (`--save-exact`) and keep representative saved files when evaluating upgrades.
- **Schema bytes:** The schema `$id` URLs (`https://schemas.runetree.dev/rtj/v1/…`) have not changed since `0.9.4-alpha.1`, but the current (frozen v1) schema bytes differ from those shipped in `0.9.4-alpha.1` (`runetree-schema.json` `26f5d0ef…`, `rune-set-schema.json` `b1adac51…`). Files saved by alpha.1 that rely on looser stave, key or uniqId patterns, on empty `constraint` objects or on a `constraint` for a `rune` or `stave` field are rejected, as are records of a `dataInfo: true` rune without `rtInfo`; ordinary alpha.1 files still load.
- **Release notes:** [CHANGELOG.md](../../CHANGELOG.md) records changes to public signatures, accepted data, defaults, schema bytes, and extension behavior, along with migration steps.
- **Correctness/security corrections:** Any change that rejects previously accepted input documents the affected APIs and operational impact.
- **Release tags:** Every published release is tagged `v<VERSION>` (for example `v0.9.4-alpha.1`).
- **1.0 planning:** Formal compatibility, deprecation, and support-window commitments will be defined before 1.0; no LTS duration is promised during beta.

`0.9.4-alpha.1` was the initial public npm release and `0.9.5-beta.2` the first published beta (2026-12-11), followed by `0.9.5-beta.3` (2026-12-11); the `0.9.5-beta.1` candidate was qualified locally but never published. From `0.9.6`, beta releases use plain version numbers; the beta status is carried by the `beta` dist-tag and the 0.x major version. Earlier local development artifacts, including the unpublished `0.9.4-alpha.2` candidate, are not a prior stable release line.

## Runtimes, budgets, and practical size

The declared Node.js floor is **22.13** (`engines.node: ">=22.13"`). See [Supported runtimes](../releases/runtime-support.md) for hosted CI smoke evidence; browser, Bun, or Deno claims require their own versioned artifact evidence (see [Browser integration](../guides/browser-integration.md)).

RuneSet caps, configurable processing budgets (default 45,000 records / depth 62 / 4,096 collection entries / 32 MiB raw; ceilings 75,000 records / 65,536 collection entries / 128 MiB raw), and process memory are distinct limits—see [Limits](limits.md). Fitting within a processing limit is not a latency or frame-rate guarantee; see [Performance](performance.md).

## Error rule stability

- Every error carries a readable rule ID such as `structure.count.min` (`context.rule`) and frozen argument values (`context.args`, strings truncated to 120 characters).
- Compact messages follow `[runetree] <rule>[ at <path>][: name=value ...]`. Branch on `code` and `context.rule`, never message text.
- Within a minor version, rule IDs and argument names do not change. Renamed or removed rules appear in [CHANGELOG.md](../../CHANGELOG.md); new rules may be added in any release. `internal.*` rules indicate a RuneTree bug and are outside the stable set. All rules are listed in [Error rules](errors.md) and exported as `runetree/error-rules.json`.

[Extending RuneTree](../trees/extending.md) · [Limits](limits.md) · [Publishing](../releases/publishing.md) · [Documentation index](../README.md).
