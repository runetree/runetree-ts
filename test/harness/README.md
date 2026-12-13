# Core coverage harness

These tests exercise the harness using small synthetic inputs. They run in the normal Vitest configuration and do not discover, read, or execute the external fixtures or retained assessments.

```sh
npx vitest run test/harness/actions.test.mjs test/harness/coverage-manifest.test.mjs
npm run coverage:manifest
```

The second command inspects references and reports gaps; it does not execute referenced tests. Add `-- --strict` to reject mandatory gaps. References must name an actual static `test`/`it` declaration or parameterized title in an ordinary core test file; a matching comment is insufficient. Parameter metadata identifies the relevant fixture row and remains subject to source review.

Each requirement has scenario-level mappings and review notes. A mapped requirement must have evidence for every scenario. Partial requirements retain their useful references while listing their unmet scenarios. After the [sequence milestone](../sequences/README.md), 59 of 60 requirements and 176 scenarios have source mappings. Two exact-artifact/runtime scenarios remain unmapped, and the explicit extended sequence profile passed 200 × 500 operations on December 8, 2026. Strict mode rejects both mapping gaps and known unexecuted mandatory scenarios. `mapped` records reviewed source assertions, not a passing release qualification. `npm run qualify:artifact` executes the two artifact scenarios against one exact archive; see the plan's exact-artifact command section.

The [mapping review](MAPPING.md) explains reused coverage, focused additions and remaining work. The [local evidence summary](mapping-evidence.json) records the exact selected test files and results; source-emitted package/declaration references are explicitly not executed in this milestone.

The [coverage manifest](../coverage-manifest.json) tracks obligations. The [implementation plan](PLAN.md) tracks the complete alpha to beta to 1.0.0 work.

The RTJ v1 conformance fixtures live in the adjacent `public-schemas/conformance/fixtures/rtj/v1/`: 323 cases for `rtj-v1-2026-12-10` in `cases.json` and 51 example documents in `examples/`. Start at `public-schemas/conformance/README.md`; `npm run fixtures:check` verifies membership, hashes and contract references without executing cases. The qualification drivers below read the fixtures and the neutral suite (`conformance/suite/`) from that checkout (`--rtj-root`, default `../public-schemas`) and require the exact fixture manifest SHA-256.

The qualification harness lives in `test/qualification/`: `actions.mjs` (enumerating selectors and explicit processing-profile binding), `registration.mjs`, the TypeScript `adapter.mjs` for the neutral suite, and the `examples/` audits. It imports the library as `runetree-under-test`: `vitest.config.js` maps that name to `src/index.ts` for ordinary tests, and each driver maps it to the unpacked archive in a private stage. The files are copied unchanged, so there is no source rewriting and no drift check. Fixture hashes always cover raw bytes.

## Harness integration

### Bounded regression run

This is the standard workflow for an explicitly requested validation against the fixtures: use `npm run qualify:bounded` once against the selected archive and pinned fixture manifest. Ordinary development does not implicitly authorize a qualification run. It runs all fixture cases, load/navigation/export/reload of all examples, and these checked-in regressions in one Vitest launch:

- [Mutation selections](../qualification/bounded-mutations.json): 21 fixed identities covering every mutation action family, with a coverage rationale per case. A disappeared/ineligible target fails instead of silently selecting another or skipping. Only the selected small examples are searched to reselect those identities.
- [Field boundaries](../qualification/bounded-boundaries.json): 16 scenarios exercised through set, merge, replace and document APIs (64 tests). They assert valid writes and reloads, rejected writes leaving the whole document unchanged, and rejection of invalid stored values. Covers numeric bounds and integer domains, Unicode length, enum/const, array/object cardinality and member rules, uniqueness, encodings, and the adopted multipleOf behavior.
- Four structural boundary tests: root counts min=2/max=3, moves at source minimum and destination maximum, and incompatible parent placement. Mutation selections also cover required/optional fields, singleton/protected counts, indexed naming/renumbering, compatible moves, rollback and export isolation.
- Three implementation audit files: eligibility, feature examples and registration. The sample-data checks verify fixture content rather than the implementation, so they run in public-schemas (`node --test test/*.test.mjs` there).

```sh
npm run qualify:bounded -- --artifact EXACT_ARCHIVE.tgz --sha256 ARCHIVE_SHA256 --fixtures-sha256 MANIFEST_SHA256 --out NEW_REPORT.json [--rtj-root PATH_TO_PUBLIC_SCHEMAS] [--fixtures-manifest MANIFEST.json]
```

Add `--freeze-evidence NEW_DIR --frozen-on YYYY-MM-DD` to write RTJ freeze evidence from a passed run: `checks.json` (the 425 neutral checks: every fixture case plus load validation and load/export/reload of every example), `report.json` and `freeze-request.json`, in the format of public-schemas `scripts/FREEZE-TOOLING.md`. Nothing is written for a failed run, and the contract must still be the alpha about to be frozen. Then `python scripts/update-contract.py --freeze NEW_DIR/freeze-request.json` in public-schemas performs the freeze.

An independent supervisor enforces a **90-second deadline for preparation and testing together**, killing the worker process tree on timeout. The test subprocess also retains its shorter 60-second cap. No retries or continuation loops occur. On Windows the executing account must have permission to terminate its child process tree; this agent sandbox denies `taskkill`, so an agent run requires execution outside that sandbox. Ordinary local terminal execution uses the current account. A synthetic test verifies timeout termination including a descendant; it loads no fixtures.

Reports record coverage selections, expected and actual counts, per-audit counts, archive/manifest hashes, the contract revision and the hashes of the contract files the cases were loaded against, total supervised duration, timeout state and the preserved raw assertion report. To diagnose a failure, use its exact staged config and test name with Vitest `-t`; do not rerun the complete suite by default. Preparation/test failures return nonzero; missing cases or audits cannot produce a passing report. The packed artifact is explicitly selected: rebuild/repack only when library source changes.

Measured December 10, 2026 against `rtj-v1-2026-12-10` and `runetree-0.9.5-beta.2.tgz` on Linux: one invocation passed all **597 tests in 12.1 seconds including preparation**: 323 baseline, 102 example load/round-trip, 21 mutation selections, 64 field-boundary, four structural-boundary and 83 auxiliary audit tests (`evidence/qualification/beta2-bounded-2026-12-10-linux.json`). The four synthetic selection/deadline tests passed separately. That run predates consolidation Phase 4 and included the 12 sample-data audit tests; the same checks now total **585** (597 − 12). This is a measured run, not a promise that every machine completes in the same time; the deadline remains fixed.

`npm run qualify:matrix` (and `qualify:matrix:all`) remains the separate exhaustive mutation controller. Its 52,405 example targets are outside routine verification. Do not initialize or enumerate that matrix, execute or resume its sweep, or loop through batches unless the user explicitly requests an exhaustive mutation sweep. General fixture validation or qualification requests and old unfinished plans do not authorize it. An explicit sweep request requires stating scope and runtime estimate before execution. Earlier PLAN.md references describing `qualify:corpus` (now `qualify:bounded`) as an alias for that controller are superseded by this workflow. This bounded suite is regression evidence, not a proof of all contract combinations or independent cross-library certification.

When the maintainer runs the exhaustive matrix for a release, the driver needs only the archive. Run it from `runetree-ts`:

```powershell
npm run qualify:matrix:all -- --artifact ..\_release\runetree-0.9.6\package.tgz   # start
npm run qualify:matrix:all                                                          # continue after a stop
```

By default the workspace is `../_release/matrix-<version>`. The archive digest comes from the CI download's `identity.json`, the fixtures digest from `../public-schemas`, and the report is written into the workspace. `npm run qualify:matrix:all -- --help` lists every option.

`actions.mjs` in `test/qualification` is shared by the ordinary harness tests and both drivers. `selectAll(doc)` enumerates eligible targets in source order. `select(doc)` remains a first-target compatibility helper; new runners must use `planExample` and `registerExample` or explicitly enumerate `selectAll`. Target identity records path, field, and destination. Each action target gets a fresh document, and registration reselects by identity rather than retaining stale live objects.

Bounded field-value searches have a separate ledger entry for every unresolved field, even when other fields are editable. Such entries start as `unresolved` with `exclusionKind: search_exhausted` and fail execution. Proven `const` restrictions and structurally inapplicable actions use `excluded` with `exclusionKind: not_applicable`. Exclusions never count as passes. Reports should retain target and exclusion details; external aggregators must adopt this expanded ledger before their next authorized assessment.

The finite-maximum action retains its historical name, `single-instance entity rejects a second sibling`, for caller compatibility; it now selects collections at any positive maximum and attempts one additional, correctly named sibling. Count and move selectors cover numeric bounds. Live node depth is zero based; the effective processing limit counts the root as level one.

Checkpoint comparison permits only absent versus empty child arrays to normalize on reload. Modification timestamps are ignored only by edit expectation helpers; reload still compares all metadata. Ordinary helper tests deliberately inject corruption, false success, and identity replacement to exercise the oracles.

Full qualification runs, external-runner migration, and historical requalification remain separate work and require explicit authorization under AGENTS.md.
