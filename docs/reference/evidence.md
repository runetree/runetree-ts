---
title: 0.9.6 evidence
description: Exact published package identities and the applicability of retained assessment reports.
section: reference
keywords: [evidence, artifact, integrity, runtime, qualification]
---

# 0.9.6 evidence

The supported starting point is **0.9.6** with frozen **RTJ v1 `rtj-v1-2026-12-12`**. Package identity, contract integrity, source tests, browser checks, and fixture qualification establish different things.

## Published package identity

Read-only npm metadata checked on **2026-12-13** reported `beta` and `latest` pointing to `0.9.6` for both packages. Install exact versions to reproduce them. Dist-tags can move; archive integrity identifies bytes.

| Package | npm SHA-512 integrity |
| --- | --- |
| `runetree@0.9.6` | `sha512-LIvrzqbYfmVwqG1KWhbZlfVCC4fM7pf0WXD4K/lObu7uSsWbP8CFXBUkEwzikXtUvKu6BnrqHbQP4gi9cgJwTA==` |
| `runetree-utils@0.9.6` | `sha512-bEerijcLCGFyY6xJBE9KYPGDKrRmgxN5gU6+8PGUY0Lx1EKxbPitQUq3rE8cHaBv6r/m7AJdOUwWpNMTkSkZRQ==` |

Repository tags `v0.9.6` exist locally in core and utilities. A local tag alone is not proof of remote publication or qualification.

## Assessment boundaries

The existing artifact and Node reports below are retained byte-for-byte from their original assessment outputs, without rerunning those assessments. The browser and Bun/Deno reports identify their separately executed checks. Embedded absolute paths describe the original environment, not requirements for readers.

| Report | Identity and scope |
| --- | --- |
| [Core artifact report](../../evidence/qualification/0.9.6/artifact.json) and [runtime reports](../../evidence/qualification/0.9.6/runtime-reports.json) | Core archive SHA-256 `dc73fda8e143845b961962affa2074eda05920a5856ce2e63ae4dd56ca71a2b4`, matching the npm integrity above. The December 12 report identifies Node/platform smoke targets and artifact checks, with source and dirty-file inventory identities. |
| [Bun and Deno reports](../../evidence/runtime-evidence/0.9.6-bun-deno-win32-2026-12-13/summary.json) | December 13, Windows x64: Bun 1.4.5 and Deno 2.9.8 each passed 20/20 synthetic core checks, split between module and bundled ESM. The exact core archive above was extracted without rebuilding. Reports include runtime identity, harness/distribution hashes and raw output. No utilities or external fixture assessment was run. |
| [Utilities identity and assessment](https://github.com/runetree/runetree-ts-utils/tree/main/evidence/0.9.6) | Utilities archive SHA-256 `c59965053c71f72f0ca8c58711ce9a27f4ce0c12225cecec6d3e96ab94c159af`, matching npm integrity above. The report records checked documentation examples and package/runtime checks. |
| Public-schemas frozen inventories and freeze record | Establish the frozen contract identity and the exact scope of its original assessment. They do not qualify a different package archive. |
| [Current browser report](../../evidence/browser/0.9.6/browser.json) and [bundle report](../../evidence/browser/0.9.6/bundles.json) | Generated from the installed exact packages by the example's measurement and browser scripts. Applies only to those source hashes, bundle bytes, and browser/environment. |

The reports become publicly inspectable when this checkout is published to its repository. This index does not claim complete fixture qualification of 0.9.6. Historical evidence retains its original identities and does not establish support for earlier releases.

Documentation and utilities source corrections after publication do not change installed 0.9.6 archives. Ordinary focused source tests validate those corrections; they do not retroactively qualify the published archive. A later distribution has its own archive identity and assessment results.

[Runtime requirements](runtimes.md) · [Browser integration](../guides/browser-integration.md) · [Support policy](compatibility.md) · [Documentation index](../README.md).

## Reproduce the Bun/Deno smoke checks

Use installed executables and the exact archive identified above. From the core checkout, choose a **new** output directory:

```powershell
node scripts/check-bun-deno-096.mjs --artifact ../_release/runetree-0.9.6/package.tgz --bun "$env:USERPROFILE/.bun/bin/bun.exe" --deno "$env:USERPROFILE/.deno/bin/deno.exe" --out tmp/bun-deno-096-new-evidence
```

The runner verifies the pinned SHA-256/SHA-512, stages the archive and synthetic harness, runs each runtime once with a deadline, and refuses to replace an existing report directory. It neither builds the library nor reads the external conformance fixtures. Inspect the resulting reports before retaining a new assessment; failures are recorded as failures, not retried or overwritten.
