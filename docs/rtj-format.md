# RTJ files

An RTJ (RuneTree JSON) file is one UTF-8 JSON document stored with the `.rtj` extension. It carries its records together with the RuneSet that defines them, so any reader can check the records without a separate schema file. This package reads and writes RTJ only.

This page is the reference for what an RTJ file contains, how the `runetree` package checks one, and which versions apply. It continues from the [README](../README.md) example, which writes `workspace.rtj`.

See [Compatibility and maintenance](compatibility.md) for release guarantees, fixed-schema ownership, mixed-list reader compatibility and the supported extension boundary.

## What a file contains

The root object has four required members and one optional member:

| Member | Contents |
| --- | --- |
| `$id` | Always `https://schemas.runetree.dev/rtj/v1/runetree-schema.json`. Identifies the document schema. |
| `rtInfo` | Document metadata: `name`, `uniqId`, `created` and `modified` (Unix milliseconds). |
| `runeSet` | The embedded RuneSet. It has its own `$id` (`https://schemas.runetree.dev/rtj/v1/rune-set-schema.json`), `rtInfo`, `fields`, `runes` and `version`. |
| `data` | The root records, in order. |
| `lang` | Optional language tag for the document. |

The README example produces this data section:

```json
"data": [
  {
    "rune": 2,
    "stave": "weekend",
    "name": "Weekend chores",
    "branches": [
      { "rune": 1, "stave": "rtIdx0", "title": "Buy groceries", "done": false }
    ]
  }
]
```

Each record names its rune with `rune` and its key with `stave`. Field values sit beside them, and ordered children are stored in `branches`. In the file, `rune` is the rune's numeric ID from the embedded RuneSet. Tree methods such as `addData` also accept the rune name, but APIs that take file-shaped records, such as `tryInstantiateDataDocument`, need the ID. Look it up with `runeSet.runes.find((rune) => rune.name === "taskList").id`.

A record can also carry its own `rtInfo` (`name`, `uniqId`, `created`, `modified`) when its rune sets `dataInfo: true`. The package creates it when it is absent, keeps `name` equal to the record's stave (so it follows the stave rule, 2–64 characters) and updates `modified` when the record changes. Generation is a runtime convenience, not a requirement for every RTJ reader. On runes without `dataInfo`, supplied record `rtInfo` is validated, dropped when the record is loaded and not exported. Malformed record `rtInfo` is rejected on every rune.

Document metadata names are nonempty Unicode display labels, independent of filenames. Metadata timestamps use the inclusive `timestamp-ms` range and preserve supplied ordering; there is no project-specific epoch cutoff. See the [RTJ v1 contract](rtj-v1-candidate.md), frozen locally independently of this alpha API; publication remains separate.

The [RuneTree schema](../src/schema/runetree-schema.json) and [RuneSet schema](../src/schema/rune-set-schema.json) define the shape. The package exports both, as `runetree/schema/runetree-schema.json` and `runetree/schema/rune-set-schema.json`. See [Rune structures](rune-structures.md) for cardinality and child-key rules, [Field types and constraints](field-types-and-constraints.md) for field values, and [Limits](limits.md) for every size rule.

## Data documents and schema-only documents

There is one file format with two uses.

- A **data document** holds records. Ordinary loaders enforce every rule in its RuneSet, including required root records.
- A **schema-only document** is an ordinary envelope with `"data": []`. It is how you store, share or publish a RuneSet. There is no separate RuneSet file format.

Use `tryLoadSchemaDocument` for already-parsed objects or `tryParseSchemaDocument` for JSON text or bytes. Both validate the complete envelope and RuneSet without demanding application root records. They require explicit `data: []` and reject nonempty data, malformed definitions, unsupported field types, and exceeded processing budgets.

`tryExtractSchemaDocument` accepts a schema-only or populated source and returns a detached schema without its data. A populated source must pass full data validation before extraction. `exportSchemaDocument` returns a detached ordinary envelope, preserving declarations and metadata.

Run this after the README example:

```js
// schema-only.mjs
import { tryExtractSchemaDocument, exportSchemaDocument, tryParseSchemaDocument,
    tryParsePortableRuneTree, tryInstantiateDataDocument } from "runetree";
import { readFileSync, writeFileSync } from "node:fs";

// 1. Take the rules out of a populated document. The source is validated first.
const extracted = tryExtractSchemaDocument(JSON.parse(readFileSync("workspace.rtj", "utf8")));
if (!extracted.ok) throw extracted.error;
writeFileSync("taskRunes.schema.rtj", JSON.stringify(exportSchemaDocument(extracted.value), null, 2));

// 2. Reopen it as a schema. The schema loader requires "data": [].
const schema = tryParseSchemaDocument(readFileSync("taskRunes.schema.rtj", "utf8"));
if (!schema.ok) throw schema.error;
console.log(`Schema records: ${schema.value.document.data.length}`);

// The schema loader rejects a populated document.
const populated = tryParseSchemaDocument(readFileSync("workspace.rtj", "utf8"));
if (!populated.ok) console.log(`${populated.error.code}: ${populated.error.message}`);

// 3. Create a new data document. Records here use the rune IDs from the file (taskList is 2).
const taskList = schema.value.document.runeSet.runes.find((rune) => rune.name === "taskList");
const created = tryInstantiateDataDocument(schema.value, [
    { rune: taskList.id, stave: "home", name: "Home repairs" },
]);
if (!created.ok) throw created.error;
writeFileSync("home.rtj", JSON.stringify(created.value.toRTJ(), null, 2));

const reopened = tryParsePortableRuneTree(readFileSync("home.rtj"));
console.log(`Reopened home.rtj: ${reopened.value.getBranch("/home").unwrap().getKey("name").unwrap()}`);
```

Run `node schema-only.mjs`. It prints:

```text
Schema records: 0
data_structure: [runetree] schema.data.nonempty
Reopened home.rtj: Home repairs
```

`tryInstantiateDataDocument` validates the complete initial data before it returns a tree, so a schema with required roots never produces an invalid data document. Incomplete candidates fail without changing the schema. A schema with no required roots also loads through the ordinary data loaders as an empty document.

## How a file is checked

Loading an untrusted file applies these checks. The `try*` loaders return a failed `Result` instead of throwing.

| Check | What it rejects | Typical result |
| --- | --- | --- |
| Input size | More bytes than `maxBytes` (default 32 MiB, ceiling 128 MiB). Raw text and bytes only. | `processing_limit`, rule `limit.bytes` |
| Text encoding | Malformed UTF-8. One leading byte order mark is accepted; a second is not. | `invalid_jd`, rule `json.utf8` |
| JSON syntax | Invalid JSON and duplicate member names. | `json_conversion`, rule `json.syntax` or `json.key.duplicate` |
| Schema identity | A missing or unsupported `$id`. | `invalid_jd`, rule `schema.id` |
| Representation | Unknown members, wrong member types and unpaired surrogates in strings. | `invalid_jd`, rule `portable.shape` (with the path), or `data_structure` |
| Processing budgets | Too many records, too much depth, collection entries, string length or value nodes. See [Limits](limits.md#2-document-processing-limits). | `processing_limit`, `limit.*` rules |
| RuneSet and records | Invalid definitions (including [contradictory field constraints](field-types-and-constraints.md#contradictory-definitions)), unknown rune IDs, placement, cardinality and field values. | `invalid_jd`, rule `doc.build` or `doc.runeset.init`, with the specific rule in `error.cause` |
| Expected RuneSet | A RuneSet that differs from the one your application supplies. | `runeset_mismatch` with the first differing path |

For record failures the top-level error only names the document. Follow `error.cause` for the specific reason. For a task whose `done` value is `"no"`, the chain is `doc.build` → `record.build` (`stave=rtIdx0`) → `record.field.invalid` (`rune=task key=done type=bool`). Every rule is listed in [Error rules](errors.md).

The JSON Schema exports check shape only. Passing them does not make a file valid RTJ, because placement, cardinality and field constraints are checked by the library.

### Trust boundaries and API selection

**For untrusted data-document uploads, pass the original JSON string or UTF-8 bytes to `tryParsePortableRuneTree`.** From that entry point, RuneTree owns decoding, strict JSON parsing, portable representation validation, processing-budget enforcement and tree construction. Prefer bytes when the original UTF-8 encoding needs to be checked; a string has already been decoded by the caller.

| Input and purpose | API | Guarantee and boundary |
| --- | --- | --- |
| Raw text or bytes for a data document | `tryParsePortableRuneTree` | Checks raw size, text preflight, strict JSON, portable representation, RuneSet and records; applies `expect` when supplied. |
| An already-parsed portable data document | `tryCreatePortableRuneTree` | Checks representation, budgets, RuneSet and records; applies `expect` when supplied. Earlier decoding and JSON parsing remain the caller's responsibility. |
| Raw text or bytes for representation inspection | `tryValidatePortableRuneTree` | Returns owned JSON data after raw-input and representation checks. Does not construct a tree or run RuneSet and record checks. |
| Raw text or bytes for a schema-only document | `tryParseSchemaDocument` | Checks the portable envelope and RuneSet and requires explicit `data: []`. Accepting a schema does not make its author trusted. |
| Programmatic construction | `new RuneTree(...)` | Validates and measures construction input, while retaining input conveniences such as RuneSet construction and normalization. Does not check the original JSON text. |

`JSON.parse` followed by `new RuneTree(...)` still receives constructor validation, but it bypasses the raw-text boundary. Parsing allocates objects before constructor budgets can run, and duplicate-member evidence is lost: `JSON.parse('{"x":1,"x":2}')` produces `{x: 2}`. Neither a constructor nor an already-parsed-object loader can recover that evidence or undo those allocations. Do not use this sequence as the upload entry point.

The application and RuneTree have separate responsibilities:

| Boundary | Application responsibility | RuneTree responsibility |
| --- | --- | --- |
| Network or file to buffered input | Bound data while receiving it, including decompressed size where applicable; control request timeouts and concurrent uploads. | Check the supplied string or bytes against `maxBytes` before JSON parsing. The API receives buffered input, not a stream. |
| Buffered input to a live tree | Choose `maxBytes` and `limits` for the application's capacity, and handle a failed `Result`. | Preflight text, parse strictly, validate the portable representation and semantics, and enforce processing budgets. |
| Document rules to application rules | Supply a trusted `expect` RuneSet and choose compatibility policy when the application requires a particular schema. | Apply the selected expectation and validate the records. Without `expect`, use the document's embedded rules. |
| Valid tree to application actions | Check user identity, ownership, permissions and business rules; render or use field values safely. | Maintain the documented RuneTree invariants. Successful loading does not authorize an application action. |

Keep `maxBytes`, `limits`, `expect`, `expectMode` and `versionPolicy` under application control. Do not copy them from upload metadata or treat the uploaded RuneSet as the application's trusted expectation. Defaults and ceilings bound individual operations; they are not a process-memory cap or a substitute for controlling concurrent requests.

For example, once the application has received an upload within its transport limit:

```js
const loaded = tryParsePortableRuneTree(uploadBytes, {
    maxBytes: 8 * 1024 * 1024,
    limits: { maxRecords: 10_000, maxDepth: 32 },
    expect: applicationRuneSet.toRTJ(),
});
if (!loaded.ok) throw loaded.error;
// Apply application authorization and business rules before using loaded.value.
```

The budgets above are an example application policy. Choose budgets for your workload; see [Raw input size](limits.md#raw-input-size-portable-parsing) for how byte and processing budgets interact.

### Check the file against your own RuneSet

A document carries the rules its author chose. When you open a file from someone else, pass your application's RuneSet as `expect`. With the default `expectMode: "exact"`, the document loads only if its embedded RuneSet matches yours, ignoring RuneSet metadata and language. With `expectMode: "enforce"`, the embedded RuneSet is ignored and the records are validated against yours. `versionPolicy` controls how `runeSet.version` is compared: `"exact"` (default), `"ignore"` or a function `(actual, expected) => boolean`.

```js
// check-workspace.mjs
import { defineRuneSet, tryParsePortableRuneTree } from "runetree";
import { readFileSync } from "node:fs";

// The application's own copy of the rules. Never take them from the file.
const taskRunes = defineRuneSet("taskRunes", [
    { taskList: { childKeys: "indexed", branches: ["task"], fields: { name: "str" } } },
    { task: { parents: ["taskList"], fields: { title: "str", done: "bool" } } },
]);

// A newer revision of the rules that adds a due date to each task.
const taskRunesWithDue = defineRuneSet("taskRunes", [
    { taskList: { childKeys: "indexed", branches: ["task"], fields: { name: "str" } } },
    { task: { parents: ["taskList"], fields: { title: "str", done: "bool", due: "date" } } },
]);

const bytes = readFileSync("workspace.rtj");

const opened = tryParsePortableRuneTree(bytes, { expect: taskRunes.toRTJ() });
console.log(opened.ok ? "Opened with the expected RuneSet" : opened.error.message);

const mismatch = tryParsePortableRuneTree(bytes, { expect: taskRunesWithDue.toRTJ() });
if (!mismatch.ok) console.log(`${mismatch.error.code}: ${mismatch.error.message}`);

const tooLarge = tryParsePortableRuneTree(bytes, { maxBytes: 256 });
if (!tooLarge.ok) console.log(`${tooLarge.error.code}: ${tooLarge.error.message}`);

const duplicate = tryParsePortableRuneTree('{"data": [], "data": []}');
if (!duplicate.ok) console.log(`${duplicate.error.code}: ${duplicate.error.message}`);
```

Run `node check-workspace.mjs` in the directory that holds `workspace.rtj`. It prints:

```text
Opened with the expected RuneSet
runeset_mismatch: [runetree] expect.mismatch at runes.task.fields.due: expected="field \"due\" (id 3)" actual="field \"title\" (id 4)"
processing_limit: [runetree] limit.bytes: max=256
json_conversion: [runetree] json.syntax
```

A mismatch error gives the first difference as a semantic path through the RuneSet (`runes.<name>...` or `fields.<key>...`). Here, `runes.task.fields.due` names the differing field reference on the `task` rune and identifies both sides by field key and numeric ID. Adding `due` shifted the assigned field IDs, so the embedded RuneSet differs from the expected one. `error.context.path` holds the same path segments as an array, and `error.context.args` holds `expected` and `actual`.

### How `defineRuneSet` assigns ids

`defineRuneSet` assigns rune and field ids by sorting the names with JavaScript's default string sort. The order of the entries in the call does not change the ids. Rune ids start at 1 (`task` is 1 and `taskList` is 2, because `task` sorts first). Field ids start at 2, and one field key has one id for the whole RuneSet.

Records store the rune id in `rune`. Field values are stored under their key. The RuneSet stores the field ids on each rune.

Reordering the builder call keeps every id. These edits do not:

- Adding or renaming a rune. A name that sorts earlier takes a lower id, and every later rune moves. An old file's `"rune": 1` then names a different rune. Open that file with the RuneSet that wrote it, or rewrite the rune numbers. `expectMode: "enforce"` reads the numbers in the file, so it does not repair a moved rune id.
- Adding or renaming a field key. Later field ids move, including keys on other runes. `expect` exact then fails inside the RuneSet, which is the `due` mismatch above. `versionPolicy` does not apply: version is compared only after the rules already match.

A field written as `"date"` or `{type: "date"}` is required. Old records that lack `due` fail under `enforce` as well. Write an optional addition as `{type: "date", required: false}`. `enforce` can load the old records when that field is optional and no rune id moved.

A RuneSet you build with explicit ids keeps those ids. This sort is `defineRuneSet`.

### Application schema policy

Treat the RuneSet used by a document as a fixed schema definition. Applications may store RuneSets externally or use the copy embedded in each RTJ file. When an application requires its own rules, retain the trusted definition and supply it through `expect`; the embedded definition alone does not establish application trust.

Authoring a revised RuneSet creates a separate schema definition. Core does not provide live replacement of a document's RuneSet or automatic conversion of existing records to a revised definition. Applications that support several revisions should retain the definitions they need, select the appropriate trusted definition when opening a document, and decide whether to accept, reject or explicitly convert older documents. Such conversion is application-owned and requires no other RuneTree package.

`defineRuneSet` is a convenience for constructing a complete definition, not an incremental schema editor. Save its exported RuneSet when you need to retain that exact definition. Applications authoring definitions with explicit ids control those ids themselves. Changing `runeSet.version`, choosing a permissive `versionPolicy`, or using `expectMode: "enforce"` does not map old ids to new ids or transform field values.

## What a save preserves

When the package reads a file and writes it again, it keeps the records' meaning: root and branch order, rune and stave of each record, stored field values, the RuneSet and valid supplied metadata (record `rtInfo` only on runes that enable `dataInfo`). A file the package wrote reloads and re-serializes to the same bytes when you use the same `JSON.stringify` options.

The output bytes can differ from a file written elsewhere. The package emits object members in its own order, and your `JSON.stringify` call decides indentation, line endings and the trailing newline. A byte order mark is not written. Compare documents by content, not by bytes, and expect a diff when a hand-edited or Windows-saved file passes through the package.

The package updates document `rtInfo.modified` (Unix milliseconds) whenever an attached tree commits an effective edit — including field changes on any root or descendant (regardless of `dataInfo`), root/branch additions, deletions, renames, moves, reorders, and normalized document name/language changes. Genuine no-ops (same field value, deleting an absent optional field, same normalized name/language, same location/order), failed or rolled-back edits, reads/exports, subscriptions, and edits to detached subtrees preserve `rtInfo.modified`. Inside `manage()`, document `rtInfo.modified` finalizes once for the outer successful transaction (if it committed at least one effective edit, even if later steps restored starting values) before recorders and observers run; nested scopes do not emit separate document timestamp updates. Same-millisecond commits can share an equal timestamp (`modified` is not a revision counter; use batch `revision` to order commits). Loading preserves supplied document metadata and record metadata on runes that enable `dataInfo`, and explicit snapshot restoration/history replay preserves the restored document's `rtInfo.modified`. Optional per-record `rtInfo.modified` continues to update on runes that enable `dataInfo`.

## Versions

Four separate identifiers apply to an RTJ file. Keep them apart when you describe support.

| Identifier | Current value | Where it appears |
| --- | --- | --- |
| Package version | `0.9.4-alpha.1` | `runetree` npm package; exported as `VERSION`. It identifies this implementation, not the format. |
| Format version | 1 | JSON Schema resource metadata. There is no format version member in a document. |
| Specification revision | `rtj-working-draft-2026-12-05-uuid-v7` | The RTJ format specification, maintained in the separate `conformance-rtj` source repository. |
| RuneSet version | Integer you choose | `runeSet.version`. Author version number of RuneSet, compared by `versionPolicy`. Independent of format, specification, and package versions. |

The format specification is maintained in the separate `conformance-rtj` repository and is not installed with the library.

`versionPolicy` compares `runeSet.version` only after the rules match. It does not keep a file valid across the id changes in [How `defineRuneSet` assigns ids](#how-defineruneset-assigns-ids).
