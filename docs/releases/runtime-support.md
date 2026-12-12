---
title: Supported runtimes and smoke evidence
description: Node.js 22.13+ runtime floor, hosted CI smoke entries for published alpha.1, historical smoke entries, and evidence refresh instructions.
section: releases
keywords: [runtime, node, esm, require, smoke, ci, platform, linux, windows]
---

# Supported runtimes

Node.js 22.13 is the declared minimum for `runetree` (`engines.node` is `>=22.13`). Node 22.12 is outside the claimed range.

`runetree/extend` is supported. On Node, the `require(ESM)` smoke entry verifies that `require()` and `import()` of `runetree` share the same module instance as `runetree/extend`. See [Extending RuneTree](../trees/extending.md) and [Compatibility](../reference/compatibility.md) for the maintained extension contract.

The runtime evidence on this page identifies the published `0.9.4-alpha.1` archive and the unpublished `0.9.4-alpha.2` archive. The beta releases are recorded in [Publishing](publishing.md) and `evidence/qualification/`; each new release adds its own exact-archive record. The [publishing record](publishing.md) identifies the published alpha archive and successful hosted qualification run. Older smoke rows below do not identify that archive by digest and must not be used to qualify its bytes. Skipped or unavailable evidence is not a pass.

## Published artifact and documentation checks

The published `0.9.4-alpha.1` archive has SHA-256 `07c634973cbe11a18db0893dd2e2bffc30b71ef5e300c83069c0c0af83e30dea`, from source commit `3bd6c3964c8467dfd1b88a784b32b33e6b9f9aecf2368172b79738e5b61c64ee`. Publication records the successful [hosted qualification](https://github.com/runetree/runetree-ts/actions/runs/47901100607); its raw per-runtime reports were audited on 2026-12-08. Every report records that archive SHA-256 and source commit, and all 12 hosted targets passed with no skips (below).

The 2026-12-07 documentation pass independently installed that published version with matching npm SHA-512 integrity on **Node v24.16.0, Windows x64, npm 10.2.2**. Runnable examples passed, and typed examples compiled with **TypeScript 6.0.3** (`strict`, `NodeNext`, `@types/node` 24.19.4, library declaration checks enabled). No real browser, Bun, or Deno ran in that pass.

## Unpublished `0.9.4-alpha.2` archive (history)

The unpublished `0.9.4-alpha.2` archive has separate [qualification evidence](qualification.md), including exact-archive Node 22.13/24 smoke checks and real Chromium integration. Those results apply only to that identified archive and do not replace the published alpha.1 records below.

## Focused Vite browser integration

The [browser integration guide](../guides/browser-integration.md) records a Vite 8.3.8 / TypeScript 6.0.3 build against published `0.9.4-alpha.1` passing strict declaration checking and 13 checks in headless Chromium 148.0.7778.96 on Windows x64.

## Floor evidence for the published archive

| Node | Status | Evidence |
| --- | --- | --- |
| 22.13 | Confirmed | Hosted `v22.13.0` on `linux-x64`: 4/4 targets passed against the published archive, 2026-12-07T19:36:27.288Z. |
| 24 | Confirmed | Hosted `v24.22.3` on `linux-x64` (2026-12-07T19:36:27.228Z) and `win32-x64` (2026-12-07T19:36:37.973Z): 4/4 targets each. Focused consumer examples also passed on Windows Node v24.16.0. |

## Hosted release entries

From [run 47901100607](https://github.com/runetree/runetree-ts/actions/runs/47901100607), archive SHA-256 `07c634973cbe11a18db0893dd2e2bffc30b71ef5e300c83069c0c0af83e30dea`. Runtime jobs consumed the same Linux-built archive without rebuilding it.

| Target | Checks | Node | Platform | Recorded |
| --- | --- | --- | --- | --- |
| dist/index.js ESM | 9/9 | v22.13.0 | linux-x64 | 2026-12-07T19:36:27.288Z |
| require(ESM) dist/index.js | 10/10 | v22.13.0 | linux-x64 | 2026-12-07T19:36:27.288Z |
| dist/runetree.esm.js | 9/9 | v22.13.0 | linux-x64 | 2026-12-07T19:36:27.288Z |
| web-only-vm-isolate (dist/runetree.umd.js) | 9/9 | v22.13.0 | linux-x64 | 2026-12-07T19:36:27.288Z |
| dist/index.js ESM | 9/9 | v24.22.3 | linux-x64 | 2026-12-07T19:36:27.228Z |
| require(ESM) dist/index.js | 10/10 | v24.22.3 | linux-x64 | 2026-12-07T19:36:27.228Z |
| dist/runetree.esm.js | 9/9 | v24.22.3 | linux-x64 | 2026-12-07T19:36:27.228Z |
| web-only-vm-isolate (dist/runetree.umd.js) | 9/9 | v24.22.3 | linux-x64 | 2026-12-07T19:36:27.228Z |
| dist/index.js ESM | 9/9 | v24.22.3 | win32-x64 | 2026-12-07T19:36:37.973Z |
| require(ESM) dist/index.js | 10/10 | v24.22.3 | win32-x64 | 2026-12-07T19:36:37.973Z |
| dist/runetree.esm.js | 9/9 | v24.22.3 | win32-x64 | 2026-12-07T19:36:37.973Z |
| web-only-vm-isolate (dist/runetree.umd.js) | 9/9 | v24.22.3 | win32-x64 | 2026-12-07T19:36:37.973Z |

The web-only `vm` isolate is not browser execution. No real browser, Bun, or Deno ran in this qualification.

The four Node entries are `dist/index.js` (ESM), `require(esm)` of that file (with the `runetree/extend` identity check), `dist/runetree.esm.js`, and `dist/runetree.umd.js` in a web-only `vm` isolate. There is no separate CommonJS bundle; Node ≥22.13 loads `require("runetree")` as ESM via `require(esm)`.

## Historical smoke entries

These entries predate publication; their version string alone does not establish equality with the published archive.

| Target | Checks | Node | Platform | Package | Recorded |
| --- | --- | --- | --- | --- | --- |
| node-v22.23.5 (dist/index.js ESM) | 9/9 | v22.23.5 | linux-x64 | 0.9.4-alpha.1 | 2026-12-06T22:19:18.810Z |
| node-v22.23.5 (dist/runetree.esm.js) | 9/9 | v22.23.5 | linux-x64 | 0.9.4-alpha.1 | 2026-12-06T22:19:18.810Z |
| node-v22.23.5 (require(ESM) dist/index.js) | 10/10 | v22.23.5 | linux-x64 | 0.9.4-alpha.1 | 2026-12-06T22:19:18.810Z |
| web-only-vm-isolate (dist/runetree.umd.js) | 9/9 | v22.23.5 | linux-x64 | 0.9.4-alpha.1 | 2026-12-06T22:19:18.810Z |

## Refreshing smoke evidence

Checked-in smoke JSON lives under `evidence/runtime-evidence/`; the release assessment above is a manual supplement. `pnpm run test:smoke` builds `dist`, runs Node smoke checks, and regenerates this page via `scripts/publish-runtime-smoke.mjs` (`pnpm run test:smoke:all` runs full smoke including installed browsers, Bun, and Deno). Reconcile artifact identities before treating regenerated rows as release evidence.

CI workflow `.github/workflows/library.yml` runs type-checking, the default test suite (no qualification runs), staged package qualification, and lifecycle packing on Linux and Windows (Node 24, pinned pnpm), then consumes the digest-identified Linux archive across Linux Node 22.13.0, Linux Node 24, and Windows Node 24 without rebuilding. See [Publishing](publishing.md) for release gates.
