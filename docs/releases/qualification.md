---
title: Qualification and evidence
description: What the 0.9.7 package, runtime, and browser checks establish, and where to inspect their reports.
section: releases
keywords: [qualification, evidence, 0.9.7, 0.9.6, artifact, runtime, browser]
---

# Qualification and evidence

Qualification records the checks performed on an exact package archive in identified environments. For **`runetree@0.9.7`**, the supported baseline is frozen **RTJ v1 `rtj-v1-2026-12-12`**. Reports identify the archive bytes, test scope, runtime versions, and results so readers can assess what was actually verified.

## Recorded results for 0.9.7

| Area | Result | Evidence |
| --- | --- | --- |
| RTJ v1 fixtures (bounded) | 600 of 600 checks passed on Linux x64, Node.js 24.24.0. | [Bounded report](../../evidence/qualification/0.9.7/bounded-linux-x64-2026-12-28.json) |
| Editing matrix (exhaustive) | All 1,155 batches passed on Windows x64, Node.js 24.16.0: 323 baseline checks, 55,665 example targets and 3 audits. 213 example targets were excluded as not applicable. | [Matrix report](../../evidence/qualification/0.9.7/matrix-win32-x64-2026-12-28.json) |
| Package and declarations | Exports, strict consumer declarations and export/reload passed. | [Artifact report](../../evidence/qualification/0.9.7/artifact-linux-x64-2026-12-28.json) |
| Node.js | Four targets passed on Linux x64 with each of Node 22.13.0 and 24.24.0. Windows x64 runtime smoke checks are not recorded. | [Runtime reports](../../evidence/qualification/0.9.7/runtime-reports-linux-x64-2026-12-28.json) |
| Bun and Deno | Bun 1.5.0 and Deno 2.9.10 on Linux x64 each passed 20 checks across module and bundled ESM entries. | [Exact-archive smoke results](../../evidence/runtime-evidence/0.9.7-bun-deno-linux-x64-2026-12-28/summary.json) |

These checks ran before publication on the archive with SHA-256 `cf8c0a675cc6b78f40c49e3f898b81820b24a067985fb2c72634ccba56393cc9`. The [evidence index](../reference/evidence.md) explains how to compare it with the published package and lists what was not run.

## Retained results for 0.9.6

| Area | Result | Evidence |
| --- | --- | --- |
| Package and declarations | The retained artifact assessment reports the published core archive as qualified for its package/declaration and runtime scenarios. | [Artifact report](../../evidence/qualification/0.9.6/artifact.json) |
| Node.js | Four targets passed in each environment: Node 22.13.0 on Linux x64, Node 24.22.3 on Linux x64, and Node 24.16.0 on Windows x64. | [Runtime reports](../../evidence/qualification/0.9.6/runtime-reports.json) |
| Bun and Deno | Bun 1.4.5 and Deno 2.9.8 on Windows x64 each passed 20 checks across module and bundled ESM entries. | [Exact-archive smoke results](../../evidence/runtime-evidence/0.9.6-bun-deno-win32-2026-12-13/summary.json) |
| Browser integration | The Vite example passed strict TypeScript compilation, three bundle builds, and 13 checks in headless Chromium 148.0.7778.96 on Windows x64. | [Browser report](../../evidence/browser/0.9.6/browser.json) and [integration guide](../guides/browser-integration.md) |

The 0.9.6 core archive has SHA-256 `dc73fda8e143845b961962affa2074eda05920a5856ce2e63ae4dd56ca71a2b4`. The [evidence index](../reference/evidence.md) records its npm integrity, utilities evidence, and report applicability. The browser example identifies installed packages and built assets separately; it is not a blanket test of every browser or workload.

## What each kind of check establishes

- **Package checks** inspect the shipped imports, declarations, resources, and consumer behavior.
- **Runtime smoke checks** exercise selected public API workflows in the named runtime and platform, including construction, validation, editing, rollback, and save/reopen.
- **Contract integrity checks** verify frozen hashes, resource identities, references, and local schema mirrors. They do not execute conformance cases.
- **Fixture qualification** runs an identified implementation archive against a pinned conformance fixture set. The package and runtime results above do not establish fixture qualification by themselves, or independent-language interoperability.

A report applies to its recorded bytes and scope. Source edits, rebuilding a package, or changing a runtime do not inherit another artifact's results. Unexecuted checks and exclusions are not passes.

## Reproduce or assess another archive

The [evidence index](../reference/evidence.md#reproduce-the-bundeno-smoke-checks) gives the Bun/Deno smoke command, and the [browser guide](../guides/browser-integration.md#build-and-check) gives the example's build and verification commands.

Fixture qualification is separate from ordinary development checks. The [harness guide](../../test/harness/README.md#bounded-regression-run) describes the workload, inputs, and report format.

[Supported runtimes](../reference/runtimes.md) · [Evidence index](../reference/evidence.md) · [Documentation index](../README.md).
