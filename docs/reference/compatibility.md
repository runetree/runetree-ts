---
title: Compatibility and maintenance policy
description: Supported package imports, runtime guarantees, RTJ portability evidence boundaries, version identities, deprecation policy, and error rule stability.
section: reference
keywords: [compatibility, policy, stability, imports, versioning, deprecation, portability, error stability, beta]
---

# Compatibility and maintenance policy

This policy applies to **`runetree@0.9.7`**, the first supported beta, including `runetree/extend`, and frozen **RTJ v1 `rtj-v1-2026-12-12`**. Earlier package versions and contract revisions are unsupported. No changes to the current core API or contract are planned until further notice.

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
- **Validation & atomicity:** Ordinary loading and live edits enforce definition, field, placement, and count rules. Rejected edits leave the live document unchanged. A successful `manage()` transaction with effective data or metadata changes publishes one transaction commit batch; a no-op publishes none; a failed transaction rolls back document mutations and publishes no commit batch (rollback does not undo external application I/O). Detached exports never grant permission to mutate live storage or swap a tree's RuneSet.
- **Order & identity:** Root and child order is observable. Indexed containers (`childKeys: "indexed"`) maintain a contiguous `rtIdx0`, `rtIdx1`, … sequence across all permitted child Rune types, with per-Rune `minCount`/`maxCount` checks. Paths and indices can change after structural edits, while retained live node objects keep their JS identity through supported moves/reorders. Export/reload creates fresh objects.
- **Subscriptions:** Subscribers observe committed state only (order: protected commit recorder → tree subscribers → affected node subscribers; reentrant delivery is queued). Subscriber exceptions route to the observation error handler and never roll back a commit.

For deliberate non-goals (no `null`, no foreign keys, no live RuneSet swapping, no auto-migration), see [Overview and library comparison](../guides/overview.md#deliberate-exclusions). For schema retention, see [Authoring RuneSets](../runesets/runesets.md#retain-definitions-and-evolve-schemas). For builder ID assignment, see [How IDs are assigned](https://github.com/runetree/runetree-ts-utils/blob/main/docs/builder.md#how-ids-are-assigned).

## Portability and qualified implementations

RTJ is inspectable UTF-8 JSON carrying its own definition, so any conforming implementation can validate nodes without fetching a separate schema. That is a format capability, not proof that every JSON parser implements RTJ semantic validation.

The frozen revision `rtj-v1-2026-12-12` and the qualification run that assessed it are recorded in the [public-schemas manifest](https://github.com/runetree/public-schemas/blob/main/rtj/v1/contract.json), [revision record](https://github.com/runetree/public-schemas/blob/main/rtj/v1/revision.json) and freeze record (`rtj/v1/freeze.json`). That evidence applies to its identified archive, fixtures and environment. Prior reports retain their original artifact, case-set and hash applicability. No independent implementation in another language is qualified by these records. Future cross-language claims require identified implementation artifacts, processing profiles, exchanged fixtures, and recorded round-trip validation results in both directions.

Format and TypeScript API revisions are separate identities: the v1 contract is frozen as `rtj-v1-2026-12-12`, while the TypeScript API is in beta. Optional transformation helpers remain deferred and are not part of core.

## Reader/writer and identity compatibility

| Identity | Meaning in this release |
| --- | --- |
| Core package / `VERSION` | `0.9.7` (first supported beta). Identifies the TypeScript package; see [Installation](../releases/installation.md). |
| RTJ schema resource IDs | `https://schemas.runetree.dev/rtj/v1/runetree-schema.json` and `https://schemas.runetree.dev/rtj/v1/rune-set-schema.json`. No other schema IDs, aliases, or network fetches are accepted. |
| RTJ format metadata | v1 frozen as `rtj-v1-2026-12-12` in [public-schemas](https://github.com/runetree/public-schemas); no `formatVersion` member is added to document data. |
| Specification revision | `rtj-v1-2026-12-12` (frozen). |
| `runeSet.version` | Author-controlled schema version, independent of package and format versions. |

Readers validate current rules within their configured processing budgets. There is no blanket forward-reading guarantee, and malformed or unsafe input has no promise of continued acceptance. Core export/reload preserves semantic content, not raw byte formatting (see [RTJ file format](../trees/rtj-format.md#what-a-save-preserves)).

<a id="versions-deprecation-and-corrections"></a>

## Support and corrections

`0.9.7` is the supported starting point. There is no support or migration path for earlier packages, import paths, or contract revisions. No changes to the current core API or contract are planned until further notice. This states current intent, not a perpetual promise about future releases.

Install exact matching versions of core and utilities and retain your lockfile. The builder and its defaults belong to `runetree-utils`. Public schema identities and frozen bytes are governed by the [RTJ v1 maintenance policy](https://github.com/runetree/public-schemas/blob/main/spec/rtj/v1/maintenance.md); frozen bytes are not rewritten in place.

[CHANGELOG.md](../../CHANGELOG.md) preserves release history; older entries do not establish support. [Installation and package versions](../releases/installation.md) describes current package selection. A source correction does not alter an already published archive; any later distribution requires its own identified release.

## Runtimes, budgets, and practical size

The declared Node.js floor is **22.13** (`engines.node: ">=22.13"`). Core 0.9.7 also passed exact-archive smoke tests on Bun 1.5.0 and Deno 2.9.10 on Linux x64. See [Supported runtimes](runtimes.md) for results and tested configurations, and [Browser integration](../guides/browser-integration.md) for the real-Chromium recipe and evidence.

RuneSet caps, configurable processing budgets (default 45,000 nodes / depth 62 / 4,096 collection entries / 32 MiB raw; ceilings 75,000 nodes / 65,536 collection entries / 128 MiB raw), and process memory are distinct limits—see [Limits](limits.md). Fitting within a processing limit is not a latency or frame-rate guarantee; see [Performance](performance.md).

## Error rule stability

- Every error carries a readable rule ID such as `structure.count.min` (`context.rule`) and frozen argument values (`context.args`, strings truncated to 120 characters).
- Compact messages follow `[runetree] <rule>[ at <path>][: name=value ...]`. Path segments and values that are not plain identifiers are quoted, with control characters escaped. Branch on `code` and `context.rule`, never message text.
- The 0.9.7 rule catalog is the supported baseline; no changes are planned until further notice. Do not infer compatibility promises for other releases from message wording. `internal.*` rules indicate a RuneTree bug and are outside the stable set. All rules are listed in [Error rules](errors.md) and exported as `runetree/error-rules.json`.

[Extending RuneTree](../trees/extending.md) · [Limits](limits.md) · [Installation](../releases/installation.md) · [Documentation index](../README.md).
