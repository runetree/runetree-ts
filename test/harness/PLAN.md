# Core coverage and release readiness plan

> **Terminology (December 10, 2026):** "corpus" in this plan is the retired name for the RTJ conformance fixtures and the runs against them, now in `public-schemas/conformance/` (see `public-schemas/WHERE-THINGS-LIVE.md`). Sections below are dated history and keep their original wording, including the pre-consolidation script names: `qualify:corpus` and `corpus:contract` are now `qualify:bounded`, `corpus:batches` is `qualify:matrix`, `corpus:batches:all` is `qualify:matrix:all`, `corpus:inventory` is `fixtures:check`, and `test/corpus-harness` is `test/qualification`.

## Adopted qualification workflow — December 9, 2026

The standard for an explicitly requested validation against the fixtures is now the [bounded regression run](README.md#bounded-regression-run), invoked once with `npm run qualify:bounded` (then `qualify:corpus`), with a 90-second deadline covering preparation and testing. On December 9 it passed 575 tests in 15.075 seconds (the beta.2 result is in the harness README): the full baseline, all example load/round-trips, every mutation action family through fixed selections, field/structural boundaries and four audit files. That result is bounded regression evidence, not exhaustive qualification.

This adopted workflow supersedes earlier command aliases and recommendations below to continue matrix batch calibration or complete the exhaustive sweep. Those sections retain historical evidence only. Do not initialize or enumerate the exhaustive matrix, execute or resume its sweep, or loop through the matrix (`qualify:matrix`, then `corpus:batches`) without an explicit user request for an exhaustive mutation sweep. General fixture validation and qualification requests authorize the bounded run only. No automatic retries or continuation loops; preserve failures and diagnose the specific test. Ordinary development still requires separate authorization for any qualification run, as specified in [AGENTS.md](../../AGENTS.md).



Created December 8, 2026. Implement stronger core coverage before increasing example volume. Beta requires a substantially settled API and demonstrated coverage; 1.0.0 requires artifact qualification, representative integration evidence, and a public compatibility commitment. No finite suite proves every possible edge case.



This is the tracking plan for all six phases. Harness repair, source coverage mapping, corpus organization and both sequence profiles are implemented and verified locally. Exact-artifact qualification remains an unexecuted gate. Release policies below are proposed project policy pending maintainer adoption; they are not universal definitions or a declaration of current readiness.



## Progress



| Phase | Status | Deliverable |

| --- | --- | --- |

| 1 Establish trustworthy evidence | Partial | Initial requirement manifest and read-only inspection; unified run identity report remains open |

| 2 Repair and verify the harness | Implemented locally | Numeric bounds, effective depth, target enumeration, honest selection accounting, routine synthetic self-tests |

| 3 Map coverage obligations | Source mapping reviewed | 59 of 60 requirements and 176 scenarios mapped; two artifact/runtime mappings remain; extended execution passed |

| Corpus organization | Implemented locally | Public versioned fixtures, explicit runner selection and historical preservation verified; no corpus execution |

| 4 Exercise operation sequences | Complete | 20 × 100 routine and 200 × 500 extended profiles passed; retained identities, rollback, replay and bounded minimization verified |

| 5 Reproduce layered qualification | Partially implemented | Manifest-pinned corpus wiring and the exact-artifact command are in place; the user-controlled runner passed seven real game-scene batches (350 targets); complete corpus qualification, runtime evidence and unified reporting remain |

| 6 Adopt release gates | Proposed | Beta, RC and 1.0.0 criteria below |



## Existing evidence and boundaries



The retained December 7 assessment records 280 baseline cases passed, 1,064 assertions passed across 51 examples, and an action ledger with 980 passed and 193 justified exclusions. These are overlapping layers, not additive totals. The evidence belongs to the exact retained alpha.1 archive and its recorded environment, not every archive sharing that version or the local alpha.2 candidate. See `journal/rtj-authority-phase4/corpus-20261207-01/assessment.md` in local retained evidence; journal files are intentionally ignored by Git.



The default Vitest and manually dispatched/called CI workflows exclude corpus/conformance suites. The synthetic harness self-tests now live here so ordinary core runs include them. Historical assessment scripts retain their original dependencies and absolute paths as provenance. Active corpus discovery is being migrated to a pinned public manifest in the organization milestone. Existing reports and frozen RTJ contract bytes must remain unchanged.



AGENTS.md requires explicit authorization for corpus runs, including downstream suites and combined qualification commands. Implementing any phase does not authorize such execution. Corpus runs require separate explicit authorization; the fresh-archive run below was explicitly authorized. No commit, publication, or tag change is part of this work.



## Phase 1 Establish a trustworthy baseline



- [x] Add a versioned machine-readable coverage manifest with stable requirement IDs, risk, mandatory status, scenarios, oracle, case references, mapping status, and explicit gaps.

- [x] Add read-only inspection that validates references and rejects misleading statuses. Strict mode fails on mandatory gaps.

- [ ] Produce a unified qualification report with source commit, dirty-source inventory hash, package version, archive SHA-256, runtime/platform, runner and fixture hashes, and seeds.

- [ ] Preserve passed, failed, excluded, unresolved and unexecuted counts separately; connect outcomes to requirement IDs.

- [ ] Keep source-reference mapping distinct from passing execution and reviewed completeness.



The artifact command's report is the first identity-bound piece: it records source commit, dirty-source inventory hash, package version, archive SHA-256 and integrity, runtime/platform, runner and fixture hashes, and keeps passed, failed, unexecuted, excluded and unresolved scenario counts separate per requirement. Corpus and sequence layers are not yet joined into it.



Exit gate: one documented command produces an unambiguous identity-bound report, without additive totals across overlapping layers. Current `coverage:manifest` is an inventory inspection only; it does not satisfy the complete phase 1 exit gate.



## Phase 2 Repair and continuously verify the harness



- [x] Generalize removal eligibility to the actual positive minimum; test minima 0, 1, and 2, at and above the minimum.

- [x] Generalize clone/insertion/move capacity to unlimited and finite maxima; exercise maxima 1 and greater than 1, below and at capacity.

- [x] Attempt correctly indexed insertions when testing count refusal so invalid names cannot mask the count boundary.

- [x] Derive move depth eligibility from effective processing limits, including subtree height and zero-based live depth conversion.

- [x] Enumerate node/field and move destination targets deterministically; register each against a fresh document and stable target identity.

- [x] Distinguish bounded candidate search exhaustion from proven inapplicability, including per-field gaps when another field is editable.

- [x] Move synthetic harness self-tests into the ordinary test configuration while leaving corpus discovery excluded.

- [x] Retain false-success, corruption, source-loss, indexed-operation and identity-replacement oracle tests.

- [x] Handle permitted empty-child normalization precisely on reload without dropping values or metadata checks.



Exit gate: every action has an eligible synthetic input; every enumerated target in the shared synthetic fixture executes; faulty oracles are detected; cardinality and depth boundary regressions pass; unresolved selection cannot yield a passing qualification.



`select()` is retained for historical callers. External runners must use the new registration path or `selectAll()` to obtain expanded coverage; this milestone does not migrate or requalify external runners.



## Phase 3 Define and map coverage obligations



Reuse focused core tests wherever they satisfy an obligation. Do not duplicate tests merely to increase corpus counts. The [mapping review](MAPPING.md) records how all 56 initially open requirements were reviewed. Scenario evidence and parameter selectors are in [the manifest](../coverage-manifest.json); a test reference never substitutes for executing an archive qualification.



| Area | Required range |

| --- | --- |

| Field values | All 24 user types; valid/invalid representations; applicable empty, zero, signed, Unicode, numeric and collection boundaries |

| Constraints | Every keyword and compatible type; exact boundaries and outside values; incompatible and contradictory declarations |

| Structure | Named/indexed, root/nested, placement, inheritance, cycles, duplicates and general numeric counts |

| Portable input | Text/bytes, UTF-8/BOM policy, duplicate members, unsafe keys, malformed envelopes, schema-only documents |

| Processing | Below/at/above every configurable budget; default and configured limits; atomic refusal where applicable |

| Mutations | Add, update, delete, move, rename, reorder, transaction, no-op and rejection |

| Observables | Data, order, identity, paths, metadata, revisions/events, snapshot and caller-input isolation |

| Compatibility | Export/reload, expected schemas, public entry points and supported runtimes |



- [x] Add independently reviewable scenario mappings, parameter selectors and review notes; inspection rejects a mapped requirement hiding a scenario gap.

- [x] Review all 56 initially open requirements and map existing tests or record partial evidence and the precise unmet obligation.

- [x] Add 18 focused cases for actual field representation, safe-integer collection, vector shape, UTF-8 and resource-boundary gaps.

- [x] Review high-risk interactions: counts with moves, indexing with retained references, transactions with rollback, budgets with mutations.

- [x] Record applicability limits and exceptions in review notes; exclusions never count as passes.

- [x] Review identity field types used as application fields in addition to the 24 user-type inventory (existing system-field user-value test and 26-type constraint matrix).

- [x] Add executable source mappings for all four sequence scenarios, including the separately configured extended profile.

- [x] Execute the separately authorized extended sequence workload: 200 seeds × 500 operations passed.

- [ ] Close the two exact-artifact/runtime scenarios in phase 5. Source mappings do not satisfy execution gates.



Exit gate: zero uncovered mandatory scenarios; all applicable acceptance/rejection boundaries and high-risk interactions have reviewed executable cases. A mapped aggregate row alone does not meet this gate.



Milestone 2 completed the initial source inventory/review work. The sequence milestone now supplies the routine and extended source tests, but the overall gate stays open on the two artifact/runtime scenarios. Strict inspection reports these separately instead of equating source mappings with passing execution.



## Phase 4 Add sequences and independent checks



The corpus organization milestone below precedes this work and does not satisfy the sequence or exact-artifact qualification gates.



- [x] Generate valid starting documents and mixed accepted/rejected/no-op operations from recorded seeds, with immutable logical identifiers and pinned timestamps/metadata identities.

- [x] Include successful/failed transactions, thrown and Result-based rollback, caught nested rollback, retained references, closed draft handles and subscription/revision observations.

- [x] Check model/state/identity/metadata invariants after each top-level operation and inside transaction steps; reload through the public text loader every ten operations and at the end.

- [x] Compare plain-array/forest model expectations for values, ordering, placement, counts, paths and metadata against runtime behavior. Do not infer correctness from round-trip equality alone.

- [x] Save failure prefixes with source/environment fingerprints; minimize top-level operations, nested transaction steps and selected arguments against the same failure signature; verify replay and non-overwriting evidence.

- [x] Add a permanent authored indexed/rollback replay plus fault-injection controls proving the oracles and minimizer detect failures. No production defect was discovered or fixed by this milestone.

- [x] Verify the routine 20-seed × 100-operation workload, requiring accepted and rejected instances of every operation family in every seed.

- [x] Execute the separately configured 200-seed × 500-operation workload after explicit authorization. Passed all 200 seeds on December 8, 2026; see [sequence verification](../sequences/verification.json).



Initial routine workload: 20 fixed seeds times 100 operations. Initial extended qualification workload: 200 seeds times 500 operations. Require accepted and rejected cases for every operation family, zero unexplained divergences, and zero unexecuted mandatory scenarios. Adjust these starting budgets using measured runtime and defect discovery. Extended sequence qualification requires explicit authorization for that synthetic workload; it is separate from corpus authorization.



Implementation and commands are documented in [the sequence guide](../sequences/README.md); [sequence verification](../sequences/verification.json) records the actual checks. `npm run test:sequences` is a focused synthetic core command and is also included by the default Vitest suite. `npm run test:sequences:extended` is opt-in and passed all 200 seeds on December 8, 2026. The independent model distinguishes tracked record metadata-only commits from silent no-ops; it preserves the existing document timestamp and indexed-deletion metadata contracts.



The reducer is bounded to 200 probes and preserves invariant/operation signatures. Its top-level deletion minimality flag is conditional on completing that check; it does not claim a globally minimal failure. Generated logs use a fixed bounded schema/profile and are not a general RTJ scenario interpreter. The authored saved replay and injected faults are not misrepresented as discovered library defects.



## Phase 5 Make execution reproducible and layered



- [x] Core regression commands include focused boundary tests, synthetic harness checks and bounded routine sequences. Broad source and artifact qualification remain separate.

- [x] Explicit core corpus commands: `npm run corpus:batches` (also `qualify:corpus`) prepares an identity-bound plan, runs one named batch, resumes verified batches, reports status and aggregates evidence. The old whole-run entry is disabled. Current implementation is verified with synthetic fixtures only; real calibration and complete corpus qualification remain unrun. Extended sequences are separate.

- [x] Artifact command: `npm run qualify:artifact` (`scripts/qualify-artifact.mjs`) extracts one exact archive and reports the three `compatibility.artifact` scenarios. See the artifact command section below.

- [x] Replace active corpus discovery paths with explicit manifest/digest inputs; retain historical absolute-path scripts unchanged as provenance.

- [x] Adapt external reports to multiple targets per action and unresolved search outcomes; observed totals replace fixed historical expectations. Execution remains pending.

- [x] Add fail-closed accounting for missing baseline requirements/cases, example action families, registered targets, and mixed archive/version/corpus identities. The artifact command and CI runtime gate also enforce matrix/smoke identities. Synthetic controls passed; real corpus execution is still unverified.

- [x] Record CI triggers and routine versus explicit commands in this plan (see below); no workflow was dispatched or changed.



Exit gate: a clean checkout reproduces qualification with explicit dependencies and inputs. Frozen RTJ contract cases and implementation-specific cases remain distinguishable. Routine commands must not invoke corpus indirectly.



### Exact-artifact command



```sh

npm run test:package

npm run qualify:artifact -- --package-report tmp/package-qualification/run-ID/report.json --node PATH_TO_NODE_22_13

npm run qualify:artifact -- --ci-package DIR --evidence DOWNLOADED_RUNTIME_EVIDENCE_DIR

```



It verifies the archive digest and integrity, rejects unsafe members, extracts it into an isolated consumer, and checks three scenarios. Imports and declarations: every `exports` subpath resolves inside the archive, `import` and `require` agree, runtime value exports equal the declared value exports, and the four strict type fixtures compile with `skipLibCheck: false`, with and without `exactOptionalPropertyTypes`. Export/reload: the portable RTJ round trip passes on every smoked target. Runtime/platform matrix: the declared cells (`RUNTIME_MATRIX` in `scripts/ci-release.mjs`, shared with the CI gate) each need a passing four-target smoke for this archive. Local executables are smoked directly; other cells come from `smoke.json` reports with the same archive SHA-256, version and commit. Absent cells are `unexecuted`, never passed, and the command exits 1 unless every scenario passed. On Windows run it from PowerShell, because Git Bash's GNU tar misreads drive-letter archive paths in `test:package`.



December 8, 2026 local run against a fresh staged alpha.2 archive (`5828f723df089d4d40df4cb696da5e9fd3c7e779de8527e96b35ab2e0d5d4a3a`): imports and declarations passed, export/reload passed on 8 targets, win32-x64 Node 24.16.0 passed, and Node 22.13.0 also passed on win32-x64 (outside the declared cells). Both linux-x64 cells are unexecuted, so `compatibility.artifact` stays a gap. Closing it needs a hosted run of `.github/workflows/library.yml` (manual dispatch) and this command over its package and runtime artifacts; a local archive cannot borrow hosted evidence because its identity differs.



The same run showed that the earlier `a381...` alpha.2 archive recorded in `docs/successor-alpha-qualification.md` no longer matches the working source: `Result.unwrap` gained a fallback parameter afterwards, and the current type fixtures fail against that archive's declarations. That record remains valid only for its own bytes.



`scripts/qualify-successor.mjs` (with `scripts/finalize-successor.mjs`) is the broader successor-candidate runner behind that record: it adds the packed guide, downstream editor and utils probes, documentation checks and the Chromium integration. It is release evidence for a named candidate, not the phase 5 artifact command, and it requires the local downstream checkouts.



## Corpus organization milestone



Public-schemas owns `corpus/rtj/v1/index.json` and the independently versioned `2026-12-08.1` fixture release. Conformance-rtj owns executable runners, adapters and evidence; runetree-ts owns implementation tests and synthetic fault controls. Historical copies remain in their original locations.



- [x] Copy 51 public examples and the selected 280-case baseline byte-for-byte, retaining original IDs, expected verdicts, license/provenance and applicability mapping.

- [x] Add a release manifest with hashes and an index of active, candidate, portability/state and historical collections.

- [x] Add metadata-only inventory verification and synthetic verifier regressions; leave corpus files outside the hosting assembly allowlist.

- [x] Stage runner changes for explicit manifest/digest selection, artifact-only API imports, profile-aware enumeration, honest ledger counts and new output identities.

- [x] Apply and verify changes to the external conformance checkout within filesystem permissions.

- [x] Verify all 3,559 protected historical files and 10 frozen public contract files remain unchanged; preserve 12 replaced active files in a new source snapshot.

- [x] Finish metadata/tooling and focused synthetic core checks; record organization evidence in `public-schemas/corpus/rtj/v1/organization.json`.



The release is organized, not corpus-qualified or published. Original runner/helper bytes replaced during the organization change are preserved in a new external provenance snapshot. The preserved `catalog.json` is not repointed; active runners use the public selection explicitly. `npm run corpus:inventory` is read-only and never invokes corpus cases. The next authorized corpus run must use new artifact/corpus/output identities and cannot inherit old totals.



Recorded local locations on December 8, 2026: the public collection is under `C:/_work/code/_github_runetree/public-schemas/corpus/rtj/v1/`; the runners and retained historical collections are under `C:/_work/code/runetree/conformance-rtj/`. These are observations for finding the current checkouts, not hard-coded runner defaults. Portable consumers pass their own manifest path and digest.



## Phase 6 Adopt measurable release gates



| Transition | Required evidence |

| --- | --- |

| Alpha to beta | Intended 1.0 scope documented; known API redesigns resolved; public API snapshot reviewed; phases 1 through 5 complete; zero mandatory coverage gaps and release blockers; exact beta archive passes core, corpus, package and declared runtime gates |

| Beta to RC | Two distinct representative integrations pass recorded acceptance scenarios; at least 30 days of beta availability with feedback reviewed; no unresolved breaking API proposal; final documentation, migration guidance and compatibility policy reviewed; exact candidate passes all gates |

| RC to 1.0.0 | At least 14 days of candidate availability with integration verification; zero release blockers; final archive passes all gates; maintenance/support and security-reporting policies published; registry version, tags and integrity verified after separately authorized publication |



Observation periods are proposed minimums. Elapsed time without integration evidence does not qualify. A material API change returns affected work to beta; a material RC fix restarts the relevant verification window. An archive change invalidates evidence tied to earlier bytes and requires affected checks on the replacement.



Release blockers include silent data loss, accepting prohibited data, rejecting supported valid data, broken rollback, corrupted identity/indexing, security-boundary failure, broken supported installation/runtime, and undocumented compatibility breaks. Track each blocker with reproducer, affected scope, owner, and resolution evidence. Lower-severity known issues require explicit release-note disposition.



Customer commitments:



- Alpha: evaluation and API feedback; migration work is expected.

- Beta: representative integrations against a substantially settled API; breaking changes are exceptional and explained.

- RC: this exact candidate is intended for release; only release-blocking fixes remain.

- 1.0.0: supported production functionality with a documented compatibility and maintenance policy. Stable does not mean bug-free or imply an SLA.



Track RTJ format stability, TypeScript API stability, and runtime support separately. A future RTJ v1 freeze does not automatically establish API or runtime readiness; the active alpha contract remains pending freeze. SemVer 1.0.0 is the clearest public API commitment; prerelease labels alone do not establish quality gates.



## Milestone verification



Milestone 1 local validation on December 8, 2026 (historical counts for that change):



- `npx vitest run test/harness/actions.test.mjs test/harness/coverage-manifest.test.mjs`: 2 files, 86 tests passed. All inputs are synthetic; no external or retained corpus fixtures were executed.

- `npm run coverage:manifest`: valid inventory, 60 requirements, 4 mapped and 56 mandatory mapping/review gaps. These gaps do not assert that existing core tests are absent.

- `npm run coverage:manifest -- --strict`: exited 1 as expected because mandatory gaps remain; this is not a release-readiness pass.

- Node syntax checks for the inspector and both harness modules passed. Tracked diff whitespace checks passed.

- Repository ESLint intentionally ignores these scripts and test files; its invocation reported ignored-file warnings and provides no lint evidence for them.

- Corpus and downstream assessments were not run. No release artifact was built or qualified, and no commit or publication was made.



### Milestone 2 core mapping



Local validation on December 8, 2026: 28 selected ordinary core test files passed, with 1,094 tests passed, zero failed and zero pending. This includes all mapped core/harness files except the two source-emission/declaration files retained as partial artifact-phase references. The 18 new boundary cases are included in that total. See [mapping evidence](mapping-evidence.json) for the exact selection and fingerprints.



Manifest inspection reports 60 requirements, 58 mapped requirements, 172 mapped scenarios, and six open scenarios across two mandatory requirements. Strict mode is expected to fail until phases 4 and 5 meet those obligations. Corpus, downstream assessment, build/package qualification and publication were not run.



### Corpus organization verification



- Public inventory inspection and the installed conformance metadata inspector agree on 51 examples, 280 described cases and the pinned public manifest digest. These are inventory counts, not passing case counts.

- Twelve public-schema verifier/assembly and synthetic catalog tests passed. Assembly tests exercise the unchanged 12-file hosting allowlist locally; nothing was deployed.

- Six conformance synthetic metadata/ledger tests passed without importing an implementation or interpreting fixture bytes.

- Eighty-three focused core synthetic harness tests passed, including five new cases preserving arbitrary thrown selector failures while porting registration to the external runner.

- Active runner/helper JavaScript syntax checks and the core/adapted source fingerprint check passed. Helper fingerprints normalize UTF-8 line endings for portable source comparison; fixture and historical evidence hashes retain exact raw-byte semantics.

- Git attributes prevent line-ending normalization in the public release and retained conformance fixture/snapshot paths. All 3,559 protected historical and 10 frozen contract files matched their original hashes after application.

- The public release remains outside the hosting allowlist. No corpus, artifact assessment, package build, commit, push or publication was performed.



### Mixed operation sequence verification



- The routine profile passed 20 fixed seeds × 100 top-level operations. Each seed requires accepted/rejected cases for all nine operation families, at least four rollback scopes, metadata-only commits and silent no-ops. Nested transaction steps are additional checks, not added to that top-level workload count.

- All 32 focused sequence/replay/minimizer tests passed. The controls test signature-preserving reduction, nested setup dependencies, budget exhaustion, failure evidence preservation, identity replacement, rollback corruption, trace validation and clock restoration.

- Thirteen manifest-inspector tests passed. Current source inventory: 60 requirements, 59 mapped requirements, 176 mapped scenarios, two artifact/runtime mapping gaps and one mandatory extended execution explicitly marked not run. Strict mode remains expected to exit 1.

- CLI generation and replay of a saved 30-operation JSON log passed. Static default-file collection selects only the three routine sequence test files and excludes the extended profile.

- The 200 × 500 implementation workload was not executed in this milestone (it passed later the same day; see the extended sequence section below). No public corpus, package build, artifact qualification or publication was run. No production source files were changed.



## Extended sequence qualification, December 8, 2026



- Passed all 200 fixed seeds × 500 top-level operations: 100,000 operations, zero failed or pending tests, approximately 356 seconds of test workload. Each seed asserts accepted and rejected cases for all nine operation families.

- The independent oracle checked per-step values, metadata, events, retained identities, transaction rollback and periodic public reloads. No divergence or production fix was needed.

- Updated the manifest execution annotation and [verification evidence](../sequences/verification.json), including every seed, report hash, runtime identity and source fingerprints. Earlier routine verification remains preserved.

- Extended sequences remain excluded from default Vitest collection and separate from corpus authorization. Strict inventory still blocks on the two artifact/runtime mapping gaps.

- No corpus, package build, artifact qualification, commit or publication was run. No production source was changed by this milestone.



## Opt-in core corpus command milestone — December 8, 2026



Implemented `scripts/qualify-corpus.mjs`, exposed as `npm run qualify:corpus`. This implementation does not authorize or imply executing the corpus.



```sh

npm run qualify:corpus -- --conformance-root PATH_TO_CONFORMANCE_RTJ --artifact PATH_TO_ARCHIVE.tgz --sha256 ARCHIVE_SHA256 --corpus-manifest PATH_TO_PUBLIC_RELEASE_MANIFEST.json --corpus-sha256 MANIFEST_SHA256 --out NEW_OUTPUT_DIRECTORY

```



All six inputs are explicit. The command never builds, installs dependencies, publishes, or discovers a historical fixture directory by default. Install the external conformance checkout's locked dependencies separately before an authorized run. Each invocation requires a new output directory. The default test command and CI workflows do not invoke this corpus command.



The command stages `runners/`, `adapters/typescript/` and `suites/examples/` beneath the new output directory, linking the external checkout's existing `node_modules`. The original external source and fixture directories are preserved; shared `node_modules` may receive ordinary Vitest/Vite cache files. The source action helper has changed since corpus organization: current paths are absolute and root insertion is `addBranch`. Exact, drift-checked adaptation recipes bind the current core action helper to public artifact imports and map frozen baseline `addData` fixture vocabulary to `addBranch`. The fixture bytes and expected verdicts stay unchanged. Both original and staged runner hashes are retained; this is a new runner identity, not a revision of historical evidence.



It invokes the existing baseline assessment and example-action runners against the same archive digest and public manifest digest. The resulting report checks every pinned baseline case and requirement, every example load and action family, and exact agreement between registered Vitest action targets and the action ledger. Passed, failed, excluded, unresolved and unexecuted outcomes remain separate. Exclusions require applicability evidence and never count as passes. Unknown/duplicate cases or targets, missing outcomes, pending tests, changed inputs and mixed identities prevent qualification. Child failure logs are preserved, and failures after output reservation still produce an unqualified report.



The baseline and example layers overlap and have no additive total. Baseline requirement IDs are retained per case; example actions are a separate profile and do not claim to satisfy every core manifest requirement. Registered-target reconciliation cannot prove selector completeness independently; existing synthetic selector/oracle controls and external eligibility-audit tests remain necessary. This command does not join historical source-sequence evidence to an archive qualification or close the full phase 1 unified-report gate.



Validation: 26 synthetic command/accounting/adapter tests passed with zero failures or pending tests. Current core and external baseline adapter source recipes and a private staged helper fingerprint check passed without loading an implementation or executing fixtures. See [milestone evidence](../../evidence/qualification/corpus-command-2026-12-08.json). The full command, archive extraction, both corpus runners and hosted CI were not run. No production source, `docs/`, or `README.md` files were changed by this milestone.



### CI triggers and execution boundaries



- `.github/workflows/library.yml` runs only through manual dispatch or workflow call, not push or pull request. Its quality jobs run error-rule checks, typechecking, ordinary tests (corpus and extended sequences excluded), staged package checks and lifecycle packing. Runtime jobs consume the same uploaded archive on Linux Node 22.13/24 and Windows Node 24; the runtime-support job rejects missing or mixed evidence.

- `.github/workflows/release.yml` is manually dispatched and calls the library workflow. Its release job verifies the archive/evidence and previews publication; actual publication additionally requires its explicit `publish` input. No release workflow is dispatched as part of this plan step.

- Routine local `npm test` includes focused core and synthetic harness checks plus bounded routine sequences. `npm run test:sequences:extended` is separately opt-in. `npm run qualify:artifact` is archive qualification without corpus execution. `npm run qualify:corpus` requires explicit corpus authorization and is not included in either workflow.



Remaining gates: authorize and execute the new corpus command against a newly identified archive and pinned fixture release; investigate resulting failures without borrowing historical totals; obtain the missing Linux runtime cells for that exact archive; complete unified layer reporting and remaining artifact/runtime scenario mappings. No passing release or beta-readiness claim follows from this tooling milestone.



## Fresh archive corpus qualification — December 8, 2026



Explicitly authorized corpus execution against a fresh staged `0.9.4-alpha.2` archive. `npm run test:package` passed; archive SHA-256 is `9169669d4a7f7a122359e85ba6cd98ffc86e9c9b2ae0dfe19fe139cf079d072b`. The pinned public fixture release is `rtj-public-corpus-2026-12-08.1`, manifest SHA-256 `cc205cbc78a579f4a6969eadef1c8492f1805c3e53e0915981ab8b92a8e0b2e5`. The staged archive source matches all 84 current source files.



Attempt 1 passed all 280 baseline cases, then hit the external example runner's historical 240-second timeout before an action verdict. Its output remains preserved under `tmp/corpus-live-qualification/attempt-1/`. The private runner adaptation now permits a bounded 1,800-second action workload; the wrapper permits 1,860 seconds for its child runner. Assertions, target enumeration, fixture bytes and expected verdicts are unchanged. Failed child logs now appear directly in the wrapper report, and partial baseline counts survive incomplete example execution. All 27 focused synthetic controls passed.



Attempt 2 uses the same archive and manifest, with a new output directory. Final outcome and evidence are recorded below after completion. No documentation or README changes, external checkout changes, commit or publication are part of this work.



Attempt 2 also reached the 1,800-second bound in the original monolithic example test file. Attempt 3 partitioned that file into 51 example groups with two workers: 50 ledgers completed (43,078 passed actions, 13 failed actions and 201 exclusions), then the final large game-scene group hit the same overall bound. These are incomplete attempts, not passing qualifications, and their counts are never added to later runs.



The 13 observed failures were oracle errors when a cross-parent move removed a source container's final child: the runtime correctly omits the now-empty `branches` property, while the expected document retained `branches: []`. The core action helper now removes that empty source property from its expected result. Other fields, metadata, order, identities and target enumeration remain checked. Added named/indexed sole-child regressions and false-success/value-corruption controls. All 118 focused action-oracle and command-ledger tests passed. No production implementation change or fixture expectation change was needed.



The runner now partitions by example, retains a separately named ledger for each group, refuses missing or mixed groups, and matches target names with an index rather than a quadratic scan. Optional `--workers 1` through `--workers 4` is bounded and recorded in the adapter identity; the default remains two. Attempt 4 uses `--workers 4` and the corrected helper with the same fresh archive and pinned release. A preparation diagnostic enumerated 52,149 eligible action targets and found no unresolved field-edit searches; its 12 const exclusions are not passes and the diagnostic is not qualification evidence. Final qualification outcome follows after completion.



## Stopped corpus checkpoint — December 8, 2026



Stopped the active corpus worker tree at the user’s request. No further test execution is part of this checkpoint. Fresh package qualification and all 280 baseline cases passed; all 123 focused harness/partition controls passed. The latest attempt retained 254 of 408 completed chunk ledgers, with 29610 passed actions and 118 exclusions. This is incomplete evidence, not corpus qualification.



See [checkpoint evidence](../../evidence/qualification/corpus-checkpoint-2026-12-08.json). All earlier timeout attempts, partial ledgers and diagnostic traces remain preserved locally. No production implementation, documentation or README changes were made by this work; concurrent documentation edits are left in place. Nothing was published or committed.



The current chunks are internal scheduling units: the command still runs every chunk and does not provide safe user-controlled resume. Before another corpus run, implement explicit example/action or batch selection; a hard per-batch time limit; an independent raw test report and identity-bound result for every batch; read-only completed/missing batch status; and aggregation that rejects mixed archives, fixture releases, runner profiles, duplicate targets or absent required batches. Start with one explicitly authorized calibration batch, then let the user choose subsequent batches. Do not restart the full corpus automatically.


## User-controlled batch runner implementation - December 8, 2026

Implemented `scripts/corpus-batches.mjs` with supporting plan/accounting, worker, configuration and independent watchdog modules. `npm run corpus:batches` and `npm run qualify:corpus` both select this controller. The former all-at-once script now refuses execution immediately; it retains adapter and accounting helpers for regression tests. No command automatically runs the next batch or retries a failed batch.

Execution contracts:

- Plans bind the exact archive, fixture release, extracted files, staged runner/helper files, dependency manifests/lock, controller sources and Node runtime/platform. Target IDs and disjoint batches are deterministic within the sealed plan. Baseline cases, example actions, applicability exclusions and required auxiliary audit files are represented explicitly.
- Example and baseline batches contain at most 50 planned targets (configurable from 1 to 50 when preparing a new plan). Auxiliary audits are individually selected whole test files, with their actual framework test counts recorded separately. Layers have no additive pass total.
- Each `run`/`resume` accepts one exact batch ID. Wildcards, lists, `--all`, timeout increases and implicit retries are rejected. Processing, test startup and collection share a 60-second deadline; process termination and saving the receipt may finish briefly afterwards. An independent supervisor enforces the same absolute deadline and stops descendants if its controller disappears. Ctrl+C cancels the owned process tree.
- Every attempt has a new directory with its selected job, raw Vitest report when completed, ledger, current-target progress, process/supervisor results and hashed receipt. Interrupted/timed-out/incomplete attempts never become passing cache entries.
- Resume skips only a verified passing receipt with matching plan/target identities, raw verdicts and hashes. Changed inputs mark the workspace stale and block execution/reuse. Failed or interrupted batches need explicit `--retry`; corrupt evidence is refused. Existing attempts are preserved.
- One workspace lock prevents overlapping execution. Abandoned locks require `recover` with the exact token shown by `status`, and both controller and supervisor must have stopped. Recovery runs no tests and does not claim an interrupted attempt passed.
- `status` is read-only and shows global counts, identities, batch size/deadline, pending choices and attempt progress. Layer/file/action filters only narrow the display. `status --batch` shows exact target details. `aggregate` is read-only unless a new `--out` file is explicitly requested; qualification requires every required batch and requirement to be complete with consistent identities and zero failed/unresolved/unexecuted outcomes. Exclusions remain separate from passes.

Commands below are instructions for a future authorized preparation/calibration step; they were not executed against real inputs in this milestone:

```sh
npm run corpus:batches -- --help
npm run corpus:batches -- init --workspace tmp/corpus-batches/run-01 --conformance-root PATH_TO_CONFORMANCE_RTJ --artifact EXACT_ARCHIVE.tgz --sha256 ARCHIVE_SHA256 --corpus-manifest PINNED_MANIFEST.json --corpus-sha256 MANIFEST_SHA256 --batch-size 50
npm run corpus:batches -- status --workspace tmp/corpus-batches/run-01 --layer example --file gameSceneGraph.rtj
npm run corpus:batches -- status --workspace tmp/corpus-batches/run-01 --batch EXACT_BATCH_ID
npm run corpus:batches -- run --workspace tmp/corpus-batches/run-01 --batch EXACT_BATCH_ID
npm run corpus:batches -- resume --workspace tmp/corpus-batches/run-01 --batch EXACT_BATCH_ID
npm run corpus:batches -- run --workspace tmp/corpus-batches/run-01 --batch EXACT_BATCH_ID --retry
npm run corpus:batches -- aggregate --workspace tmp/corpus-batches/run-01 --out NEW_AGGREGATE.json
npm run corpus:batches -- recover --workspace tmp/corpus-batches/run-01 --token EXACT_LOCK_TOKEN
```

`init` checks archive paths/types, copies/extracts inputs and performs watched load-only target enumeration within a shared 60-second processing budget. Archive module initialization happens in the supervised child, never in the controller. It executes no mutation, baseline-verdict or auxiliary-audit qualification batches, but it does load fixtures and therefore remains deferred until the user authorizes preparation. At implementation verification there was no real batch workspace; the separately authorized calibration below now creates one. Old partial 254/408 chunk ledgers remain diagnostic history, not passing batch receipts; they lack the new per-batch raw report and supervisor identity. Nothing imports them automatically.

Verification: 71 focused tests passed with zero failures or pending tests. Tests use synthetic plans, temporary toy fixtures/fake runtime modules and bounded synthetic child processes. They exercise actual worker/report plumbing, selection isolation, proof-bearing exclusions, baseline/audit routing, cache-hit resume without rerunning, changed inputs/reports, interrupted-attempt retry, locks, process-tree deadlines and controller disappearance. No real archive was prepared or loaded, no public corpus targets were enumerated or executed, and no corpus batches were run. See [implementation evidence](../../evidence/qualification/batch-runner-2026-12-08.json). Documentation and README files were not written; nothing was committed or published.

Next step requires separate user authorization: prepare one real workspace, inspect its planned target details, then execute only one chosen calibration batch. Review its duration and result before selecting further batches. Complete corpus qualification and archive/runtime release gates remain open.

## One authorized gameSceneGraph calibration - December 8, 2026

Initialized `tmp/corpus-batches/calibration-2026-12-08-01` with retained fresh archive `9169669d4a7f7a122359e85ba6cd98ffc86e9c9b2ae0dfe19fe139cf079d072b` (`0.9.4-alpha.2`) and pinned public release manifest `cc205cbc78a579f4a6969eadef1c8492f1805c3e53e0915981ab8b92a8e0b2e5`. Preparation succeeded under the shared limit; it enumerated 52,689 planned items into 1,083 batches and executed no qualification batches.

Selected exactly one batch, `b-00453-7c535b13f7`: 50 planned `field edit: set` targets in `gameSceneGraph.rtj`, with no applicability-only entries. It passed all 50 targets in 23,330 ms including startup and controller verification. Raw tests: 50 passed, zero failed or pending. Ledger: 50 passed, zero failed/excluded/unresolved/unexecuted. The independent supervisor finished normally without timeout or cancellation.

Read-only status revalidated the receipt, raw reports and input bindings. It reports one passed batch and 1,082 pending batches, no binding errors, and no remaining workspace lock. The workspace contains exactly one batch attempt: no retries, other example batches, baseline batches or audit batches ran. Overall corpus qualification remains false. See [calibration evidence](../../evidence/qualification/game-scene-calibration-2026-12-08.json) for identities, selected target IDs and raw report hashes.

No source code, documentation or README files were changed by this calibration. No commit or publication was made. Stop after this result; further batches need explicit user authorization. The existing workspace can be inspected or resumed batch-by-batch with the commands above.

## Three authorized follow-up gameSceneGraph batches - December 8, 2026

Continued in the same sealed workspace after calibration batch `b-00453-7c535b13f7`. Selected the next three pending, exact 50-target `gameSceneGraph.rtj` batches after it in plan order; all three cover `field edit: set`. Each ran sequentially with the 60-second limit and a stop-on-any-failure-or-timeout condition.

| Batch | Outcome | Passed targets | Duration |
| --- | --- | --- | --- |
| `b-00454-80987b5787` | Passed | 50 | 20,946 ms |
| `b-00455-c651251122` | Passed | 50 | 19,859 ms |
| `b-00456-77e465de27` | Passed | 50 | 22,418 ms |

This request executed exactly three batches and 150 targets, with zero failures, exclusions, unresolved targets, timeouts or retries. The stop condition was not triggered. Read-only status reverified all receipts and input bindings: four batches now passed (200 targets including the earlier calibration), 1,079 remain pending, no binding errors and no remaining lock. There are exactly four attempts in the workspace, including the prior calibration; no other batches ran. Overall corpus qualification remains incomplete.

See [follow-up evidence](../../evidence/qualification/game-scene-next-three-2026-12-08.json) for selected target IDs, exact identities and raw report hashes. No source code, documentation or README files were written by this follow-up; nothing was committed or published. Stop here. Further execution requires explicit user authorization.

## Three further authorized gameSceneGraph batches (follow-up 2) - December 8, 2026

Continued after `b-00456-77e465de27` in the same sealed workspace. Selected the next three pending 50-target `gameSceneGraph.rtj` batches in plan order; each covers `field edit: set`. Ran sequentially with the 60-second cap and stop-on-any-failure-or-timeout rule.

| Batch | Outcome | Passed targets | Duration |
| --- | --- | --- | --- |
| `b-00457-cc9253502f` | Passed | 50 | 22,631 ms |
| `b-00458-4fb33cc9c4` | Passed | 50 | 23,732 ms |
| `b-00459-31928c2a20` | Passed | 50 | 25,490 ms |

This request executed exactly three batches (150 targets), with no failures, exclusions, unresolved or unexecuted targets, timeouts or retries. No stop condition was triggered. Read-only status reverified all receipts and input bindings: seven batches passed cumulatively (350 targets), 1,076 remain pending, no binding errors and no workspace lock. Exactly seven attempts exist, including the four prior batches. Full corpus qualification remains incomplete.

See [follow-up 2 evidence](../../evidence/qualification/game-scene-followup-02-2026-12-08.json) for target IDs, identities and raw report hashes. No other batches or checks were executed. No source code, documentation or README files were written by this follow-up; no commit or publication was made. Stopped after the requested three batches. Further execution requires explicit user authorization.
