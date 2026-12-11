---
title: Successor alpha artifact qualification
description: Exact-archive qualification record for the unpublished 0.9.4-alpha.2 candidate, including declaration checks, Node smokes, downstream probes, and Chromium verification.
section: releases
keywords: [qualification, alpha.2, archive, sha256, declarations, smoke, chromium, downstream, fixtures]
---

# Successor alpha artifact qualification

> **History.** This records the unpublished `0.9.4-alpha.2` candidate, whose changes ship in `0.9.5-beta.2`. The beta is qualified separately; its evidence is in `evidence/qualification/` (`beta2-*`).

Completed locally December 8, 2026. **`runetree@0.9.4-alpha.2` is an unpublished local candidate.** No npm/Git tag, registry publication, deployment, or commit was performed. This companion record was written after packing; its reports live outside the qualified archive to avoid a self-referential archive hash.

Later source changes invalidate the archive identity below. After this record, `Result.unwrap` gained a fallback parameter, so current type fixtures no longer compile against this archive's declarations (detected by `npm run qualify:artifact` on December 8, 2026). A rebuilt alpha.2 archive has a different SHA-256 and requires its own record.

## Exact artifact

- Archive retained under `_tarballs/run-NmiBCH/runetree-0.9.4-alpha.2.tgz` beside this repository.
- SHA-256: `a38126468234cb3141168965afef8d3cdcf66c27188d31cb82134a31fc703faf`.
- Integrity: `sha512-SeqVzc6bi66RM1EUtAfAXgqmHEwkDZXO1ZYi6G/fxurNquNqVMd05c0gkVRU2jgAFNBRwzRksl0B1u2TWLQCmw==`.
- Installed dist manifest digest: `5b84bd44871afb82c102ad2639210b1f63c336bc1f8840cd3942900853bb3d48`.
- Source snapshot digest: `7778a2f83b6564db7f3bb62d7f770669b50b7614355790081f3338d520dd99f2`.

Reports: [successor-alpha2-qualification.json](../../evidence/benchmarks/successor-alpha2-qualification.json), [successor-alpha2-browser.json](../../evidence/benchmarks/successor-alpha2-browser.json), [successor-alpha2-bundles.json](../../evidence/benchmarks/successor-alpha2-bundles.json), and [successor-alpha2-fixture.json](../../evidence/benchmarks/successor-alpha2-fixture.json).

## Checks passed

- **Staged clean build and package qualification:** exports, schema/example validation, source maps, strict declarations, zero runtime dependencies, and import/require class identity in isolated consumers.
- **Installed public declarations:** full positive/negative consumer, typed-model, resolved-rule, inferred-add, and migration fixtures with `strict: true`, `skipLibCheck: false`, and both `exactOptionalPropertyTypes` settings.
- **Migration guide compilation:** packed successor guide compiled and ran with `false undefined task 1`.
- **Unchanged contract bytes:** both JSON Schemas, `SHA256SUMS`, and `error-rules.json` matched published alpha.1 byte-for-byte.
- **Exact-archive Node smokes:** ESM, `require(ESM)`, prebuilt ESM, and web-only VM bundle checks passed on both Node lines:

| Node | Checks by target (ESM, require, bundle, web-only VM) |
| --- | --- |
| v24.16.0 | 9/9, 10/10, 9/9, 9/9 |
| v22.13.0 | 9/9, 10/10, 9/9, 9/9 |

- **Packed runtime & downstream probes:** node-returning adds, reindexing, move/rename identity, rollback, metadata, custom factories, downstream `EditorDocument` compilation/restoration, and `runetree-ts-utils` compilation/probes passed.
- **Documentation & focused suites:** 11 runnable guide examples passed; 78 focused mutation/history/budget/type tests across 6 files passed.

## Browser and bundle evidence

An isolated copy of the Vite example substituted the alpha.2 archive and passed strict TypeScript, three production builds, and all 13 headless Chromium `148.0.7778.96` integration checks:

| Build | Raw JS bytes | Gzip bytes | Brotli bytes |
| --- | ---: | ---: | ---: |
| small | 130,524 | 39,683 | 35,214 |
| editor | 139,895 | 42,770 | 37,817 |
| full | 141,162 | 42,702 | 37,684 |

Build protocol: Vite 8.3.8, Rolldown 1.2.19, Oxc minification, ES2022, no source maps, no module-preload polyfill, gzip level 9 / Brotli quality 11 per JS asset.

## Compatibility changes and boundaries

[Migration notes](migration.md) document the breaking API shifts (node-returning `addBranch`, strict inferred-node boundaries). Published `runetree-utils` still declares an alpha.1 peer, and downstream boolean command wrappers need migration before full app qualification.

## Conformance fixtures and reproduction

The RTJ v1 conformance fixtures live in the adjacent `public-schemas/conformance/fixtures/rtj/v1/` (323 cases and 51 examples for `rtj-v1-2026-12-10`, the candidate adopted by the frozen `rtj-v1-2026-12-12`); start at `public-schemas/conformance/README.md`. `npm run fixtures:check` runs `public-schemas/scripts/check-fixtures.py`, which checks the fixture inventory, hashes and contract references without executing cases. Qualification runs against the fixtures are separate and excluded from the commands below. This record's `0.9.4-alpha.2` results used the earlier 280-case set, which has since been removed.

Reproduce archive qualification:

```sh
npm run test:package
node scripts/qualify-successor.mjs --package-report PACKAGE_REPORT.json --node PATH_TO_NODE_22_13
```

Then run `node verify-browser.mjs` in the printed browser directory and attach results back in this repository:

```sh
node scripts/finalize-successor.mjs --report SUCCESSOR_REPORT.json
```

[Migration notes](migration.md) · [Publishing](publishing.md) · [Supported runtimes](runtime-support.md) · [Documentation index](../README.md).
