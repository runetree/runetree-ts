---
title: Saving, loading, and trust boundaries
description: Choose the right RuneTree loader, enforce untrusted-input trust boundaries, verify expected schemas with expect and versionPolicy, and use schema-only RTJ documents.
section: trees
keywords: [portable, persistence, load, save, tryParsePortableRuneTree, expect, expectMode, versionPolicy, security, trust boundary, schema-only]
---

# Saving, loading, and trust boundaries

Serialize any live tree with `JSON.stringify(tree.toRTJ(), null, 2)` and write the resulting UTF-8 text using your filesystem or browser file APIs. Core itself does not choose filenames or perform I/O.

RTJ carries its own RuneSet so a conforming implementation can validate nodes without a separate schema file. However, **an embedded RuneSet does not establish your application's trust**—when loading files from outside your process, always supply your retained application RuneSet via `expect` and configure processing budgets for your workload.

## Choose an entry point

**For untrusted data-document uploads, pass the original JSON string or UTF-8 `Uint8Array` bytes to `tryParsePortableRuneTree`.** Prefer bytes when the original UTF-8 encoding must be verified. An `ArrayBuffer` is not accepted (`portable.input.type`): in a browser, wrap the result of `await file.arrayBuffer()` as `new Uint8Array(buffer)`.

| Input and intent | API | Guarantee and boundary |
| --- | --- | --- |
| Untrusted JSON text or `Uint8Array` data document | `tryParsePortableRuneTree(input, options?)` | Enforces `maxBytes`, text preflight, UTF-8 decoding, strict JSON (duplicate keys rejected), portable representation, processing budgets, RuneSet/node semantics, and `expect`. |
| Already-parsed portable object | `tryCreatePortableRuneTree(input, options?)` | Checks representation, budgets, RuneSet, nodes, and `expect`. Earlier decoding, raw byte limits, and duplicate-key checks remain the caller's responsibility. |
| Representation/declaration pre-check without a live tree | `tryValidatePortableRuneTree(input, options?)` | Returns owned `RuneTreeJD` after raw-input, static shape and declaration validation, including compatible constraints and bounded contradictions. Does not resolve graph references, execute stored field rules or check placement/counts. |
| Standalone RuneSet text/UTF-8 bytes | `tryParsePortableRuneSet(input, {maxBytes}?)` | Strict representation, metadata, duplicate direct references, inheritance/reference graph and declaration checks; no root nodes are instantiated. |
| Standalone RuneSet parsed object | `tryCreatePortableRuneSet(input)` | The same strict definition checks; earlier UTF-8 and duplicate JSON-member evidence remain the caller's responsibility. |
| Convenient trusted programmatic construction | `new RuneTree(input, options?)` / `tryCreateRuneTree(input, options?)` | Validates construction input while allowing conveniences like symbolic Rune names. Constructor throws; factory returns a `Result`. Does not check raw JSON text. |
| Schema-only JSON text or bytes (`data: []`) | `tryParseSchemaDocument(input, options?)` | Checks portable envelope and RuneSet; requires explicit `data: []`. |
| Schema-only parsed object (`data: []`) | `tryLoadSchemaDocument(input, options?)` | Produces a validated `SchemaDocument` handle, not an editable data tree. |

Do not call `JSON.parse` on an upload before passing it to RuneTree. `JSON.parse` allocates objects before raw-input budgets can run and silently discards duplicate JSON members (`JSON.parse('{"x":1,"x":2}')` yields `{x: 2}`).

The pre-check can succeed for a structurally representable document that still contains a dangling graph reference, a wrong stored field type, duplicate sibling staves or a missing required root. Full data-document validation uses `tryParsePortableRuneTree`; schema-only validation uses `tryParseSchemaDocument`. Standalone portable RuneSet readers use the fixed RuneSet processing budgets and reject all-zero metadata or duplicate direct references before construction can initialize or deduplicate them. Use `new RuneSet` / `tryCreateRuneSet` only when those trusted-construction conveniences are intended.

## Trust boundaries

The application and RuneTree own separate layers:

| Boundary | Application responsibility | RuneTree responsibility |
| --- | --- | --- |
| Network or file to buffered input | Bound bytes while receiving or decompressing; enforce request timeouts and upload concurrency. | Check buffered text/bytes against `maxBytes` before JSON parsing (API receives buffered input, not a stream). |
| Buffered input to live tree | Choose `maxBytes` and `limits` for your capacity, and handle failed `Result`s. | Preflight raw text, parse strictly, validate representation and semantics, and enforce processing budgets. |
| Document rules to application rules | Supply a trusted `expect` RuneSet and `versionPolicy` when enforcing an application schema. | Apply the selected expectation and validate nodes. Without `expect`, validates against the embedded rules. |
| Valid tree to application actions | Enforce user authentication, ownership, permissions, business rules, and safe output rendering. | Maintain documented RuneTree structural and value invariants. Loading never authorizes an application action. |

Keep `maxBytes`, `limits`, `expect`, `expectMode`, and `versionPolicy` strictly under application control—never copy them from upload metadata. Defaults (32 MiB raw, 45,000 nodes) and ceilings (128 MiB raw, 75,000 nodes) bound individual operations, not total process memory across concurrent requests; see [Limits](../reference/limits.md#2-document-processing-limits).

For example, once your server or browser receives an upload within its transport limit:

```js
const loaded = tryParsePortableRuneTree(uploadBytes, {
    maxBytes: 8 * 1024 * 1024,
    limits: { maxRecords: 10_000, maxDepth: 32 },
    expect: applicationRuneSet.toRTJ(),
});
if (!loaded.ok) throw loaded.error;
// Apply application authorization and business rules before using loaded.value.
```

## Verify expected rules and budgets

Save as `portable.mjs` in the [first-run directory](../../README.md#install-and-run) and run `node portable.mjs`.

```js
import "./workspace.mjs";
import { readFileSync } from "node:fs";
import { createInfoJD, RUNE_SET_SCHEMA, tryParsePortableRuneTree, tryParseSchemaDocument } from "runetree";

// The application's trusted rules, from its own schema file.
const expected = tryParseSchemaDocument(readFileSync("taskRunes.rtj")).unwrap().runeSet;
const bytes = readFileSync("workspace.rtj");
const loaded = tryParsePortableRuneTree(bytes, {
  expect: expected, maxBytes: 1024 * 1024, limits: { maxRecords: 1000 },
});
console.log(`Trusted load: ${loaded.ok}`); // true

const limited = tryParsePortableRuneTree(bytes, { maxBytes: 16 });
if (!limited.ok) console.log(limited.error.context.rule); // limit.bytes

const other = {
  $id: RUNE_SET_SCHEMA, rtInfo: createInfoJD("otherRules"),
  fields: [{ id: 2, key: "text", type: "str", required: true }],
  runes: [{ id: 1, name: "note", fields: [2] }],
};
const mismatch = tryParsePortableRuneTree(bytes, { expect: other });
if (!mismatch.ok) console.log(mismatch.error.code); // runeset_mismatch

const changedVersion = { ...expected.toRTJ(), version: 2 };
const versionMismatch = tryParsePortableRuneTree(bytes, { expect: changedVersion });
console.log(`Version accepted: ${versionMismatch.ok}`); // false
console.log(`Version ignored: ${tryParsePortableRuneTree(bytes, {
  expect: changedVersion, versionPolicy: "ignore",
}).ok}`); // true
```

### `expectMode` and `versionPolicy`

`expectMode` and `versionPolicy` need a defined, valid `expect` RuneSet: supplying either without one fails with `options.expect.required` rather than loading without the pinning you asked for. An expectation option whose value is `undefined` counts as not given, so optional configuration such as `{expect: config.trustedRuneSet}` can be passed through unchanged; when that value is `undefined`, the file loads against its own embedded rules. If your application must always pin, check that the trusted RuneSet is defined before loading. A version predicate must return a synchronous boolean; promises and other return types produce `config_error`.

- **`expectMode: "exact"` (default):** Resolved rules must match your supplied `expect` RuneSet (ignoring RuneSet metadata and `lang`). The rules are compared before any node is built, so a file written for other rules is refused without checking its nodes.
- **`expectMode: "enforce"`:** Validates nodes directly against your supplied `expect` rules instead of the file's embedded RuneSet. It does **not** translate shifted Rune IDs or transform values. An embedded RuneSet must still be valid on its own (`doc.runeset.init`), and node metadata is still required wherever the embedded RuneSet or `expect` sets `dataInfo: true`; readers never generate it.
- **`versionPolicy`:** Applies only with `expectMode: "exact"`. Defaults to `"exact"`, comparing `runeSet.version` only *after* the rules match. `"ignore"` or a predicate `(actual, expected) => boolean` relaxes version matching only; it cannot repair changed fields or Rune IDs. With `expectMode: "enforce"`, versions are never compared and a predicate is not called.

### Inspecting a mismatch or rejection

Save as `check-workspace.mjs` in the directory holding `workspace.rtj` and run `node check-workspace.mjs`:

```js
// check-workspace.mjs
import { createInfoJD, RUNE_SET_SCHEMA, tryParsePortableRuneTree, tryParseSchemaDocument } from "runetree";
import { readFileSync } from "node:fs";

// The application's own copy of the rules (taskRunes.rtj). Never take them from the uploaded file.
const taskRunes = tryParseSchemaDocument(readFileSync("taskRunes.rtj")).unwrap().runeSet;

// A newer revision that adds a due date to each task, renumbering the fields alphabetically.
const taskRunesWithDue = {
  $id: RUNE_SET_SCHEMA, rtInfo: createInfoJD("taskRunes"),
  fields: [
    { id: 2, key: "done", type: "bool", required: true },
    { id: 3, key: "due", type: "date", required: true },
    { id: 4, key: "name", type: "str", required: true, constraint: { minLength: 1, maxLength: 64 } },
    { id: 5, key: "title", type: "str", required: true, constraint: { minLength: 1, maxLength: 64 } },
  ],
  runes: [
    { id: 1, name: "task", parentIds: [2], fields: [2, 3, 5] },
    { id: 2, name: "taskList", fields: [4], childIds: [1], childKeys: "indexed" },
  ],
};

const bytes = readFileSync("workspace.rtj");

const opened = tryParsePortableRuneTree(bytes, { expect: taskRunes });
console.log(opened.ok ? "Opened with the expected RuneSet" : opened.error.message);

const mismatch = tryParsePortableRuneTree(bytes, { expect: taskRunesWithDue });
if (!mismatch.ok) console.log(`${mismatch.error.code}: ${mismatch.error.message}`);

const tooLarge = tryParsePortableRuneTree(bytes, { maxBytes: 256 });
if (!tooLarge.ok) console.log(`${tooLarge.error.code}: ${tooLarge.error.message}`);

const duplicate = tryParsePortableRuneTree('{"data": [], "data": []}');
if (!duplicate.ok) console.log(`${duplicate.error.code}: ${duplicate.error.message}`);
```

Output:

```text
Opened with the expected RuneSet
runeset_mismatch: [runetree] expect.mismatch at runes.task.fields.due: expected="field \"due\" (id 3)" actual="field \"title\" (id 4)"
processing_limit: [runetree] limit.bytes: max=256
duplicate_key: [runetree] json.duplicate-member
```

A `runeset_mismatch` reports the first differing semantic path (`error.context.path`) along with `expected` and `actual` in `error.context.args`. Renumbering the fields to fit `due` in alphabetical order moved `title` from ID 4 to ID 5—see [Keep IDs stable across revisions](../runesets/runesets.md#keep-ids-stable-across-revisions) for why retained definitions and stable explicit IDs are required across schema revisions.

## Schema-only documents

A **schema-only document** uses the exact same `.rtj` envelope with `"data": []`. It differs from standalone RuneSet JSON (the `runeSet` object on its own), which `tryParsePortableRuneSet` and `tryCreatePortableRuneSet` read strictly and which has no document envelope or data. These functions work with schema-only documents:

- `tryExtractSchemaDocument(source)` validates a populated or schema-only parsed document and returns a detached `SchemaDocument` handle. It takes an object, so for a file read the bytes with `tryParsePortableRuneTree` first; an object from `JSON.parse` has already lost any duplicate members.
- `exportSchemaDocument(handle)` returns a detached portable envelope with `"data": []`.
- `tryParseSchemaDocument(textOrBytes)` / `tryLoadSchemaDocument(object)` reopen a schema-only envelope without requiring application root nodes; they reject nonempty `data`.
- `tryInstantiateDataDocument(handle, data, options?)` creates a live tree only when the complete initial nodes (using numeric Rune IDs) pass validation.

Run this after the README example as `schema-only.mjs`:

```js
// schema-only.mjs
import { tryExtractSchemaDocument, exportSchemaDocument, tryParseSchemaDocument,
    tryParsePortableRuneTree, tryInstantiateDataDocument } from "runetree";
import { readFileSync, writeFileSync } from "node:fs";

// 1. Take the rules out of a populated document. Read the raw bytes with the strict reader
//    (not JSON.parse), so byte budgets and duplicate-member checks run before extraction.
const source = tryParsePortableRuneTree(readFileSync("workspace.rtj"));
if (!source.ok) throw source.error;
const extracted = tryExtractSchemaDocument(source.value.toRTJ());
if (!extracted.ok) throw extracted.error;
writeFileSync("taskRunes.schema.rtj", JSON.stringify(exportSchemaDocument(extracted.value), null, 2));

// 2. Reopen it as a schema. The schema loader requires "data": [].
const schema = tryParseSchemaDocument(readFileSync("taskRunes.schema.rtj", "utf8"));
if (!schema.ok) throw schema.error;
console.log(`Schema nodes: ${schema.value.document.data.length}`);

// The schema loader rejects a populated document.
const populated = tryParseSchemaDocument(readFileSync("workspace.rtj", "utf8"));
if (!populated.ok) console.log(`${populated.error.code}: ${populated.error.message}`);

// 3. Create a new data document. Nodes here use the Rune IDs from the file (taskList is 2).
const taskList = schema.value.document.runeSet.runes.find((rune) => rune.name === "taskList");
const created = tryInstantiateDataDocument(schema.value, [
    { rune: taskList.id, stave: "home", name: "Home repairs" },
]);
if (!created.ok) throw created.error;
writeFileSync("home.rtj", JSON.stringify(created.value.toRTJ(), null, 2));

const reopened = tryParsePortableRuneTree(readFileSync("home.rtj"));
console.log(`Reopened home.rtj: ${reopened.value.getBranch("/home").unwrap().getKey("name").unwrap()}`);
```

Output:

```text
Schema nodes: 0
data_structure: [runetree] schema.data.nonempty
Reopened home.rtj: Home repairs
```

Next: [RTJ file format](rtj-format.md) · [Authoring RuneSets](../runesets/runesets.md) · [Limits](../reference/limits.md) · [Troubleshooting](../guides/troubleshooting.md) · [Documentation index](../README.md).
