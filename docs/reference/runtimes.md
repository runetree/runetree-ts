---
title: Supported runtimes
description: Runtime requirements for the 0.9.6 supported beta.
section: reference
keywords: [node, bun, deno, browser, runtime, esm]
---

# Supported runtimes

For Node.js, `runetree@0.9.6` and `runetree-utils@0.9.6` declare a minimum of **22.13**. The packages use ESM; Node's `require(esm)` can load core without a separate CommonJS bundle. Extensions and utilities must share one compatible core module instance.

Browser applications bundle the public entries with their build tool. Core needs no Node filesystem polyfill; application code owns file selection, downloads, and persistence. See the current [Vite integration](../guides/browser-integration.md). Only utilities' React entry requires React; JSON Schema import requires Ajv and a browser CSP permitting its meta-schema compilation.

## Bun and Deno

Core **`runetree@0.9.6` supports the tested Bun and Deno configurations below**. Both runtimes passed the public-API smoke suite against the exact published archive on Windows x64, checked December 13, 2026:

| Runtime | Module ESM | Bundled ESM | Result |
| --- | --- | --- | --- |
| Bun **1.4.5** | 10/10 checks | 10/10 checks | Passed |
| Deno **2.9.8** | 10/10 checks | 10/10 checks | Passed |

The suite covers construction, validation, editing and rollback, portable UTF-8 export/reload with trusted rules, schema-only workflows, and identifier boundaries. The [Bun report](../../evidence/runtime-evidence/0.9.6-bun-deno-win32-2026-12-13/bun.json), [Deno report](../../evidence/runtime-evidence/0.9.6-bun-deno-win32-2026-12-13/deno.json), and [summary](../../evidence/runtime-evidence/0.9.6-bun-deno-win32-2026-12-13/summary.json) retain runtime versions, archive identity, harness hashes, target results, and raw output. These tested versions are not inferred minimum versions. Utilities entries were not assessed by these core smoke runs.

The dedicated [Bun](../../test/runtime-smoke/run-bun.mjs) and [Deno](../../test/runtime-smoke/run-deno.mjs) runners are staged beside the extracted archive by [the exact-archive runner](../../scripts/check-bun-deno-096.mjs); distribution bytes are checked before and after execution. See [0.9.6 evidence](evidence.md) for the Node and browser results.

A Node VM test and a real-browser test exercise different environments; each report identifies its actual target.

Earlier packages are unsupported. Their [preserved smoke records](../releases/runtime-support.md) are historical information only.

[Support policy](compatibility.md) · [Documentation index](../README.md).
