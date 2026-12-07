# Rune rule matrix

Each common name represents a combination of three independent structural properties. The quick value is the optional `rule` shorthand accepted by `defineRuneSet`.

| Common name | Quick value | Purpose | Example |
| --- | --- | --- | --- |
| **Rune** | Omit `rule` | Allow zero or more instances per parent, each with named children. This is default behavior. | A Project may contain any number of Memo records, including none. |
| **Required Rune** | `"req"` | Require at least one instance per parent; allow additional instances. Each instance uses named children. | Every Project must contain at least one Task. |
| **Single Rune** | `"single"` | Allow an optional instance, with at most one per parent. Its children use named keys. | A Project may have one Settings record or none. |
| **Required Single Rune** | `"req_single"` | Require exactly one instance per parent. Its children use named keys. | Every Project must have exactly one Summary record. |
| **List Rune** | `"list"` | Allow zero or more list containers per parent. Each container indexes its children. | A Project may have several named ReadingQueue containers, each holding indexed Entry records. |
| **Required List Rune** | `"req_list"` | Require at least one list container per parent; allow additional containers. Each indexes its children. | Every Project must have at least one Workflow container, each holding indexed Step records. |
| **Single List Rune** | `"single_list"` | Allow one optional list container per parent. The container indexes its children. | A Project may have one ReadingQueue containing indexed Entries, or no queue. |
| **Required Single List Rune** | `"req_single_list"` | Require exactly one list container per parent. The container indexes its children. | Every Project must have exactly one Agenda container holding indexed AgendaItem records. |

## Structural values

| Common name | `minCount` | `maxCount` | `childKeys` |
|---|---|---|---|
| **Rune** | `0` | `0` | `"named"` |
| **Required Rune** | `1` | `0` | `"named"` |
| **Single Rune** | `0` | `1` | `"named"` |
| **Required Single Rune** | `1` | `1` | `"named"` |
| **List Rune** | `0` | `0` | `"indexed"` |
| **Required List Rune** | `1` | `0` | `"indexed"` |
| **Single List Rune** | `0` | `1` | `"indexed"` |
| **Required Single List Rune** | `1` | `1` | `"indexed"` |

## Reading the values

- `minCount` sets the minimum occurrences per eligible parent; default 0.
- `maxCount` sets the maximum occurrences per parent; default 0 means unlimited. **Single** means at most one per parent, not one globally.
- `childKeys` controls this Rune's direct children's keys. Its own key follows its parent's configuration. A **Single List Rune** can contain many entries; it limits the number of list containers.

These constraints belong globally to the Rune definition and apply under every eligible parent, including eligible document-root placements. They are local to the Rune and are not inherited from base Runes. A required descendant does not force an optional ancestor to exist.

## Quick and explicit declarations

These builder declarations have the same structural meaning:

```ts
{summary: {rule: "req_single"}}

{summary: {
  minCount: 1,
  maxCount: 1,
  childKeys: "named"
}}
```

Use `rule` only in `defineRuneSet` authoring. Runtime definitions expose the actual properties, and portable exports contain those properties with defaults omitted. The shorthand is never serialized. Matching explicit properties may accompany a shorthand; conflicting values are rejected. There is no quick value for default Rune behavior: omit `rule`.

## List contents and nested lists

Each indexed Rune declares one or more allowed child Rune types. Each type's minCount and maxCount independently constrain its occurrences in each container; all types share one contiguous index sequence. Requiring a list container alone does not make its contents nonempty.

```ts
import {defineRuneSet} from "runetree";

const schema = defineRuneSet("boards", [
  {board: {rule: "req_single_list", canContain: ["row"]}},
  {row: {rule: "req_list", mustBeInside: ["board"], canContain: ["cell"]}},
  {cell: {rule: "req", mustBeInside: ["row"]}}
]);
```

This requires exactly one Board at the document root, at least one indexed Row inside Board, and at least one indexed Cell inside each Row. Board indexes Rows; Row indexes Cells. Cell's own children would use named keys if any were permitted.

See [Rune structures](rune-structures.md) for the full behavior and [the all-eight example](../examples/runeStructures.rtj) for complete RTJ data.

Custom ranges such as minCount: 2 / maxCount: 5 use explicit properties. Counts must be uint32 integers; a nonzero maximum must be at least the minimum. Zero count defaults are omitted on export. Presets describe exact tuples, so rule: "req" with minCount: 2 conflicts.
