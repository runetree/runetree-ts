---
title: Performance and workload profile
description: Bundle sizes, everyday Node and Chrome latencies (50-5,000 nodes), 45k/75k ceiling benchmarks, adversarial rejection timings, and practical guidance for interactive editors.
section: reference
keywords: [performance, benchmark, latency, memory, bundle, workload, chrome, node, moveBranch, manage, setKey, capacity]
---

# Performance and workload profile

This page summarizes bundle footprint, everyday editor workloads (50–5,000 nodes), 45,000- and 75,000-node ceiling runs, adversarial rejection timings, and practical guidance for interactive editors. All workload measurements call only the public `runetree` API.

- **Runtime baseline:** Node.js **≥22.13** (`0` runtime dependencies, ESM + `require(esm)`). See [Supported runtimes](runtimes.md) for requirements and evidence boundaries.
- **Scope note:** Historical T1–T4 tables below measure `0.9.4-alpha.1` on AMD Ryzen 7 5825U (Node `v22.23.5` on Linux x64 VM; Headless Chrome `158.0.8127.38` on Windows x64). Results describe their measured environments and fixtures, not universal hardware guarantees.

## Structural-edit improvements

### `0.9.6`: sibling updates no longer scale quadratically

Before `0.9.6`, every delete, move, reorder and append under a parent copied that parent's child list once per sibling it renumbered or relocated, even with no subscribers. Large indexed lists became quadratically slower. `0.9.6` reads each list once per edit. Observed commit batches are unchanged. Mean of five operations on one indexed parent, measured December 12, 2026 on Linux x64 (Node `v22.23.5`, two-vCPU cloud VM), `0.9.5-beta.3` source against the `0.9.6` source:

| Operation | 5,000 children (before → after) | 20,000 children (before → after) |
| --- | ---: | ---: |
| Delete the first child | 61 → 17 ms | 2,068 → 87 ms |
| Move the last child to the front | 237 → 128 ms | 5,181 → 426 ms |
| Reorder the first child to the end | 191 → 81 ms | 4,635 → 312 ms |
| Append 40,000 children in one `manage()` | — | 15.7 → 2.2 s |

The remaining cost of moves and reorders grows with document size, because each structural edit still re-checks the whole document.

### `0.9.5-beta.2`: direct candidate validation

A December 7, 2026 Windows x64 / Node 24.16.0 comparison against installed published `0.9.4-alpha.1` (two warmups, nine samples) measured the optimization, then unpublished and shipped in `0.9.5-beta.2`, where native edits validate detached candidates directly without constructing a replacement tree and restoration avoids repeatedly cloning descendants:

| Nodes | Published `moveBranch` p50 / p95 | Candidate `moveBranch` p50 / p95 |
| ---: | ---: | ---: |
| 50 | 12.7 / 14.6 ms | 2.6 / 5.9 ms |
| 500 | 81.9 / 92.2 ms | 19.2 / 22.8 ms |
| 2,000 | 564.8 / 746.9 ms | 134.3 / 161.3 ms |
| 5,000 | 1,456.6 / 1,687.3 ms | 396.0 / 443.1 ms |

Reorder and rename improved similarly, while no-op and rejected-operation timings stayed comparable. Full-tree snapshots, validation, and budget scans remain; reserve large hierarchy moves for discrete user actions. See [Structural-edit performance evidence](../releases/structural-performance.md) for full samples, profiling findings, and artifact digests.

---

## 1. Package & bundle footprint

Runtime dependencies: **`0`**. Moving the builder out of core reduced the minified ESM bundle; for `runetree@0.9.7`, the prebuilt `dist/runetree.esm.js` is 143,120 bytes minified, 42,666 bytes with gzip -9, and 37,590 bytes with Brotli (0.9.6 was 141,412, 42,198 and 37,183; see [Browser integration](../guides/browser-integration.md#recorded-bundle-results)). Historical bundle sizes for `runetree@0.9.4-alpha.1` (`node test/workload/measure-bundle.mjs`, decimal KB):

| Artifact | Format | Minified | Gzip (level 9) | Brotli (max) |
| --- | --- | ---: | ---: | ---: |
| `dist/runetree.esm.js` | ESM bundle | 142.3 KB | 42.6 KB | 37.5 KB |
| `dist/runetree.umd.js` | UMD bundle | 142.5 KB | 42.6 KB | 37.5 KB |

There is no separate CommonJS bundle; Node ≥22.13 loads `require("runetree")` as ESM via `require(esm)`. For pinned Vite consumer bundle measurements (small, editor, and full variants), see [Browser integration](../guides/browser-integration.md#recorded-bundle-results).

---

## 2. Everyday workloads — Node (`v22.23.5`)

Cold load and export figures are medians of 3 isolated child processes (`--expose-gc`). Interactive edit figures are warm p95 latencies after warmup:

| Workload | Nodes | Minified RTJ | Cold Parse + Validate (`expect`) | `getBranch` p95 | `setKey` p95 | Rejected `setKey` p95 | `addBranch` + `deleteBranch` p95 | `manage()` Commit p95 | Cold Export (`toRTJ` + JSON) | Heap Delta\* |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **T1: App settings** | 50 | 8.2 KB | 29.07 ms | 7 µs | 144 µs | 43 µs | 780 µs | 958 µs | 362 µs | 0.89 MiB |
| **T2: Project workspace** | 500 | 79.8 KB | 121.69 ms | 6 µs | 126 µs | 47 µs | 752 µs | 8.17 ms | 1.42 ms | 5.99 MiB |
| **T3: Live scene graph** | 2,000 | 317.7 KB | 431.60 ms | 9 µs | 282 µs | 71 µs | 773 µs | 30.30 ms | 8.28 ms | 8.67 MiB |
| **T4: Large workspace** | 5,000 | 790.9 KB | 962.16 ms | 11 µs | 233 µs | 69 µs | 868 µs | 81.03 ms | 20.16 ms | 30.69 MiB |

\* *Heap delta measures `process.memoryUsage().heapUsed` across `tryParsePortableRuneTree(..., { expect })`, including transient allocations and GC timing.*

Additional Node p95 latencies (historical `0.9.4-alpha.1` baseline):
- `manage()` rollback (2-step draft failing on step 2): `1.09 ms` (T1), `8.90 ms` (T2), `32.65 ms` (T3), `126.78 ms` (T4).
- `moveBranch` (single reparent across sibling containers): `17.21 ms` (T1), `108.55 ms` (T2), `518.64 ms` (T3), `1,305.31 ms` (T4).

---

## 3. Everyday workloads — Browser main thread (Chrome `158.0.8127.38`)

Measured on the Chrome main thread using `dist/runetree.esm.js`:

| Workload | Nodes | Minified RTJ | Parse + Validate (`expect`) | `setKey` p95 | `manage()` Commit p95 | Export (`toRTJ` + JSON) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **T1: App settings** | 50 | 8.2 KB | 29.0 ms | 0.1 ms | 0.9 ms | 0.3 ms |
| **T2: Project workspace** | 500 | 79.8 KB | 90.0 ms | 0.1 ms | 7.9 ms | 0.6 ms |
| **T3: Live scene graph** | 2,000 | 317.7 KB | 503.1 ms | 0.1 ms | 35.3 ms | 4.2 ms |
| **T4: Large workspace** | 5,000 | 790.8 KB | 1,017.0 ms | 0.1 ms | 92.8 ms | 18.2 ms |

---

## 4. Untrusted-input & adversarial rejection

Historical alpha.1 measurement via `tryParsePortableRuneTree` (warm p50 / p95), retained without changing its recorded verdicts. In the supported 0.9.7 API, duplicate decoded JSON members report `duplicate_key`; the historical `json_conversion` cells below are not current diagnostics:

| Case | Input Size | Error Code | Node p50 / p95 | Chrome p50 / p95 |
| --- | ---: | --- | ---: | ---: |
| Duplicate JSON key (top-level) | 21 B | `json_conversion` | 36 µs / 84 µs | 0.1 ms / 0.2 ms |
| Duplicate JSON key (nested in 500-node doc) | 79.8 KB | `json_conversion` | 1.33 ms / 2.37 ms | 1.7 ms / 2.0 ms |
| Oversized upload (`maxBytes: 65536` cap) | 79.8 KB | `processing_limit` | 16 µs / 22 µs | <0.1 ms / 0.1 ms |
| Nesting-depth bomb (160 levels, pre-parse scan) | 321 B | `processing_limit` | 35 µs / 65 µs | <0.1 ms / 0.1 ms |
| Expected `RuneSet` mismatch (T1 vs evolved schema) | 8.2 KB | `runeset_mismatch` | 10.47 ms / 16.63 ms | 11.9 ms / 15.5 ms |

---

<a id="5-record-ceiling-benchmarks-45k--75k"></a>

## 5. Node ceiling benchmarks (45k / 75k)

Capacity-harness browser-cache fixtures (256-character payloads plus a 464-byte RuneSet; counts exclude the RuneSet):

| Nodes | Minified RTJ bytes | JSON values | UTF-16 units in strings & keys |
| ---: | ---: | ---: | ---: |
| 45,000 | 19,193,464 (18.30 MiB) | 450,008 | 15,772,926 |
| 75,000 | 32,003,464 (30.52 MiB) | 750,008 | 26,302,926 |

The 45,000-node fixture loaded under default limits. Loading 75,000 nodes required raising `maxRecords` (75,000), `maxValueNodes` (2,000,000), and `maxTotalStringCodeUnits` (67,108,864) together—see [Limits](limits.md#2-document-processing-limits).

Peak working sets on the Windows benchmark host (MiB):

| Runtime | 45k load | 45k edit | 45k export | 75k load | 75k edit | 75k export |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| TypeScript / Chrome | 1,062 | 653 | 755 | 1,239 | 901 | 1,095 |
| TypeScript / Node | 380 | 375 | 399 | 497 | 495 | 549 |

Chrome figures are phase-specific sampled browser-process working-set sums (JS heap immediately after load was 175 MiB at 45k and 321 MiB at 75k). Node figures are cold-run process high-water marks.

---

## 6. Practical guidance for interactive editors

- **Continuous interactions (sliders, drags, coordinates):** Use direct `setKey` updates rather than wrapping every pointer frame in `manage()`. Measure your own application and browser before assuming a frame-time budget.
- **Saving `.rtj` files:** Exporting (`toRTJ()` + `JSON.stringify`) takes ~1.5 ms or less up to 500 nodes and ~4–20 ms for 2,000–5,000 nodes.
- **Large sibling lists:** Each structural edit re-checks the whole document, so add, delete, move, reorder and rename cost grows with document size (about 0.3–0.4 s per move at 20,000 nodes in the measurements above). `getBranch` and `node.branches` copy the sibling list on every call; read `node.branches` once and iterate it instead of calling `getBranch` per index in a loop.
- **Coarse transactions and large opens:** `manage()` and `moveBranch` re-verify broader document invariants, and cold-loading 2,000–5,000 nodes takes ~0.4–1.0 s. Reserve `manage()` and `moveBranch` for discrete user actions, and consider a Web Worker when opening multi-thousand-node `.rtj` files in a browser UI.

## Reproducing these measurements

```sh
npm run test:workload:check    # Vitest correctness check for T1-T4, adversarial cases, and curated examples
npm run test:workload:bundle   # Bundle sizes (raw, gzip, brotli) -> tmp/workload/bundle-report.json
npm run test:workload          # Isolated Node workload profile -> tmp/workload/node-report.json
npm run test:workload:browser  # Builds self-contained tmp/workload/browser.html for browser testing
```

Curated fixtures exercising these schemas live in `examples/appSettingsPreset.rtj`, `examples/appSettingsPreset.schema.rtj`, and `examples/sceneEditorSample.rtj`.

[Limits](limits.md) · [Browser integration](../guides/browser-integration.md) · [Structural-edit evidence](../releases/structural-performance.md) · [Documentation index](../README.md).
