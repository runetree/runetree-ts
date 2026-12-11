---
title: Browser integration
description: Integrating RuneTree in a Vite and TypeScript browser app, with summary bundle sizes and real-Chromium checks.
section: guides
keywords: [browser, vite, typescript, bundle, gzip, brotli, blob, file input, esm, ssr]
---

# Browser integration

This guide covers a minimal browser integration using Vite and TypeScript. Its example and measurements are **history from published `runetree@0.9.4-alpha.1`**; the example moves to `0.9.5-beta.2`, the first beta to be published, once it is published, and its code still uses the builder that has since moved to `runetree-utils/builder`. A separate [successor qualification record](../releases/qualification.md) repeats this integration against the local unpublished successor archive.

## Run the Vite example

The repository includes [examples/browser-vite](https://github.com/runetree/runetree-ts/tree/main/examples/browser-vite) (repository checkout only; not included in the npm package). From `examples/browser-vite`:

```sh
npm ci
npm run dev
```

Open Vite's localhost URL. **Load sample**, **Complete task**, **Try invalid edit**, and **Save RTJ** exercise the live runtime; reopen the downloaded `.rtj` with the file input. Loading uses original `Uint8Array` bytes with application-owned `expect`, 1 MiB raw and 1,000-record limits, and leaves the current document intact when a file or edit is rejected.

### Integration notes

- **Client-only DOM/file code:** The example uses DOM, file input, and `Blob` downloads and requires no Node filesystem shims or polyfills. In an SSR application, keep the file-picker and download module in client execution.
- **Tooling baseline:** The example uses ESM with Node ≥22.13, ES2022 target, Oxc minification, no source maps, and Vite's module-preload polyfill disabled (see Vite's [build options](https://vite.dev/config/build-options.html)).
- **No `sideEffects` overrides:** Leave package `sideEffects` and native-implementation checks intact so extension class identity remains consistent.

## Reproduce bundle and browser checks

```sh
npm run build
npm run measure
npx playwright install chromium
npm run verify
```

`build` checks strict TypeScript with library declarations enabled. `measure` builds three independent production variants (`small` importing only `tryValidatePortableRuneTree`, `editor` with UI + timing harness, and `full` retaining the full public namespace). `verify` checks measured source/bundle hashes and exercises all three builds in headless Chromium. Generated outputs stay under the example's ignored `dist*` and `reports` directories.

## Recorded bundle results

Historical measurement, December 7, 2026, against published `runetree@0.9.4-alpha.1` (Windows x64, Node 24.16.0, Vite 8.3.8, Rolldown 1.2.19, TypeScript 6.0.3; gzip level 9 and Brotli quality 11 per emitted JS asset, excluding HTML/CSS):

| Variant | Raw JS bytes | Gzip bytes | Brotli bytes |
| --- | ---: | ---: | ---: |
| small (`tryValidatePortableRuneTree`) | 129,851 | 39,423 | 34,927 |
| editor (includes UI & timing harness) | 139,222 | 42,514 | 37,504 |
| full public namespace | 140,487 | 42,427 | 37,459 |
| Published prebuilt ESM (separate comparison artifact) | 142,086 | 42,503 | 37,485 |

The `small` variant is only ~3 KB gzip smaller than the full namespace because `RuneTree` and `RuneData` remain retained in the current dependency graph. Treat `tryValidatePortableRuneTree` as a representation pre-check, not a separately packaged lightweight validator.

## Real-browser checks and timings

Headless Chromium `148.0.7778.96` passed all 13 checks against the exact measured build bytes over localhost request interception: sample load, valid edit, rejected edit with unchanged data, Blob download, edited-value preservation, file-input reopen, failed-load preservation, comparison-bundle execution, secure context, and zero JavaScript errors.

Warm timings on a deterministic two-record document (depth 2, three warmups, nine samples; setup/reset excluded):

| Operation | p50 ms | p95 ms |
| --- | ---: | ---: |
| load (includes `expect`) | 2.1 | 2.7 |
| edit | 0.2 | 0.2 |
| rejected | 0.1 | 0.2 |
| export (`toRTJ` + `JSON.stringify`) | 0.0 | 0.0 |

Zero-duration samples mean the operation was below timer resolution. These small-document warm observations confirm browser integration only—see [Performance](../reference/performance.md) for 50–5,000-record main-thread workloads.

Full artifact hashes, integrity digests, retained-module inventories, and raw samples live in [browser-vite-bundles.json](../../evidence/benchmarks/browser-vite-bundles.json), [browser-vite-browser.json](../../evidence/benchmarks/browser-vite-browser.json), and [browser-vite-fixture.json](../../evidence/benchmarks/browser-vite-fixture.json).

[Performance](../reference/performance.md) · [Persistence and loading](../trees/persistence.md) · [Documentation index](../README.md).
