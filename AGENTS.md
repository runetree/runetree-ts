# RuneTree for AI agents

Condensed orientation for the first supported beta: TypeScript core `0.9.6` and matching `runetree-utils@0.9.6`. Earlier versions are unsupported. No core API or contract changes are planned until further notice. For detail, follow `README.md` and `docs/`.

The RTJ v1 file contract is frozen as `rtj-v1-2026-12-12` in `public-schemas`, independently of the API. Its freeze record pins the qualification evidence. Frozen bytes are never rewritten in place: a contract issue becomes an erratum or a new format version under the public-schemas maintenance policy, never a quiet library change. Preserve historical artifact and qualification evidence. None of this authorizes commits, tags, pushes or publication.

RuneTree is a zero-dependency library for **self-describing, schema-enforced JSON documents** (`.rtj`). A document carries its schema (the RuneSet) alongside its nodes. The live tree validates every edit, and portable loaders check untrusted files before and after parsing. ESM, Node `>= 22.13`.

## Vocabulary

| Term | Means | Notes |
| --- | --- | --- |
| RuneSet | Schema | Rune and field definitions, placement and count rules. Fixed for a tree's lifetime. |
| Rune | Structural definition | Governs node shape, values, relationships, and occurrence rules. |
| Field | Named value definition | Type, presence, and validation rules; shared by key across Runes. |
| Field value | Value held by a node | Must satisfy its field definition. |
| Node | Tree element | Governed by a Rune; represented live by `RuneData`. |
| Stave | Node key | Unique among siblings. Paths are staves joined by `/`. |
| Branch | Node and descendants | Branch APIs address its head node, including roots. |
| Dictionary | String-keyed field value | The `obj-*` types; separate from tree nodes. |
| RTJ | File format | One JSON envelope: `$id`, `rtInfo`, `runeSet`, `data`, optional `lang`. |

Use the [vocabulary reference](docs/reference/vocabulary.md) for prose. Say Rune for the structural definition, node for actual data, and dictionary for `obj-*` field values. Preserve exact API/type/error names; do not reintroduce “Rune = record type” in new documentation.

## Writing conventions

Introduce Rune with its full definition once in introductory material, then use **Rune** directly. Use **task node**, **list node**, or another domain-specific name when discussing actual data. Capitalize Rune and RuneSet; use lowercase node, field, field value, branch, and dictionary in ordinary prose.

Describe schema work as declaring Runes and fields. Describe data work as adding or editing nodes and their field values. Use branch for subtree operations, and dictionary for `obj-*` field values. Keep exact identifiers and literal output unchanged, including parameter names that contain `record`.

## Branch APIs and stored nodes

`getBranch` returns the node at a branch's head (or roots for a root-array path). `addBranch` can supply a node with a complete subtree. Moving or deleting a branch acts on that node and its descendants. In prose about an individual field write, identity, or position, use **node**.

## Entry points

- `runetree`: applications. `RuneTree`, `RuneSet`, `RuneData`, `tryCreateRuneSet`, `typedRuneSet`, the loaders, `RuneTreeError`/`RuneTreeErrorCode`, limits and schema constants.
- `runetree/extend`: extensions. Definition classes, mutation/restoration types, `resolveRuneSetRules`, `assertRuneSetJD`, `compareRuneSets`, `isNativeDefinition`, `isNativeData`.
- `runetree/schema/runetree-schema.json` and `runetree/schema/rune-set-schema.json`: JSON Schemas for the envelope shape only. They do not check graph, count or field rules.

Anything else (`src/`, unexported `dist/` paths, storage symbols) is internal.

## Typical flow

```js
import {createInfoJD, RUNE_SET_SCHEMA, RuneTree, tryCreateRuneSet, tryParsePortableRuneTree} from "runetree";

const runes = tryCreateRuneSet({
  $id: RUNE_SET_SCHEMA, rtInfo: createInfoJD("taskRunes"),
  fields: [
    {id: 2, key: "done", type: "bool", required: true},
    {id: 3, key: "name", type: "str", required: true},
    {id: 4, key: "note", type: "str"},                // optional: `required` defaults to false
    {id: 5, key: "title", type: "str", required: true},
  ],
  runes: [
    {id: 1, name: "task", parentIds: [2], fields: [2, 4, 5]},
    {id: 2, name: "taskList", fields: [3], childIds: [1], childKeys: "indexed"},
  ],
}).unwrap();
const tree = new RuneTree(runes);
tree.addBranch("/", {rune: "taskList", stave: "weekend", name: "Weekend"}).unwrap();
tree.addBranch("/weekend", {rune: "task", stave: "rtIdxN", title: "Buy milk", done: false}).unwrap(); // appends as rtIdx0

const task = tree.getBranch("/weekend/0").unwrap();   // same node as "/weekend/rtIdx0"
task.setKey("done", "yes").ok;                         // false: wrong type, tree unchanged

const result = tree.manage((draft) => {               // all-or-nothing transaction
  draft.addBranch("/weekend", {rune: "task", stave: "rtIdxN", title: "Wash car", done: false});
  draft.set("/weekend/rtIdx0", "done", true);
});

const text = JSON.stringify(tree.toRTJ());
const reopened = tryParsePortableRuneTree(text, {expect: runes.toRTJ()}).unwrap();
```

## API cheat sheet

**Results and errors.** Most operations return `Result`: `{ok: true, value}` or `{ok: false, error}`, with `unwrap()` to throw on failure. `try*` functions return failures; constructors (`new RuneTree`, `new RuneSet`) throw `RuneTreeError`. Branch on `error.code` and `error.context.rule` (a rule ID such as `structure.count.min`, values in `error.context.args`), never on message text. Messages are compact: `[runetree] <rule>[ at <path>][: name=value ...]`; plain `Error`/`TypeError` throws use the same format. Rules are listed in `docs/reference/errors.md` and `runetree/error-rules.json`, generated by `node scripts/generate-error-rules.mjs` (run it after adding or changing a rule; a test fails when it is stale). Readable sentences come from `formatRuneTreeError` in `runetree-ts-utils`. Codes: `invalid_jd`, `required_value`, `duplicate_key`, `missing_reference`, `unsupported_type`, `internal_validator`, `json_conversion`, `json_data_loss`, `data_structure`, `operation_failed`, `operation_illegal`, `processing_limit`, `config_error`, `runeset_mismatch`.

**`RuneTree`.** `addBranch(path, record)` (returns the new node), `getBranch(path)`, `updateBranch`, `deleteBranch`, `moveBranch`, `renameBranch`, `reorderBranch`, `find`/`findAll`/`filter`/`walk`, `getRootStaves()`, `setNameLang`, `manage(fn)`, `subscribe(fn)` (returns an unsubscribe function), `toRTJ()`, plus `data`, `runeSet`, `rtInfo` and `lang`.

**`RuneData`** (a node). `getKey`, `setKey`, `deleteKey`, `updateKeys`, `addBranch`, `getBranch`, `deleteBranch`, `updateBranch`, `getBranchStaves()`, `subscribe`, `toRTJ()`, plus `stave`, `rune`, `path`, `parent`, `index`, `depth` and `rtInfo`.

**`manage(fn)`.** Synchronous only. The callback gets a draft with `addBranch`, `get`, `set`, `update`, `deleteBranch`, `move`, `reorder` and `rename`. Draft methods throw on a rejected step; `manage` then rolls everything back and returns a failed `Result`. A successful transaction with effective data or metadata changes publishes one `transaction` batch; no-ops publish none.

**Choosing a loader.**

| Input | Use |
| --- | --- |
| Untrusted upload (raw text or `Uint8Array`) | `tryParsePortableRuneTree(input, {expect, maxBytes, limits})`. Pass the original bytes; `JSON.parse` first loses duplicate-key detection and allocates before the size checks. |
| Already-parsed trusted object | `tryCreatePortableRuneTree(obj, options)` or `tryCreateRuneTree(obj, options)` |
| Pre-check raw representation and declarations without a tree | `tryValidatePortableRuneTree(input, {maxBytes, limits})`; does not resolve graph references, execute stored field rules, or validate placement/counts. Use `tryParsePortableRuneTree` for full data validation. |
| Strict standalone RuneSet text/bytes or parsed object | `tryParsePortableRuneSet(input, {maxBytes})` / `tryCreatePortableRuneSet(obj)`; checks complete metadata, direct references and graph rules. Fixed RuneSet processing budgets apply. |
| Schema-only envelope (`"data": []`) | `tryParseSchemaDocument` / `tryLoadSchemaDocument`; `tryExtractSchemaDocument`, `exportSchemaDocument` and `tryInstantiateDataDocument` convert between schema and data documents. |

`expect` pins the application's trusted RuneSet. `expectMode: "exact"` (the default) requires an equal embedded RuneSet, ignoring metadata and language; `"enforce"` validates the nodes against `expect` and ignores the embedded one. `versionPolicy` (`"exact"`, `"ignore"` or a predicate) compares `runeSet.version` only in `"exact"` mode, after the rules match; `"enforce"` never compares versions or calls a predicate. A mismatch returns `runeset_mismatch` with `error.context.path` such as `["runes", "task", "fields", "due"]`.

## Authoring RuneSets

- **RuneSet JSON** (`tryCreateRuneSet`, `new RuneSet`, schema `.rtj` files): numbered `fields` (from ID 2) and `runes` (from ID 1). Rune keys: `fields`, `parentIds`, `childIds`, `extendIds`, `minCount`, `maxCount`, `childKeys`, `props`, `dataInfo`. A Rune without `parentIds` may sit at the root. Fields default to `required: false` and get no implicit bounds.
- **Strict ingestion versus construction:** portable RuneSet readers and `assertRuneSetJD` reject duplicate direct references and all-zero metadata identities before normalization. Trusted `new RuneSet` / `tryCreateRuneSet` retain duplicate-reference normalization and replace an all-zero identity with new metadata; their success is not a portable-file validation verdict. Use raw readers to detect duplicate decoded JSON member names.
- **Structural presets** are combinations of `minCount`/`maxCount`/`childKeys`; see `docs/runesets/runes.md`.
- **IDs:** Files store numeric IDs. Give new Runes and fields new IDs and never renumber existing ones; renumbering breaks `expect` against old files. Retain exported RuneSets (`toRTJ()`) as versioned artifacts.
- **Typing:** `typedRuneSet` and `ModelOfRuneSet` give compile-time node and field types on top of the runtime checks.
- **Code-first shorthand:** `defineRuneSet` (short field types, `branches`/`parents` aliases, `rule` presets, required-by-default fields, IDs by sorted name) is provided by `runetree-utils/builder`. Import it there.
- **Field types (24 user types):** `bool`, `numb`, `int32`, `uint32`, `safe-int`, `enum-int`, `timestamp-ms`, `str`, `date`, `uuid`, `uuid-v7`, `hex`, `base64url`, `vec2`, `vec3`, `vec4`, `ary-bool`, `ary-num`, `ary-safe-int`, `ary-str`, `obj-bool`, `obj-num`, `obj-safe-int`, `obj-str`. (`stave` and `rune` are the two built-in system fields, making 26.) Constraint keywords follow JSON Schema names but apply only where compatible, there is no `pattern`, and contradictory definitions are rejected. See `docs/runesets/fields.md`.

## Rules that commonly trip agents

- **`multipleOf` is an adopted cross-library policy, not an open design question.** Before reviewing or changing its semantics, read `../public-schemas/conformance/notes/multipleof-cross-library-alignment.md` and the addendum beside it (`runetree-multipleof-policy-addendum.md`), then the complete normative procedure in `../public-schemas/spec/rtj/v1/candidate.md` under "Adopted cross-library multipleOf policy". Retain the shortest fixed-point digit rule, 10^-6 threshold, binary64 products, ties toward positive infinity and scaled safe-integer guards. Historical six-reader evidence is not qualification of a new artifact. Do not propose exact-decimal replacement or safe-integer-only divisors as a conformance fix.
- **Inheritance diamonds are rejected, not ignored.** Only fields and props inherit; placement references, metadata tracking and structural options remain local.
- **Node metadata is compact.** Stored node `rtInfo.uniqId` is a 22-character unpadded Base64url UUIDv4 encoding, never a hyphenated UUID. Use `createInfoJD(stave, true)`. Metadata IDs should be document-wide distinct, but TypeScript does not reject duplicates on load; sibling staves must still be unique.

- **Staves and keys:** 2–64 characters, starting with an ASCII letter, `_` or `$`. Later characters may include digits and `-` (not last). All identifier roles reject `__proto__`, `constructor`, and `prototype`. Actual node staves additionally reject `$id`, `rtIdx`, and `rtRootBase`, but may use `stave`, `rune`, `branches`, and `rtInfo`. User Rune names reject all seven structural names; user Field keys and Rune `props` keys also reject `toJSON`. See the role-specific table in `docs/reference/limits.md`. RuneSet names need 4–64 characters.
- **Indexed children** are keyed `rtIdx0`, `rtIdx1`, ... contiguously. `"rtIdxN"` means "append" only in direct live adds (`addBranch`, including inside `manage`) under an indexed parent. Files, patches and restores need concrete keys. Indices renumber after deletes and moves.
- **Nodes in files use numeric Rune IDs** (`"rune": 2`). Live methods also accept the Rune name.
- **No `null` values.** Remove an optional field with `deleteKey` (or `undefined` in patch APIs). Required fields cannot be removed.
- **Rejected edits leave the tree unchanged.** Always check `.ok` or `unwrap()`.
- **Metadata:** document `rtInfo.modified` updates once per commit or transaction that changes document data or name/language. Equal-value writes can update tracked node/ancestor metadata and emit a commit batch without changing document `modified`. Node `rtInfo` exists only on Runes with `dataInfo: true`, and its `name` always equals the stave. On other Runes, supplied node `rtInfo` is dropped on load and not exported.
- **Limits:** 63 user Runes, 126 user fields, depth 62, 45,000 nodes by default (75,000 ceiling), 32 MiB raw input by default (128 MiB ceiling). Exported as `RUNESET_LIMITS`, `DEFAULT_PROCESSING_LIMITS`, `PROCESSING_LIMIT_CEILINGS`, `DEFAULT_RAW_MAX_BYTES` and `RAW_MAX_BYTES_CEILING`. See `docs/reference/limits.md`.
- **Out of scope:** stored `null`, regex patterns, nested object fields (use branches instead), positional or tuple rules, live RuneSet replacement, automatic schema migration.

## Working in this repository

- Tests are Vitest suites that import TypeScript from `src/` directly; no build is needed. Run focused files: `npx vitest run test/<area>/<file>.test.mjs`. Other checks: `npm run typecheck`, `npx eslint .` (`npm run lint` applies `--fix`), `npm run build`.
- Do not run qualification runs against the fixtures (bounded or matrix) during normal development unless the user explicitly asks for one. This includes core and downstream suites that execute the fixtures, retries, and runs embedded in combined commands or qualification scripts.
- A request to implement or begin a plan phase does not authorize qualification runs, even when an existing plan lists them. Mark that check as not run unless explicitly requested.
- When the user requests validation against the fixtures, the standard workflow is the bounded run: `npm run qualify:bounded -- --artifact ARCHIVE --sha256 ARCHIVE_SHA256 --fixtures-sha256 MANIFEST_SHA256 --out NEW_REPORT.json` (fixtures and the neutral suite are read from `../public-schemas` unless `--rtj-root` says otherwise). See [the bounded-run workflow](test/harness/README.md#bounded-regression-run) for coverage and artifact selection.
- Run the bounded suite once against the selected archive and pinned manifest. It includes the full baseline, all example load/round-trips, checked-in mutation selections covering every action family, field/structural boundaries and four auxiliary audits. Preserve its 90-second whole-command deadline; do not increase the budget to accommodate additional targets.
- No automatic retries, continuation loops, or repeated passing qualification runs. On failure or timeout, preserve the report and diagnose the exact failing test or preparation step; do not restart the complete suite by default. Report actual coverage, runtime, failures and omissions without claiming exhaustive qualification.
- Do not initialize, execute or resume exhaustive mutation sweeps, enumerate the whole mutation target matrix, or loop through `qualify:matrix` unless the user explicitly requests an exhaustive mutation sweep. A general request for fixture testing, contract validation, qualification, or implementation does not grant that authorization. Historical plans and incomplete sweep reports are not instructions to finish them. If explicitly requested, state the scope and runtime estimate before execution.
- Keep qualification runs out of ordinary tests and combined development checks. Metadata-only inventory checks and synthetic harness tests remain separate from qualification runs. On Windows, use an execution context permitted to terminate its child process tree so the tested deadline can be enforced.
- Prefer focused checks for the behavior changed. Do not repeat passing broad suites unless a new failure or material change requires them.
- Agents are to never run: "qualify:matrix:all" (formerly "corpus:batches:all"), in any way at any time.
- DO NOT COMMIT CODE

## Documentation audience and local publishing

Public docs address human developers. Keep editorial instructions and agent permission/workflow rules here, including instructions to preserve exact API names, error messages, generated output, and frozen bytes. See the parent AGENTS.md for shared audience conventions.

Publishing procedures have moved to `../publishing/runetree-ts.publish.md`, outside this repository. Public package-selection guidance is in `docs/releases/installation.md`. Qualification, publication, tag changes, and deployment require the applicable explicit user instruction; ordinary builds, checks, and documentation changes do not grant it. Extended synthetic sequence qualification also needs an explicit request and stays outside normal development checks.

When diagnosing a qualification failure, use the retained staged config and exact test name rather than rerunning the full suite by default. Exhaustive matrix release commands are documented in the local publishing notes for the owner; they do not authorize agent execution.
