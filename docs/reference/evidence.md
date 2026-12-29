---
title: 0.9.7 evidence
description: Identity and recorded checks of the 0.9.7 archive, retained 0.9.6 evidence, and assessment limitations.
section: reference
keywords: [evidence, artifact, integrity, runtime, qualification]
---

# 0.9.7 evidence

The supported starting point is **0.9.7** with frozen **RTJ v1 `rtj-v1-2026-12-12`**. Package identity, contract integrity, source tests, browser checks, and fixture qualification establish different things.

## 0.9.7 archive identity

The checks below started on 2026-12-28 and ran against one archive, built from the release source on Linux x64 with Node.js 24.24.0 and pnpm 12.18.0, using the same install and pack commands as the release workflow. It was built before publication.

| Identity | Value |
| --- | --- |
| SHA-256 | `cf8c0a675cc6b78f40c49e3f898b81820b24a067985fb2c72634ccba56393cc9` |
| npm SHA-512 integrity | `sha512-LOvAPjF7mYbrpaVI9G/HMf/Y/MZxvj154EQQNe0gBJdR9iW6CMnhjAyiml9PPM3gpJsMJefX8cgdQ1b0Nh8rzQ==` |

These results apply to `runetree@0.9.7` on npm only if the published integrity is the same:

```sh
npm view runetree@0.9.7 dist.integrity
```

## 0.9.7 recorded checks

| Report | Result and scope |
| --- | --- |
| [Bounded RTJ v1 report](../../evidence/qualification/0.9.7/bounded-linux-x64-2026-12-28.json) and [raw assertions](../../evidence/qualification/0.9.7/bounded-linux-x64-2026-12-28.tests.json) | Linux x64, Node.js 24.24.0: **600 passed, 0 failed, 0 skipped** in 5,334 ms, within the 90,000 ms deadline. Archive, fixture manifest and contract inputs were unchanged during the run. |
| [Editing matrix report](../../evidence/qualification/0.9.7/matrix-win32-x64-2026-12-28.json) | Windows x64, Node.js 24.16.0, 2026-12-28 22:05 to 2026-12-29 01:15 UTC, against the same RTJ fixtures as the bounded run. All 1,155 batches passed on the first attempt: 323 baseline checks, 55,665 example targets and 3 audits. A further 213 example targets were excluded as not applicable and are not counted as passes. This is TypeScript editor regression evidence, not a contract freeze or a cross-language result. |
| [Artifact report](../../evidence/qualification/0.9.7/artifact-linux-x64-2026-12-28.json) and [runtime reports](../../evidence/qualification/0.9.7/runtime-reports-linux-x64-2026-12-28.json) | Exports, declarations and export/reload passed. Node.js 22.13.0 and 24.24.0 on Linux x64 passed 4/4 targets each. The report's overall status is `not qualified` because the declared Windows x64, Node.js 24 target was not run. Its `sourceCommit` is a local build commit, not a repository commit. |
| [Bun and Deno reports](../../evidence/runtime-evidence/0.9.7-bun-deno-linux-x64-2026-12-28/summary.json) | Linux x64: Bun 1.5.0 and Deno 2.9.10 each passed 20/20 synthetic core checks, split between module and bundled ESM. |

The bounded run used the `rtj-v1-fixtures` manifest with SHA-256 `68235ac504510877be507abcdd442a817210d652d244a84fac9078c1d5332794`. Its checks:

| Coverage | Passed checks |
| --- | ---: |
| All fixture cases | 323 |
| Load validation and load/navigation/export/reload of all 56 examples | 112 |
| Selected mutations covering all 21 action families | 21 |
| Field boundaries: 16 scenarios through four edit APIs | 64 |
| Structural boundaries | 4 |
| Eligibility, feature-example and registration audits | 76 |
| **Total** | **600** |

The matrix repeats the 323 fixture cases, so its counts and the bounded counts must not be added together.

Not recorded for 0.9.7: Windows runtime smoke checks, real-browser checks and bundle measurements, and `runetree-utils@0.9.7`. The 0.9.6 results below do not stand in for them.

## Published 0.9.6 package identity

The rest of this page, apart from the reproduction steps, is retained evidence for the published 0.9.6 archive and for a working tree that preceded 0.9.7.

Read-only npm metadata checked on **2026-12-13** reported `beta` and `latest` pointing to `0.9.6` for both packages. Install exact versions to reproduce them. Dist-tags can move; archive integrity identifies bytes.

| Package | npm SHA-512 integrity |
| --- | --- |
| `runetree@0.9.6` | `sha512-LIvrzqbYfmVwqG1KWhbZlfVCC4fM7pf0WXD4K/lObu7uSsWbP8CFXBUkEwzikXtUvKu6BnrqHbQP4gi9cgJwTA==` |
| `runetree-utils@0.9.6` | `sha512-bEerijcLCGFyY6xJBE9KYPGDKrRmgxN5gU6+8PGUY0Lx1EKxbPitQUq3rE8cHaBv6r/m7AJdOUwWpNMTkSkZRQ==` |

Repository tags `v0.9.6` exist locally in core and utilities. A local tag alone is not proof of remote publication or qualification.

## 0.9.6 assessment boundaries

The existing artifact and Node reports below are retained byte-for-byte from their original assessment outputs, without rerunning those assessments. The browser and Bun/Deno reports identify their separately executed checks. Embedded absolute paths describe the original environment, not requirements for readers.

| Report | Identity and scope |
| --- | --- |
| [Core artifact report](../../evidence/qualification/0.9.6/artifact.json) and [runtime reports](../../evidence/qualification/0.9.6/runtime-reports.json) | Core archive SHA-256 `dc73fda8e143845b961962affa2074eda05920a5856ce2e63ae4dd56ca71a2b4`, matching the npm integrity above. The December 12 report identifies Node/platform smoke targets and artifact checks, with source and dirty-file inventory identities. |
| [Bun and Deno reports](../../evidence/runtime-evidence/0.9.6-bun-deno-win32-2026-12-13/summary.json) | December 13, Windows x64: Bun 1.4.5 and Deno 2.9.8 each passed 20/20 synthetic core checks, split between module and bundled ESM. The exact core archive above was extracted without rebuilding. Reports include runtime identity, harness/distribution hashes and raw output. No utilities or external fixture assessment was run. |
| [Utilities identity and assessment](https://github.com/runetree/runetree-ts-utils/tree/main/evidence/0.9.6) | Utilities archive SHA-256 `c59965053c71f72f0ca8c58711ce9a27f4ce0c12225cecec6d3e96ab94c159af`, matching npm integrity above. The report records checked documentation examples and package/runtime checks. |
| [Editing matrix report](../../evidence/qualification/matrix-0.9.6-2026-12-13-win32.json) | The same core archive (`dc73fda8…`) against RTJ fixtures `cb4c4be4…`, on Windows x64 with Node 24.16.0. All 1,083 batches passed: 323 baseline checks, 52,200 example targets and 3 audits, with 205 example targets excluded as not applicable and not counted as passes. One batch exceeded its 60-second limit on the first attempt and passed when retried. This is TypeScript editor regression evidence, not a contract freeze or a cross-language result. |
| Public-schemas frozen inventories and freeze record | Establish the frozen contract identity and the exact scope of its original assessment. They do not qualify a different package archive. |
| [Browser report](../../evidence/browser/0.9.6/browser.json) and [bundle report](../../evidence/browser/0.9.6/bundles.json) | Generated from the installed exact packages by the example's measurement and browser scripts. Applies only to those source hashes, bundle bytes, and browser/environment. |

The reports become publicly inspectable when this checkout is published to its repository. The working-tree qualification below applies to its identified archive, not the published 0.9.6 archive. Historical evidence retains its original identities and does not establish support for earlier releases.

Documentation and utilities source corrections after publication do not change installed 0.9.6 archives. Ordinary focused source tests validate those corrections; they do not retroactively qualify the published archive. A later distribution has its own archive identity and assessment results.

## Working-tree bounded RTJ v1 qualification — 2026-12-21

A fresh package built from the current working tree, identifying itself as `runetree@0.9.6`, passed bounded qualification on **Windows x64, Node.js v24.16.0** after eligibility-audit corrections. The run completed in **16,608 ms** within its **90,000 ms** whole-command deadline: **600 passed, 0 failed, 0 skipped**, with no timeout. Archive, fixture manifest and recorded contract inputs remained unchanged during the run.

The [bounded report](../../evidence/qualification/working-tree-bounded-2026-12-21-win32.json) and [raw assertions](../../evidence/qualification/working-tree-bounded-2026-12-21-win32.tests.json) are retained byte-for-byte. Absolute paths in those outputs identify their original locations; the links here point to the retained copies.

| Input | SHA-256 |
| --- | --- |
| Working-tree `runetree-0.9.6.tgz` | `715c7a02d190bec3fdc278717b8748c77f78a1031d420904b8f381429090fc7b` |
| `rtj-v1-fixtures` manifest (`conformance/fixtures/rtj/v1/manifest.json`) | `68235ac504510877be507abcdd442a817210d652d244a84fac9078c1d5332794` |

The fixture manifest names the adopted candidate `rtj-v1-2026-12-10`; the recorded revision resource identifies the frozen contract `rtj-v1-2026-12-12`. The report retains the exact contract-file hashes, including the semantic specification and both schemas.

| Coverage | Passed checks |
| --- | ---: |
| All fixture cases | 323 |
| Load validation and load/navigation/export/reload of all 56 examples | 112 |
| Selected mutations covering all 21 action families | 21 |
| Field boundaries: 16 scenarios through four edit APIs | 64 |
| Structural boundaries | 4 |
| Eligibility, feature-example and registration audits | 76 |
| **Total** | **600** |

This is bounded regression evidence for one exact working-tree archive using its default processing limits. It excludes the exhaustive mutation target matrix and the separate public-schemas fixture-content checks. It does not cover every contract combination, other operating systems or Node.js versions, browser/Bun/Deno fixture qualification, utilities, or independent-language exchange. The archive differs from the published 0.9.6 archive identified above; this result does not qualify that published archive or establish a new release.

[Runtime requirements](runtimes.md) · [Browser integration](../guides/browser-integration.md) · [Support policy](compatibility.md) · [Documentation index](../README.md).

## Reproduce the Bun/Deno smoke checks

Use installed executables and the exact archive identified above. From the core checkout, choose a **new** output directory:

```sh
node scripts/check-bun-deno.mjs --artifact ARCHIVE_TGZ --version 0.9.7 --sha256 ARCHIVE_SHA256 --bun BUN_EXE --deno DENO_EXE --out tmp/bun-deno-new-evidence
```

The runner verifies the supplied SHA-256, stages the archive and synthetic harness, runs each runtime once with a deadline, and refuses to replace an existing report directory. It neither builds the library nor reads the external conformance fixtures. Inspect the resulting reports before retaining a new assessment; failures are recorded as failures, not retried or overwritten. `scripts/check-bun-deno-096.mjs` remains pinned to the published 0.9.6 archive.
