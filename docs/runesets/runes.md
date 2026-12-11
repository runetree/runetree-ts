---
title: Runes and structural rules
description: Structural cardinality presets, rule shorthands, custom minCount/maxCount ranges, named vs. indexed child keys, nested lists, and rune inheritance.
section: runesets
keywords: [rune, structure, preset, rule, minCount, maxCount, childKeys, indexed, named, extends, cardinality]
---

# Runes and structural rules

Each **Rune** defines a record type: which fields it carries, which parents may hold it (`parents` / `mustBeInside`), which child runes it may contain (`branches` / `canContain`), and three independent structural properties (`minCount`, `maxCount`, `childKeys`).

## The eight structural presets

Omitted values resolve to `minCount = 0`, `maxCount = 0` (unlimited), and `childKeys = "named"`—the default **Rune**.

| Common name | minCount | maxCount | childKeys |
|---|---|---|---|
| Rune | 0 | 0 | named |
| Required Rune | 1 | 0 | named |
| Single Rune | 0 | 1 | named |
| Required Single Rune | 1 | 1 | named |
| List Rune | 0 | 0 | indexed |
| Required List Rune | 1 | 0 | indexed |
| Single List Rune | 0 | 1 | indexed |
| Required Single List Rune | 1 | 1 | indexed |

These common names are documentation and UI presets; runtime definitions and portable exports store only `minCount`, `maxCount`, and `childKeys` (omitting defaults).

### Presets, purpose and the builder `rule` shorthand

RuneSet JSON spells each preset out with `minCount`, `maxCount` and `childKeys`. The code-first builder in [`runetree-utils/builder`](https://github.com/runetree/runetree-ts-utils/blob/main/docs/builder.md) also accepts `rule`, a shorthand for one of the seven non-default presets:

| Common name | `rule` value | Purpose | Example |
| --- | --- | --- | --- |
| **Rune** | Omit `rule` | Zero or more instances per parent, each with named children (default). | A Project may contain any number of Memo records, including none. |
| **Required Rune** | `"req"` | At least one instance per parent; unlimited maximum; named children. | Every Project must contain at least one Task. |
| **Single Rune** | `"single"` | Optional instance, at most one per parent; named children. | A Project may have one Settings record or none. |
| **Required Single Rune** | `"req_single"` | Exactly one instance per parent; named children. | Every Project must have exactly one Summary record. |
| **List Rune** | `"list"` | Zero or more list containers per parent; each container indexes its children. | A Project may have several named ReadingQueue containers holding indexed Entries. |
| **Required List Rune** | `"req_list"` | At least one list container per parent; each container indexes its children. | Every Project must have at least one Workflow container holding indexed Steps. |
| **Single List Rune** | `"single_list"` | At most one optional list container per parent; container indexes its children. | A Project may have one ReadingQueue containing indexed Entries, or none. |
| **Required Single List Rune** | `"req_single_list"` | Exactly one list container per parent; container indexes its children. | Every Project must have exactly one Agenda container holding indexed AgendaItems. |

In the builder, matching explicit `minCount`/`maxCount`/`childKeys` values may accompany `rule`, but conflicting values are rejected rather than silently overriding the preset (for example, `rule: "req"` with `minCount: 2` fails). Unknown shorthands are rejected, and RuneSet JSON does not accept `rule`.

These two builder declarations have the same structural meaning; RuneSet JSON uses the properties of the second:

```ts
{ summary: { rule: "req_single" } }

{ summary: { minCount: 1, maxCount: 1, childKeys: "named" } }
```

## Scope and semantics

- **`minCount`:** Minimum occurrences of this rune under each eligible parent (including eligible document-root placements). Default `0`.
- **`maxCount`:** Maximum occurrences per eligible parent; `0` means unlimited. **Single** means at most one *per parent*, not one globally.
- **`childKeys`:** Controls this rune's *direct children's* keys (`"named"` or `"indexed"`). A record's own key is governed by its parent. A **Single List Rune** caps the number of list containers at one per parent, while that container may hold many indexed entries.
- **Required descendants do not force optional ancestors:** Setting `minCount: 1` on a child rune makes every *existing* parent contain at least one child; it does not force an optional parent to exist. Requiring a list container alone does not require it to be nonempty.
- **Required roots need complete initial data:** A RuneSet-only constructor `new RuneTree(rules)` cannot create an empty tree if a root rune has `minCount > 0`. Supply complete initial records or use [schema-only documents](../trees/persistence.md#schema-only-documents).

## Custom count ranges

Both `minCount` and `maxCount` are `uint32` integers. Negative, fractional, null, boolean, nonfinite, and out-of-range values are rejected, and any nonzero `maxCount` must be at least `minCount`.

Use explicit properties for ranges outside the eight presets:

- `minCount: 2, maxCount: 5` — two through five instances per parent
- `minCount: 3, maxCount: 3` — exactly three instances per parent
- `minCount: 2` (`maxCount` omitted / `0`) — at least two instances per parent

Legacy rune-level `required` / `repeatable` properties are obsolete and rejected (field-level `required` is unchanged). Initial forests, live edits, and atomic restorations all enforce count bounds; ordinary edits cannot leave a parent below a minimum or above a finite maximum.

## Indexed children and nested lists

An indexed rune (`childKeys: "indexed"`) must declare **one or more permitted child rune types**. All direct children share one contiguous `rtIdx0`, `rtIdx1`, … sequence regardless of child rune type, while each child keeps its own rune ID, fields, and independent `minCount`/`maxCount` checks. This is a union of allowed types with no positional/tuple rules.

```ts
import { createInfoJD, RUNE_SET_SCHEMA, tryCreateRuneSet } from "runetree";

const schema = tryCreateRuneSet({
  $id: RUNE_SET_SCHEMA, rtInfo: createInfoJD("boards"), fields: [],
  runes: [
    { id: 1, name: "board", childIds: [3], minCount: 1, maxCount: 1, childKeys: "indexed" },
    { id: 2, name: "cell", parentIds: [3], minCount: 1 },
    { id: 3, name: "row", parentIds: [1], childIds: [2], minCount: 1, childKeys: "indexed" },
  ],
}).unwrap();
```

This requires exactly one `board` at the document root, at least one indexed `row` inside `board`, and at least one indexed `cell` inside each `row`. Setting `row.minCount` to `0` allows an empty `board`; setting `cell.minCount` to `0` allows empty existing `row` records.

For live appending with `rtIdxN`, renumbering on structural edits, and numeric path lookup, see [Editing trees](../trees/editing.md#indexed-children-and-rtidxn).

The packaged examples illustrate these patterns:
- [runeStructures.rtj](../../examples/runeStructures.rtj) — all eight presets plus the nested Board/Row/Cell hierarchy
- [projectWorkspace.rtj](../../examples/projectWorkspace.rtj) — named Rune, Required Rune, Single Rune, and Required Single Rune placements
- [indexedReadingQueue.rtj](../../examples/indexedReadingQueue.rtj) — List Rune indexing with concrete `rtIdx` staves

## Inheritance and cycle validation

Runes inherit fields and props through canonical `extendIds` (the builder accepts `extends: ["baseRune"]`), up to 8 direct bases and inheritance depth 8; see [Limits](../reference/limits.md#1-runeset-schema-limits):

- **Structural properties are never inherited.** `minCount`, `maxCount`, and `childKeys` are always local to each rune; omission resolves to defaults rather than base values.
- **Placement and metadata tracking are local too.** Declare `parentIds`, `childIds` and `dataInfo` on each rune; they are not inherited.
- **Inheritance cycles and diamonds are rejected, not ignored.** If B and C both extend A, D cannot extend both B and C because A would appear twice in D's ancestry. A direct base plus an indirect path to that same base is also rejected, even on unused runes or empty ancestors. Independent bases with no repeated ancestor remain valid.
- **Props resolve by base ID.** Bases are merged in ascending ID order, later bases override earlier collisions, and the rune's own props override inherited props. Reordering `extendIds` does not change precedence.
- **Counts apply per concrete rune ID.** A derived rune does not satisfy `minCount` for a different base rune ID.
- **Mandatory-child cycles are rejected at RuneSet load time.** Any cycle where every edge has `minCount > 0` is rejected, even if unused. Recursive structures remain valid whenever at least one edge in the cycle is optional (`minCount: 0`).

Canonical RTJ exports omit `minCount: 0`, `maxCount: 0`, and `childKeys: "named"`; explicit defaults and omission are semantically identical. See [RTJ format](../trees/rtj-format.md) for wire representation and schema IDs.

## Written records, staves and compact metadata

A Rune is a definition; a written record stores its numeric `rune` ID and its `stave` key. Enabling `dataInfo: true` on the Rune means every stored record of that rune carries `rtInfo`: portable readers reject a record without it, and exports always include it. Editing APIs (constructors, `addBranch`, `updateBranch`) generate it when it is absent or when the all-zero identity is supplied; see [Record metadata on edits](../trees/editing.md#record-metadata-on-edits). Its `name` equals the record's stave, and its `uniqId` is exactly **22 unpadded Base64url characters encoding a complete UUIDv4**. It is compact encoding, not truncation; a hyphenated 36-character UUID is not valid record metadata. Document and RuneSet metadata use the hyphenated form. To construct record metadata manually, use `createInfoJD(stave, true)`; the default `false` creates document/RuneSet metadata.

Staves must be unique among siblings. Metadata `uniqId` identities should be distinct across the document, its RuneSet and tracked records, but TypeScript does not scan for or reject duplicate metadata IDs on load. Applications needing that guarantee must check it themselves. The same 128-bit identity can have compact and hyphenated encodings, so comparisons should use decoded identity bits. See [RTJ metadata](../trees/rtj-format.md#document-and-record-rtinfo) and [reserved names by role](../reference/limits.md#3-names-keys-and-metadata).

Next: [Fields and constraints](fields.md) · [Editing trees](../trees/editing.md) · [Limits](../reference/limits.md) · [Documentation index](../README.md).
