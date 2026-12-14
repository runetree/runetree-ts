# Capacity checks and external measurements

Ordinary tests:

```sh
npx vitest run test/classes/capacity-limits.test.mjs
```

The capacity suite verifies up to 1,000 initial roots, acceptance at depths 1, 8
and 32, rejection at one level beyond the current default (`maxDepth: 62`, so
depth 63 is rejected), and fixture node budgets.

## Performance measurements

```sh
npm run test:capacity
npm run test:capacity:browser
```

The Node runner writes `tmp/capacity/node-report.json`. Each scenario gets three
fresh child processes, a 20-second timeout per sample, and a 512-MiB V8 heap cap.
This is not a total process-memory cap. Timings include parse, construction,
lookup, edit, export, UTF-8 measurement, stringify, and reload.
Reports preserve all samples; console summaries use medians. The harness does not
assert machine-dependent timing thresholds and does not search until an out-of-memory crash.

`tmp/capacity/browser.html` is a self-contained browser harness. Open it in each target
browser/device and click Run. It uses the same fixtures and measures actual main-thread
operations, yielding between scenarios. A single operation remains synchronous and
can pause the page. Browser defaults omit the 5,000/10,000-root scenarios. Download
the JSON for comparison. Browser heap data is left unavailable rather than estimated
from Node measurements. No browser run is implied by generating the HTML.

## Interpreting capacity

- Depth counts data levels: a root is level one. Depth alone does not bound width,
  root count, application-field nesting, or total nodes.
- There is no universal initial-root-count cap; per-Rune cardinality rules apply.
  A root Rune with `maxCount: 1`, for example, permits at most one root of that type.
- Input, parsed objects, runtime nodes, export snapshots, and serialized strings
  can coexist. File size is not a prediction of peak memory. Heap deltas here include
  transient allocations and GC noise; they are not retained-size measurements.
- Choose application-specific budgets for load, edits, exports, and memory on your
  slowest supported device. If a synchronous operation exceeds the interactive budget,
  consider a worker, smaller documents, or incremental UI work.

## Measurement semantics

`utf8Bytes` measures compact JSON UTF-8 bytes in the benchmark harness.
RuneTree does not schedule measurements. Portable parsers enforce the configured
raw-input `maxBytes` budget; this benchmark measurement does not set that budget.
Structural depth limits remain part of core validation.
Heap samples are process diagnostics, not document memory estimates.

## Current harness ownership

Ordinary workload correctness checks import current source. Shared capacity scenarios use the public `toRTJ()` export, so source tests do not import compiled storage symbols. Standalone Node/browser measurements build first and use compiled code intentionally.

The obsolete `description-access.mjs`, `realtime.mjs` and its `realtime-investigate.mjs` driver were retired on December 5, 2026. Their SDJ document shapes, removed APIs and mixed source/build identities no longer provide current measurements. Historical reports retain their original scope. Current maintained measurements are `npm run test:capacity` and the `test:workload*` commands; those cover core capacity and workload behavior without claiming realtime or downstream integration support.

The uncollected `test/compatibility/numeric-checkpoint.delta.mjs` was also retired: it targets removed SDJ delta/realtime packages and APIs. Current integration qualification belongs to the maintained downstream/conformance owners and is not implied by core coverage.

`npm run test:distribution` now runs the same isolated clean-package qualification as `npm run test:package`: freshly compiled/bundled output, archive resources, schema bytes, declarations, and packed consumer smoke checks. It does not run fixture qualification.
