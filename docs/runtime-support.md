# Supported runtimes

Node.js 22.13 is the minimum for `runetree` (`engines.node` is `>=22.13`). Node 22.12 can load this package with `require()`, and it still prints Node's experimental `require(esm)` warning. This package does not claim 22.12.

`runetree/extend` is supported. On Node, the `require(ESM)` smoke entry checks that `require()` and `import()` of `runetree` are the same module instance as `runetree/extend`.

See [Compatibility and maintenance](compatibility.md#extend-through-the-maintained-protocol) for the maintained extension contract.

A row below is a passed smoke entry. Skipped runtimes are left out. A skip is not a pass.

## Floor

| Node | Status | Evidence |
| --- | --- | --- |
| 22.13 | Not recorded | No complete smoke report is recorded for this Node line. |
| 24 | Not recorded | No complete smoke report is recorded for this Node line. |

The four Node entries are `dist/index.js` (ESM), `require(esm)` of that file (with the `runetree/extend` identity check), `dist/runetree.esm.js`, and `dist/runetree.umd.js` in a web-only `vm` isolate.

There is no separate CommonJS bundle. CommonJS code calls `require("runetree")`, which Node 22.13 and later load as ESM through `require(esm)`; the second entry covers it.

## Passed entries

| Target | Checks | Node | Platform | Package | Recorded |
| --- | --- | --- | --- | --- | --- |
| node-v22.23.5 (dist/index.js ESM) | 9/9 | v22.23.5 | linux-x64 | 0.9.4-alpha.1 | 2026-12-06T22:19:18.810Z |
| node-v22.23.5 (dist/runetree.esm.js) | 9/9 | v22.23.5 | linux-x64 | 0.9.4-alpha.1 | 2026-12-06T22:19:18.810Z |
| node-v22.23.5 (require(ESM) dist/index.js) | 10/10 | v22.23.5 | linux-x64 | 0.9.4-alpha.1 | 2026-12-06T22:19:18.810Z |
| web-only-vm-isolate (dist/runetree.umd.js) | 9/9 | v22.23.5 | linux-x64 | 0.9.4-alpha.1 | 2026-12-06T22:19:18.810Z |

## How this page is produced

`pnpm run test:smoke` builds `dist`, runs the Node smoke, and refreshes this page from `docs/runtime-evidence/`. `pnpm run test:smoke:all` does the same after the full smoke, so installed browsers, Bun, and Deno are recorded when they pass.

Qualification remains manual: the workflow accepts manual dispatch and calls from the manual npm release workflow. See [Publishing](publishing.md) for the release gates. The repository contains a CI definition in `.github/workflows/library.yml`. It is configured to type-check and run repository tests (excluding corpus suites), staged package qualification and lifecycle packing on Linux and Windows with Node 24 and pinned pnpm. Runtime jobs consume the same digest-identified Linux archive on Linux Node 22.13.0, Linux Node 24 and Windows Node 24 without rebuilding it. The runtime evidence gate rejects missing targets and mixed archive/version/commit identities. The workflow definition alone is not a passing hosted run.
