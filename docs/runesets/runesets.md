---
title: Authoring RuneSets
description: Define schemas as RuneSet JSON, typedRuneSet literals, or schema .rtj files; understand presence and bounds, TypeScript inference, stable IDs, and schema evolution.
section: runesets
keywords: [runeset, typedRuneSet, tryCreateRuneSet, tryParseSchemaDocument, inference, ids, schema evolution, version, runetree-utils/builder]
---

# Authoring RuneSets

A **RuneSet** is the schema for a RuneTree document: numbered fields, numbered runes, and the rules that connect them. Core accepts it in canonical RTJ v1 form. Choose an entry point based on where the definition lives and how you handle validation errors:

| API | Returns | Create a tree |
| --- | --- | --- |
| `tryCreateRuneSet(input)` | `Result<IRuneSet>` (returns failures instead of throwing) | Check `.ok`, then `new RuneTree(result.value)` |
| `tryParsePortableRuneSet(bytes)` / `tryCreatePortableRuneSet(json)` | `Result<IRuneSet>` from a strict standalone stored definition | Check `.ok`, then instantiate with complete initial data if roots are required |
| `typedRuneSet(literal)` | Validated, frozen RuneSet JSON with inferred literal types; throws | `new RuneTree(runes)` |
| `tryParseSchemaDocument(bytes)` / `tryLoadSchemaDocument(json)` | `Result<SchemaDocument>` from a schema-only `.rtj` file (`"data": []`) | `tryInstantiateDataDocument(schema, data)` |

All of them validate definitions at runtime; compile-time inference does not replace runtime checks. For code-first shorthand instead of IDs, see [The code-first builder](#the-code-first-builder).

Use portable readers for interchange. They reject duplicate direct references and all-zero stored metadata identities, and the raw reader detects duplicate decoded JSON members before they can be lost. `tryCreateRuneSet` and `new RuneSet` retain trusted-construction conveniences: duplicate-reference normalization and replacing an all-zero metadata identity with generated metadata. A schema-only `.rtj` document remains the strict route when a definition is carried inside a document envelope.

## Define fields and placement

Save as `authoring.mjs` in the [first-run directory](../../README.md#install-and-run) and run `node authoring.mjs`.

```js
import { createInfoJD, RUNE_SET_SCHEMA, RuneTree, tryCreateRuneSet } from "runetree";

const checked = tryCreateRuneSet({
  $id: RUNE_SET_SCHEMA,
  rtInfo: createInfoJD("projectRules"),
  fields: [
    { id: 2, key: "done", type: "bool", required: true },
    { id: 3, key: "note", type: "str", constraint: { maxLength: 200 } },
    { id: 4, key: "priority", type: "int32", required: true, constraint: { minimum: 1, maximum: 3 } },
    { id: 5, key: "title", type: "str", required: true, constraint: { minLength: 1, maxLength: 64 } },
  ],
  runes: [
    { id: 1, name: "project", childIds: [2], fields: [5] },
    { id: 2, name: "task", parentIds: [1], fields: [2, 3, 4, 5] },
  ],
});
if (!checked.ok) throw checked.error;
const tree = new RuneTree(checked.value);
tree.addBranch("/", { rune: "project", stave: "launch", title: "Launch" }).unwrap();
tree.addBranch("/launch", {
  rune: "task", stave: "writeDocs", title: "Write docs", done: false, priority: 2,
}).unwrap();
console.log(tree.findAll("task").length); // 1
```

### Reading RuneSet JSON

- **IDs:** Field IDs start at 2 (0 and 1 are the reserved `rune` and `stave` fields). Rune IDs start at 1 (0 is the built-in document root). Records in files store the numeric rune ID in `rune`.
- **Shared field keys:** A field is defined once and listed by ID on every rune that uses it; `title` (ID 5) above belongs to both runes.
- **Presence:** An omitted `required` means `false`. Mark required fields explicitly.
- **No implicit bounds:** RuneSet JSON adds no length or count limits beyond the type's own range and the [hard limits](../reference/limits.md); declare the constraints you want.
- **Placement and structure:** A rune without `parentIds` may sit at the document root. Use `childIds`, `parentIds`, `extendIds`, and the structural properties `minCount`, `maxCount` and `childKeys` to shape the hierarchy. Required roots require complete valid initial data when constructing a tree. See [Runes and structures](runes.md) and [Fields and constraints](fields.md).

## Type explicit-ID definitions

Use `typedRuneSet` when you want explicit control over numeric rune and field IDs while keeping literal TypeScript inference.

Save as `typed-rules.mts`. Compile with `npx tsc --strict --skipLibCheck --module NodeNext --target ES2022 typed-rules.mts`, then run `node typed-rules.mjs` (install TypeScript in the consumer first: `npm install --save-dev --save-exact typescript@6.0.3`).

```ts
import { typedRuneSet, RuneTree, createInfoJD } from "runetree";

const runes = typedRuneSet({
  rtInfo: createInfoJD("typedNotes"),
  version: 1,
  fields: [{ id: 2, key: "title", type: "str", required: true }],
  runes: [{ id: 1, name: "note", fields: [2] }],
});
const tree = new RuneTree(runes);
tree.addBranch("/", { rune: "note", stave: "firstNote", title: "Hello" }).unwrap();
console.log(tree.getRootStaves().join(", ")); // firstNote
```

Preserve literals inline or with `as const` for inference. `ModelOfRuneSet` and the related exported model types describe explicit RuneSet models. Broad runtime inputs cannot provide the same literal inference. See [API reference](../reference/api.md) and [Migration notes](../releases/migration.md) for constructor-level type inference details.

## Keep IDs stable across revisions

Files store numeric IDs, so an ID must keep its meaning for as long as files using it exist:

- **Adding a rune or field:** Give it a new, unused ID. Renumbering existing runes changes what an older file's `"rune": 1` points to, and neither `expectMode: "enforce"` nor `versionPolicy` repairs shifted rune IDs.
- **Renumbering fields** (for example to keep them alphabetical) changes the rules an older file was saved against, so `expectMode: "exact"` reports a mismatch.
- **Explicit-ID definitions** (RuneSet JSON, schema `.rtj` files and `typedRuneSet`) keep exactly the IDs you assign.

## The code-first builder

`defineRuneSet`, the shorthand builder with short field types (`"str"`, `"bool"`), aliases (`branches`/`canContain`, `parents`/`mustBeInside`), `rule` presets and name-based references, is in [`runetree-utils/builder`](https://github.com/runetree/runetree-ts-utils/blob/main/docs/builder.md). It moved out of core in `0.9.5-beta.2` with no change in behavior; see [Migration notes](../releases/migration.md). It returns an ordinary core `RuneSet`. Its declarations differ from RuneSet JSON in three ways: fields are required unless marked `required: false`, string-like fields default to lengths 1–64 and collections to at most 64 entries, and IDs are assigned by sorted name, so adding or renaming a rune or field that sorts earlier shifts later IDs. Save its exported RuneSet (`toRTJ()`) as the retained definition.

## Retain definitions and evolve schemas

A document's RuneSet is fixed for that runtime tree. Treat an application-authored RuneSet as a versioned, retained artifact rather than rebuilding an old definition from edited declarations.

- **No live RuneSet replacement or automatic migration:** Authoring a revised RuneSet creates a separate schema definition. Accepting old revisions, selecting the right trusted definition when reopening a file, and explicitly converting records into a new tree are application responsibilities.
- **`runeSet.version` is application-owned:** It is independent of the npm package version and the RTJ format version. Changing `runeSet.version` or relaxing `versionPolicy` does not transform values or remap changed IDs.
- **Retain definitions externally or as schema-only `.rtj` envelopes:** Save the exported RuneSet alongside your application's schema registry and pass it as `expect` when reopening untrusted files.

This standalone example retains a schema-only envelope and reopens mixed indexed data against that saved, application-authored definition:

```js
import {
  createInfoJD, RUNE_SET_SCHEMA, RuneTree, tryLoadSchemaDocument, exportSchemaDocument,
  tryParsePortableRuneTree,
} from "runetree";

const authored = {
  $id: RUNE_SET_SCHEMA,
  rtInfo: createInfoJD("notes"),
  version: 1,
  fields: [
    { id: 2, key: "text", type: "str", required: true },
    { id: 3, key: "url", type: "str", required: true },
  ],
  runes: [
    { id: 1, name: "image", parentIds: [2], fields: [3] },
    { id: 2, name: "page", childIds: [1, 3], childKeys: "indexed" },
    { id: 3, name: "paragraph", parentIds: [2], fields: [2] },
  ],
};
const tree = new RuneTree(authored);
tree.addBranch("/", { rune: "page", stave: "home" }).unwrap();
tree.addBranch("/home", { rune: "paragraph", stave: "rtIdxN", text: "Hello" }).unwrap();
tree.addBranch("/home", { rune: "image", stave: "rtIdxN", url: "image.png" }).unwrap();

const saved = tree.toRTJ();
const schema = tryLoadSchemaDocument({ ...saved, data: [] }).unwrap();
const savedSchema = JSON.stringify(exportSchemaDocument(schema));
// Retain savedSchema with your application's schema revision registry.
const trustedDefinition = JSON.parse(savedSchema).runeSet;
const reopened = tryParsePortableRuneTree(
  new TextEncoder().encode(JSON.stringify(saved)),
  { expect: trustedDefinition },
).unwrap();
console.log(reopened.toRTJ().data[0].branches.map(child => child.stave).join(", "));
// rtIdx0, rtIdx1
```

Next: [Runes and structures](runes.md) · [Fields and constraints](fields.md) · [Loading and persistence](../trees/persistence.md) · [Documentation index](../README.md).
