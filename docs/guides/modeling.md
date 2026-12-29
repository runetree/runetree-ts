---
title: Model a document
description: Turn domain requirements into RuneSets, choose fields and child nodes, place counts, and retain trusted definitions.
section: guides
keywords: [modeling, methodology, schema, fields, branches, identity, placement, counts]
---

# Model a document

Start with the nodes people edit and the relationships that must remain true. A RuneSet contains the Runes and shared field definitions that form the document schema. Runes govern the nodes in the document. The schema is a graph of permissions and inheritance; the document is an ordered tree of actual nodes. See the [vocabulary reference](../reference/vocabulary.md) for the full term mapping.

Consider the [workspace tutorial](workspace-tutorial.md) (continuing from the [quickstart](../../README.md#install-and-run)): one task-list node named `weekend` contains two `task` nodes. Both task nodes are governed by the task Rune and use the same field definitions.

```mermaid
flowchart LR
  subgraph Schema["RuneSet: definitions"]
    L["taskList: ID 2, fields: name, indexed children"] -->|"childIds: [1]"| T["task: ID 1, fields: title and done"]
    T -->|"parentIds: [2]"| L
  end
  subgraph Document["RuneTree: nodes"]
    W["data[0]: weekend / rune 2"] --> A["branches[0]: rtIdx0 / rune 1"]
    W --> B["branches[1]: rtIdx1 / rune 1"]
  end
```

`childIds` declares permitted child Runes; `branches` stores actual child nodes. A stave is a node's key among siblings. `/weekend/rtIdx0` is a location, not a permanent identity. Moving or reordering indexed children changes their staves and paths. An application ID field can remain stable, while a retained live node keeps its JavaScript identity through moves. Export and reload create new runtime objects.

## Choose fields and nodes

| Requirement | Model it with | Reason |
| --- | --- | --- |
| One title or completion flag | `str` or `bool` field | One value belongs to the node. |
| A small collection of unconstrained labels | `ary-str` field | Compact primitive collection. |
| Each label needs its own length limit or metadata | Child nodes with a constrained field | Collection fields do not support arbitrary member constraints. |
| A nested object with several named values | Child node | Fields do not contain arbitrary nested objects. |
| Children whose order matters | Parent `childKeys: "indexed"` | One contiguous sequence across permitted child types. |
| Named sections addressed by a key | Parent `childKeys: "named"` | Keys remain independent of sibling order. |

A field key has one definition across the entire RuneSet. If two Runes both declare `title`, they share its type, required status, and constraints. Use distinct keys when those rules differ. A field's `required` flag controls presence; a `const` or a positive minimum does not insert a value.

## State placement on both sides

If a list permits tasks, its definition has `childIds: [1]`. Task ID 1 must also permit that list with `parentIds: [2]`. Either permission alone is insufficient. Omitting `parentIds` means root-only placement.

```js
// Fragments from a canonical RuneSet's runes array:
{id: 1, name: "task", parentIds: [2], fields: [2, 4]}
{id: 2, name: "taskList", childIds: [1], childKeys: "indexed", fields: [3]}
```

The optional builder uses names and aliases such as `parents`, `branches`, and `extends`. Those conveniences compile to `parentIds`, `childIds`, and `extendIds`; stored RuneSet JSON uses the canonical names.

## Put counts on the type being counted

`task.minCount: 1` requires a task in each existing eligible list. `taskList.minCount: 1` requires a list at every eligible placement, including the document root if root-placeable. Requiring a list does not make its contents nonempty. A required descendant does not force an optional ancestor to exist.

A common mistake is setting `taskList.maxCount: 5` to limit tasks. That limits the number of list containers per eligible parent. Set `task.maxCount: 5` to limit tasks in each list. `maxCount: 0` means unlimited; `childKeys` belongs to the parent whose children it indexes.

Required roots need complete initial nodes. Keep schema-only documents as `data: []`, load them with the schema-only API, then instantiate complete valid data. When adding a parent that requires children, provide its complete subtree in one add; do not assume a transaction permits an invalid empty parent as an intermediate step. See the [required-subtree example](../trees/editing.md#required-subtrees-and-transactions).

## Share definitions deliberately

Inheritance shares fields and props. It does not share placement permissions, counts, indexing, or metadata tracking. Declare those locally. Cycles and repeated ancestry, including diamonds, are rejected. Use an explicit shared base only when the derived types truly share the same field definitions; independent Runes can simply reference the same field IDs.

Choose explicit IDs when retaining application schemas. The [builder's ID assignment](https://github.com/runetree/runetree-ts-utils/blob/main/docs/builder.md#how-ids-are-assigned) sorts names, so adding an earlier name can shift IDs. Retain the exported definition rather than rebuilding a saved schema from an edited declaration.

## Retain the trusted rules

Save the reviewed RuneSet or a schema-only `.rtj` with your application. Load external files using the original bytes, budgets, and that trusted definition as `expect`. Embedded rules describe a file; they do not prove that it belongs to your application's schema. Permissions, external references, business rules, and explicit conversion between application-owned schemas remain application responsibilities.

Next: [Authoring RuneSets](../runesets/runesets.md) · [Editing trees](../trees/editing.md) · [Persistence](../trees/persistence.md) · [Documentation index](../README.md).
