---
title: Structural-edit performance evidence
description: Profiling findings, implementation notes, and before/after benchmark evidence for the move, reorder, and rename optimization.
section: releases
keywords: [performance, structural, moveBranch, reorderBranch, renameBranch, profile, benchmark, evidence, restoration]
---

# Structural-edit performance evidence

Implemented December 7, 2026: move, reorder, and rename optimization. Transformation remains deferred and error design is unchanged.

## Findings and changes

The T3 CPU profile attributed approximately 75% of inclusive samples to restoration-target validation, largely constructing a full replacement document. Restoration also cloned each record together with its descendants and then discarded the cloned branches. Both costs scaled with unrelated document size and nesting.

- **Direct detached candidate validation:** Native structural edits now validate the detached candidate directly using existing envelope, record-shape, metadata, field, and structure validators. All records are still validated (no cached prior-valid shortcuts). Shared unchanged definitions and captured native prototype/static surfaces gate this fast path; subclasses, overridden methods, internal stored-node facades, and any failed fast validation fall back to the original constructor path so rejection error chains stay identical. Full restoration continues to use the constructor path.
- **Local-only restoration cloning:** Restoration closures clone only local record data; children carry their own identity-bound restoration entries. Commit order, guards, per-node mutation versions, processing budgets, metadata, notifications, and rollback remain unchanged.

This retains full candidate snapshots, all-record checks, binding walks, and budget scans—improving constant factors rather than claiming subtree-only complexity. Large moves remain discrete actions, and no-op/rejected latencies stayed similar.

## Evidence

Reports below record sorted dist file SHA-256 manifest digests, runtime, hardware, fixture hashes, record counts, depths, moved subtree size, harness hashes, and raw samples. Baseline is installed published `0.9.4-alpha.1`; the candidate was unpublished when measured and shipped in `0.9.5-beta.2`.

- [Published baseline](../../evidence/benchmarks/structural-published-baseline.json)
- [Candidate](../../evidence/benchmarks/structural-candidate.json)

Environment: Node 24.16.0, Windows x64, Ryzen 7 5825U. Two warmups, nine samples, nearest-rank p50/p95; inverse resets excluded from timings.

| Fixture | Operation | Published p50 / p95 ms | Candidate p50 / p95 ms |
| --- | --- | ---: | ---: |
| T1 | move | 12.66 / 14.57 | 2.63 / 5.91 |
| T1 | reorder | 11.07 / 26.46 | 2.71 / 3.80 |
| T1 | rename | 11.06 / 14.51 | 3.30 / 5.58 |
| T1 | noop | 0.55 / 2.48 | 0.52 / 0.67 |
| T1 | rejected | 0.25 / 0.33 | 0.21 / 0.67 |
| T2 | move | 81.89 / 92.23 | 19.24 / 22.76 |
| T2 | reorder | 85.52 / 147.22 | 17.69 / 21.22 |
| T2 | rename | 83.05 / 101.49 | 17.72 / 20.91 |
| T2 | noop | 6.32 / 16.97 | 5.45 / 6.44 |
| T2 | rejected | 1.12 / 1.68 | 1.03 / 1.35 |
| T3 | move | 564.83 / 746.88 | 134.32 / 161.32 |
| T3 | reorder | 517.63 / 585.44 | 119.28 / 164.10 |
| T3 | rename | 532.32 / 604.58 | 122.64 / 180.30 |
| T3 | noop | 33.69 / 36.23 | 50.48 / 54.84 |
| T3 | rejected | 7.28 / 11.09 | 8.49 / 9.77 |
| T4 | move | 1,456.57 / 1,687.28 | 395.99 / 443.10 |
| T4 | reorder | 1,338.54 / 1,519.32 | 366.65 / 436.38 |
| T4 | rename | 1,290.33 / 1,555.26 | 332.06 / 409.81 |
| T4 | noop | 89.22 / 99.99 | 81.04 / 90.36 |
| T4 | rejected | 14.11 / 20.27 | 14.08 / 20.85 |

Reproduce after building:

```sh
node scripts/profile-structural-edits.mjs --package PACKAGE_DIRECTORY --out REPORT.json --iterations 9 --warmup 2 --profile T3:move
```

## Validation

- Clean build and compile passed; default non-corpus suite passed (160 files, 3,057 tests).
- Differential tests compared public-native vs. constructor paths across results, errors, metadata, snapshots, budgets, node identity, observations, count refusals, and rollback.
- Error-rule consistency check passed; ESLint reported zero errors. Corpus suites were not run, and browser timings remain unverified for this candidate.

[Performance](../reference/performance.md) · [Qualification](qualification.md) · [Documentation index](../README.md).
