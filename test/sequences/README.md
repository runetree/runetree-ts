# Deterministic mixed operation sequences

These are synthetic core tests, independent of the public example/conformance corpus. They import source directly, never build or load a release artifact, and never fetch fixtures or start an external runner.

## Profiles

| Profile | Workload | Invocation | Status for this milestone |
| --- | --- | --- | --- |
| Routine | 20 fixed seeds x 100 top-level operations | `npm run test:sequences` | Executed and verified |
| Extended | 200 fixed seeds x 500 top-level operations | `npm run test:sequences:extended` | Passed 200/200 on 2026-12-08 |

The default Vitest configuration includes routine, reducer-control and saved-replay tests. It explicitly excludes `extended.test.mjs`. The extended configuration selects only that file and preserves all corpus/conformance exclusions. Generating and validating the shape of one extended log does not execute its implementation workload. Extended qualification requires separate authorization; do not invoke it as part of normal development. It is independent of corpus execution.

Every routine seed contains a coverage prelude followed by a seeded mixed suffix. Tests require accepted and rejected cases for all nine families: add, set, merge/overwrite update, optional/required field deletion, remove, move, rename, reorder and transaction. Named/indexed parents, subtree edits, root edits, finite counts, depth/record budgets, silent no-ops and metadata-only writes interact in the same histories.

The profile uses a fixed three-rune schema with string/int32 fields and a bounded forest (depth 6, records 40). Harness-owned `uid` values are globally unique across attempted creations and immutable; this is a replay addressing convention, not an assertion that RuneTree enforces application-field uniqueness. Other field types and constraint combinations remain covered by their focused core matrices. The sequence format is not a general interpreter for arbitrary RTJ schemas.

## Independent expectations

`model.mjs` uses plain forests and arrays with no RuneTree imports or validators. It determines whether an operation should succeed and models values, sibling order, placement, counts, paths and tracked metadata. The generator consults this model, never live runtime state. Replay consumes the saved concrete command log without regenerating choices or rebinding logical IDs to different records.

`run.mjs` compares model expectations after every top-level operation and within transaction callbacks. It retains live objects by logical ID and verifies identity, parent, index, depth, paths, lookup, field presence/values, metadata and exported data. Removed or aborted newly created records cannot leak back into the live tree or keep live ancestors. Transactions exercise schema refusal, thrown errors, failed callback Results and caught nested rollback; drafts must be closed after every scope. Partial event delivery inside a transaction fails the oracle.

Each effective observable commit must produce exactly one ordered revision. Rejections and silent no-ops preserve complete snapshots and emit nothing. Equal-value writes on tracked records are different: they can advance record/ancestor metadata and emit an event while preserving the document modification timestamp. The model checks that existing contract explicitly. Indexed deletion updates survivor metadata names while preserving their modification timestamps; moves/reorders have their own touch behavior.

Clock values and non-nil document/record identities are pinned in the trace. `Date.now` is restored even after failure. Public text reload is checked every ten top-level operations and at the end. Reload allows only absent-versus-empty child-array normalization; every other value and metadata field must match. Event `nodes` remain live references, while captured value payloads must remain stable through later edits.

## Generate and replay

```sh
node scripts/generate-sequence.mjs --seed 42 --steps 100 --out tmp/seed-42.json
node scripts/replay-sequence.mjs --file tmp/seed-42.json
node scripts/replay-sequence.mjs --file tmp/sequence-failures/<saved-log>.json --minimize
```

Generation writes a new JSON log and executes no implementation code. Replay uses the existing Vitest TypeScript loader and selects only the requested replay test. The saved `[initial, operations]` data is used directly. JSON never selects executable modules or fault-injection code. Existing output files are never overwritten.

The checked-in [indexed rollback scenario](replays/retained-indexed-rollback.json) replays named/indexed movement, failed transactions and caught nested rollback. It is an authored regression scenario, not a claim of a discovered production bug.

## Failure evidence and minimization

Routine failures automatically save the failing prefix under `tmp/sequence-failures/` before attempting reduction. Evidence includes seed, initial document, exact operations and timestamps, generator version, invariant signature, package/runtime identity and source-file hashes. Unique filenames preserve earlier records. Recording or reduction errors are attached to the original failure rather than replacing it.

The reducer removes chunks of operations, recursively removes transaction steps, and attempts small argument simplifications. A candidate is accepted only when a fresh replay produces the same invariant/operation signature. Unrelated exceptions and different failed checks cannot substitute for the original defect. The initial signature and final minimized reproduction are verified.

Reduction is bounded to 200 replay probes by default. Results report attempts, budget exhaustion and whether top-level single-operation deletion minimality was checked. This is not a guarantee of the globally smallest trace or of minimal arguments/nested steps. Fixed initial documents, logical identifiers, timestamps and generator semantics are preserved; no random choices are rerun during minimization.

Oracle controls inject false-success writes, identity replacement and post-rollback corruption. They prove that the checks and reducer detect faults, but are never enabled by JSON replay or routine generation. Their temporary failure files are removed after verification. For a genuine production defect, retain the original evidence, copy the confirmed minimal log into `replays/`, add a regression assertion, and fix the defect through the ordinary review workflow.

## Evidence and remaining gates

See [verification.json](verification.json) for the identified routine and extended runs and [the coverage plan](../harness/PLAN.md) for progress. Source mappings now include both profile implementations. The extended profile passed 200 seeds x 500 operations, with zero failed or pending tests. Strict inventory inspection continues to reject the two exact-artifact/runtime mapping gaps. No corpus, package build, artifact qualification or publication is implied by these source tests.
