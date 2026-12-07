# Typical Workload Profile

This page complements the 45,000- and 75,000-record ceiling benchmarks in [Limits](limits.md#browser-cache-benchmark-at-the-record-boundaries) with measurements on everyday editor workloads—from 50-record settings files up to 5,000-record workspaces and scene graphs.

All measurements call only the **public `runetree` API** (`tryParsePortableRuneTree`, `expect`, `getBranch`, `setKey`, `addData`, `deleteBranch`, `moveBranch`, `manage`, `toRTJ`).

**Timing environment:** AMD Ryzen 7 5825U. Node figures: Linux x64 VM, Node `v22.23.5`. Chrome figures: Windows (`win32-x64`), Headless Chrome `158.0.8127.38`. Results describe this environment and fixture set, not universal hardware guarantees.

---

## 1. Package & Bundle Footprint

Runtime dependencies: **`0`** (`package.json` has no `dependencies`). Sizes are for `runetree` `0.9.4-alpha.1`, measured with `node test/workload/measure-bundle.mjs` (decimal KB). The timing sections below describe the timing environment above. Run `npm run test:workload` (Node) and `npm run test:workload:browser` (Chrome) to measure your own build.

| Artifact | Format | Minified | Gzip (level 9) | Brotli (max) |
| --- | --- | ---: | ---: | ---: |
| `dist/runetree.esm.js` | ESM bundle | 142.3 KB | 42.6 KB | 37.5 KB |
| `dist/runetree.umd.js` | UMD bundle | 142.5 KB | 42.6 KB | 37.5 KB |

There is no separate CommonJS bundle. CommonJS code calls `require("runetree")`, which Node 22.13 and later load as ESM through `require(esm)`.

---

## 2. Everyday Workloads — Node (`v22.23.5`)

Cold load and export figures are medians of 3 isolated child processes (`--expose-gc`). Interactive edit figures are warm p95 latencies measured after warmup.

| Workload | Records | Minified RTJ | Cold Parse + Validate (`expect`) | `getBranch` p95 | `setKey` p95 | Rejected `setKey` p95 | `addData` + `deleteBranch` p95 | `manage()` Commit p95 | Cold Export (`toRTJ` + JSON) | Heap Delta\* |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **T1: App settings** | 50 | 8.2 KB | 29.07 ms | 7 µs | 144 µs | 43 µs | 780 µs | 958 µs | 362 µs | 0.89 MiB |
| **T2: Project workspace** | 500 | 79.8 KB | 121.69 ms | 6 µs | 126 µs | 47 µs | 752 µs | 8.17 ms | 1.42 ms | 5.99 MiB |
| **T3: Live scene graph** | 2,000 | 317.7 KB | 431.60 ms | 9 µs | 282 µs | 71 µs | 773 µs | 30.30 ms | 8.28 ms | 8.67 MiB |
| **T4: Large workspace** | 5,000 | 790.9 KB | 962.16 ms | 11 µs | 233 µs | 69 µs | 868 µs | 81.03 ms | 20.16 ms | 30.69 MiB |

\* *Heap delta measures `process.memoryUsage().heapUsed` across `tryParsePortableRuneTree(..., { expect })`. It is a process diagnostic that includes transient allocations and GC timing, not retained document memory.*

Additional Node structural operation latencies (p95):
- `manage()` rollback (2-step draft failing on step 2): `1.09 ms` (T1), `8.90 ms` (T2), `32.65 ms` (T3), `126.78 ms` (T4).
- `moveBranch` (single reparent across sibling containers): `17.21 ms` (T1), `108.55 ms` (T2), `518.64 ms` (T3), `1,305.31 ms` (T4).

---

## 3. Everyday Workloads — Browser Main Thread (Chrome `158.0.8127.38`)

Measured directly on the Chrome main thread using `tmp/workload/browser.html` (built from `dist/runetree.esm.js`).

| Workload | Records | Minified RTJ | Parse + Validate (`expect`) | `setKey` p95 | `manage()` Commit p95 | Export (`toRTJ` + JSON) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **T1: App settings** | 50 | 8.2 KB | 29.0 ms | 0.1 ms | 0.9 ms | 0.3 ms |
| **T2: Project workspace** | 500 | 79.8 KB | 90.0 ms | 0.1 ms | 7.9 ms | 0.6 ms |
| **T3: Live scene graph** | 2,000 | 317.7 KB | 503.1 ms | 0.1 ms | 35.3 ms | 4.2 ms |
| **T4: Large workspace** | 5,000 | 790.8 KB | 1,017.0 ms | 0.1 ms | 92.8 ms | 18.2 ms |

---

## 4. Untrusted-Input & Adversarial Rejection

Measured via `tryParsePortableRuneTree` (warm p50 / p95):

| Case | Input Size | Error Code | Node p50 / p95 | Chrome p50 / p95 |
| --- | ---: | --- | ---: | ---: |
| Duplicate JSON key (top-level) | 21 B | `json_conversion` | 36 µs / 84 µs | 0.1 ms / 0.2 ms |
| Duplicate JSON key (nested in 500-record doc) | 79.8 KB | `json_conversion` | 1.33 ms / 2.37 ms | 1.7 ms / 2.0 ms |
| Oversized upload (`maxBytes: 65536` cap) | 79.8 KB | `processing_limit` | 16 µs / 22 µs | <0.1 ms / 0.1 ms |
| Nesting-depth bomb (160 levels, pre-parse scan) | 321 B | `processing_limit` | 35 µs / 65 µs | <0.1 ms / 0.1 ms |
| Expected `RuneSet` mismatch (T1 vs evolved schema) | 8.2 KB | `runeset_mismatch` | 10.47 ms / 16.63 ms | 11.9 ms / 15.5 ms |

---

## 5. Practical Guidance for Interactive Editors

- **60 fps per-frame edits (`16.6 ms` budget):** Direct lookups (`getBranch`), field updates (`setKey`), rejected invalid edits, and `addData`/`deleteBranch` stay well under **1.5 ms** even on 5,000-record documents (`setKey` stays at **~0.1 ms** in Chrome across all four tiers).
- **Saving `.rtj` files:** Exporting (`toRTJ()` + `JSON.stringify`) takes **~1.5 ms or less** up to 500 records and **~4–20 ms** for 2,000–5,000 records.
- **Coarse transactions and large opens:** `manage()` and `moveBranch` re-verify broader document invariants, and cold-loading 2,000–5,000-record documents takes ~0.4–1.0 s. Use direct `setKey` edits during continuous drags/sliders, reserve `manage()` and `moveBranch` for discrete user actions, and consider a Web Worker when opening multi-thousand-record `.rtj` files in a browser UI.

---

## Reproducing These Measurements

```sh
npm run test:workload:check    # Vitest correctness check for T1–T4, adversarial cases, and curated examples
npm run test:workload:bundle   # Bundle sizes (raw, gzip, brotli) -> tmp/workload/bundle-report.json
npm run test:workload          # Isolated Node workload profile -> tmp/workload/node-report.json
npm run test:workload:browser  # Builds self-contained tmp/workload/browser.html for browser testing
```

Curated compact `.rtj` fixtures exercising these schemas live in `examples/appSettingsPreset.rtj`, `examples/appSettingsPreset.schema.rtj`, and `examples/sceneEditorSample.rtj`.
