# Core coverage mapping review

Milestone 2 snapshot, December 8, 2026: all 56 requirements left open by milestone 1 were reviewed against test assertions and fixtures, resulting in 58 mapped requirements and 172 mapped scenarios at that point. The evidence below retains that original scope. The subsequent [sequence milestone](../sequences/README.md) adds implementations for its remaining four sequence scenarios: current totals are 59 mapped requirements and 176 mapped scenarios, with two artifact/runtime mappings and one unexecuted extended workload still blocking readiness.

This is source-test coverage review. It does not requalify historical fixtures, an archive, a runtime matrix, or every possible input combination. The manifest's `scenarioMappings` attach executable references and review notes to each scenario; `parameters` identify applicable rows of a parameterized test. Inspection verifies declared test titles and scenario accounting, while source review establishes what the assertions mean.

## Existing tests reused

| Area | Evidence reviewed |
| --- | --- |
| All 24 user field types | Phase 5 intrinsic/compiled/resolved/load/mutation cases; fixed-type endpoint and enum fixtures; collection enforcement; new primitive and shape cases |
| All 14 constraint keywords | Independent 26-type applicability matrix, evaluator boundaries, stored-JD and write enforcement, family contradictions and incompatible declarations |
| Placement and inheritance | Bilateral attachment, root/nested scope, inherited fields, local count defaults, mandatory and optional cycles, repeated ancestry and property precedence |
| Indexing and cardinality | Named/indexed root/nested range matrix, nontrivial finite counts, accepted/refused moves, insert/delete/reorder and retained descendant identity |
| Portable input | Byte/text readers, BOM and duplicate decoded members, unsafe keys, malformed syntax/shape and schema-only APIs |
| Trusted schema | Exact/enforce mode, matching rules, mismatch property paths and version default/ignore/predicate |
| Transactions and observations | Commit, rollback, no-op, nested identity restoration, ordered delivery, timestamps and isolated public reads |
| Resource policy | Default configuration, zero allowances, configured boundaries, large default/opt-in record endpoints, depth limits and atomic competing edits |

The system-oriented `rune` and `stave` types are also reviewed through the existing application-field regression and 26-type constraint matrix. They are not counted among the 24 user-type inventory. This milestone does not claim an exhaustive new Cartesian product of every operation, context, type and constraint.

## Focused additions

`test/core/coverage-boundaries.test.mjs` adds ten cases:

- `bool`, `numb` and `str` intrinsic acceptance/rejection through public loading and atomic writes, including finite extremes, subnormals, signed zero, empty/NUL strings and malformed Unicode.
- Both safe-integer collection types reject lower and upper overflow, fractional/nonfinite members and out-of-range counts without changing state.
- Safe-integer array uniqueness composes with count constraints and treats signed zero as equal.
- Every vector width rejects sparse, decorated, hidden, symbol-keyed, accessor and typed-array shapes without running accessors.
- The byte loader rejects overlong encodings, UTF-8 surrogate encodings, values above U+10FFFF, isolated continuations and truncated sequences inside otherwise valid JSON.

`test/core/coverage-budget-boundaries.test.mjs` adds eight cases:

- Exact normalized value-node and aggregate string totals accept; an allowance one below refuses in both text and object loaders. Normalized defaults such as language consume budget, so the measured input includes them.
- Record and depth policies accept below/at the configured boundary and reject excess loading and mutations atomically.
- Array and record collection policies cover below/at/above counts and preserve state on refusal.
- String budgets count UTF-16 units around a supplementary-character boundary.
- Raw byte limits count UTF-8 bytes including BOM, accept the exact boundary, and refuse before `JSON.parse`.

Signed zero is deliberately normalized by JSON, so reload assertions compare against explicit JSON numeric normalization. This is a format rule, not an unexplained discrepancy. Large default/ceiling performance and capacity qualification are separate from these small functional boundary fixtures.

## Remaining obligations

| Requirement | Existing evidence | Unmet scenarios |
| --- | --- | --- |
| `mutations.sequences` | Four fixed seeds, 60 steps each, with an independent add/update/delete child model and reload checks | Routine 20 × 100 workload; extended 200 × 500 workload; accepted/rejected coverage for all operation families; automated minimized failure replay |
| `compatibility.artifact` | Source-emitted Node package and declaration tests, plus public source export/reload checks | Imports/declarations against an exact archive; supported runtime/platform matrix against that same archive |

The two package/declaration source tests are mapped as partial evidence but were not run here. They cannot establish exact-archive compatibility even if they pass. Strict inspection must continue to fail on these six scenarios until the corresponding phases are implemented and qualified.

## Verification and reproduction

The [evidence summary](mapping-evidence.json) lists the exact 28-file ordinary-core selection, command arguments, results and post-run source/test fingerprints. The local Vitest JSON report is `tmp/coverage-mapping/vitest.json`. The report path is ignored working output; the compact evidence summary is kept in the repo.

For only the new boundary cases and manifest checks:

```sh
npx vitest run test/core/coverage-boundaries.test.mjs test/core/coverage-budget-boundaries.test.mjs test/harness/coverage-manifest.test.mjs
npm run coverage:manifest
npm run coverage:manifest -- --strict
```

The final command currently exits 1 by design. No command above executes the fixtures. No source-emitted package, release archive or runtime matrix was built or qualified during this milestone.
