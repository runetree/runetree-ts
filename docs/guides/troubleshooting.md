---
title: Troubleshooting
description: Diagnose rejected RuneTree operations, schema mismatches, processing limits, transaction failures, and import issues.
section: guides
keywords: [troubleshooting, errors, debug, runeset_mismatch, processing_limit, rollback, result, cause]
---

# Troubleshooting

Start with `result.ok`. On failure, inspect `error.code`, `error.context.rule`, `error.context.path`, `error.context.args`, and `error.cause`. Branch on `code` and `context.rule` rather than message text. Some failures wrap a more specific cause; for example, a load can report `doc.build` above a node-field failure. Every rule ID is listed in [Error rules](../reference/errors.md).

| Symptom | Check | Action |
| --- | --- | --- |
| Node rejected at root | Placement rule and selected destination | Add it under a permitted parent; inspect `parentIds` on the child and `childIds` on the parent. See [Workspace tutorial](workspace-tutorial.md) and [Runes](../runesets/runes.md). |
| Field write rejected | Field key, type, `required` status, and constraint | Supply the declared type; remove only optional fields. See [Fields and constraints](../runesets/fields.md). |
| Missing node | Stave path and current indexed positions | Use a leading `/` or `.`; re-resolve positions after structural edits. See [Editing trees](../trees/editing.md). |
| A child is stored with stave `rtIdxN`, or a second `rtIdxN` add fails with `record.child.duplicate` / `record.root.duplicate` | The parent's `childKeys` (root collections are named) | `rtIdxN` appends only under indexed parents; elsewhere it is a literal stave. Use a concrete stave under named parents. See [`rtIdxN` under a named parent](../trees/editing.md#rtidxn-under-a-named-parent). |
| `runeset_mismatch` | First semantic difference in `context.path` | Select the application's retained definition for that schema revision or explicitly convert. Do not disable checking merely to hide the mismatch. |
| Version rejected despite equal rules | `runeSet.version` and `versionPolicy` | Use exact matching by default; deliberately support a predicate or `"ignore"` only if your application accepts those revisions. |
| `processing_limit` | `limit.*` and the configured input budget | Reduce the input or raise a valid budget within the documented ceilings. See [Limits](../reference/limits.md). |
| `config_error` | Invalid options or budgets (`options.*` or `limit.max-bytes.range`) | Correct the option shape, key, or value; budgets must be safe integers within their ceilings. See [Limits](../reference/limits.md). |
| Transaction failed | First thrown draft failure | Let it escape `manage()` for rollback. Check the outer `Result`; keep the callback synchronous. |
| Empty schema fails ordinary loading | Required root nodes | Load schema-only envelopes through `tryParseSchemaDocument` / `tryLoadSchemaDocument`, then instantiate complete initial data. See [Persistence](../trees/persistence.md). |
| Import or engine error | Installed package version and `node --version` | Use Node ≥22.13 and the public `runetree` or `runetree/extend` entry point. Use `.mjs` or set `"type": "module"` for ESM JavaScript. |
| Example compiles against the wrong API | Lockfile, import resolution, and installed version | Run `npm ls runetree`; install the exact documented version in a clean consumer, and use the [current API reference](../reference/api.md). |

For a rejected mutation, core leaves the document unchanged—do not persist a proposed patch as though it committed. For missing optional fields, a successful `getKey` can return `undefined`; a failed `Result` means something different (such as an undeclared field key).

When reporting a reproducible failure, include the package and runtime versions, the smallest RuneSet/document that reproduces it, the operation/path, options, and `code`/`rule`/`cause` details. Remove private document contents first. The [README example](../../README.md#install-and-run) provides a known starting point; [Persistence](../trees/persistence.md) explains the trust boundary.

[Error rules](../reference/errors.md) · [API reference](../reference/api.md) · [Documentation index](../README.md).
