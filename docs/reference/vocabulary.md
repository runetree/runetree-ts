---
title: Vocabulary
description: Runes, nodes, fields, values, branches, and their API representations.
section: reference
keywords: [vocabulary, Rune, RuneSet, node, field, value, branch, stave, dictionary]
---

# Vocabulary

The [introduction](../../README.md#core-concepts) defines Rune in full. Throughout the guides, **Rune** names the structural definition; **node** names an actual element governed by it. A RuneSet describes the document schema, while a RuneTree contains the live nodes.

| Term | Meaning | Example or API association |
| --- | --- | --- |
| **RuneSet** | The document schema, containing Runes and shared field definitions. | `RuneSet`, `RuneSetJD` |
| **Rune** | A structural definition governing nodes. It declares fields, valid values, permitted relationships, and occurrence rules. | The `task` Rune; `Rune`, `RuneJD` |
| **Node** | An actual tree element governed by a Rune. | A task node titled “Buy groceries”; `RuneData`, `IRuneData` |
| **Field** | A definition of a named value and its validation rules, shared within a RuneSet. | The `done` field has type `bool` and may be required. |
| **Field value** | The actual value held by a node for a declared field. | A task node's `done` value is `false`. |
| **Stave** | A node's key among its siblings. | `weekend`, or `rtIdx0` under an indexed parent |
| **Branch** | A node together with its descendants, if any. | Branch APIs address its head node; roots can also head branches. |
| **Stored node / node JSON** | A node's serialized representation, with optional child representations in `branches`. | `RuneDataJD`; `node.toRTJ(true)` includes descendants. |
| **Dictionary** | A string-keyed field value containing primitive members. | `obj-str`; represented in TypeScript as `Record<string, string>` |
| **RuneTree** | The live, validated document tree. | `RuneTree`; `RuneTreeJD` is its document JSON representation. |
| **RTJ** | The portable JSON format carrying a RuneSet and stored nodes. | A `.rtj` file |

## Definitions and actual data

The `task` Rune declares the fields and structural rules that task nodes must satisfy. The `weekend` task-list node may contain several task nodes. Those nodes have their own values, staves, and positions while sharing the task Rune's rules.

Placement permissions are links between Runes in the schema. Parent/child relationships are links between actual nodes in the document tree. A Rune's `childKeys` governs the keys of a node's children; its counts govern how often nodes governed by that Rune may occur under each eligible parent.

“Node governed by a Rune” describes this relationship without implying that the node is a JavaScript instance of the `Rune` class. `RuneData` is the live node class. JSON export and reload produce data representations and new live objects, respectively.

## Exact names in the API and specification

Some existing technical names use `Record` or `record`, including `JDRecord`, `RuneRecordData`, the `recordInfo` JSON Schema definition, `*_RECORD` constants, and `record.*` error IDs. TypeScript's `Record<string, T>` describes dictionary values; it is not the definition of a Rune.

The RTJ specification and some error messages use “record” for a stored node. In these guides, **node** refers to that same data element. Generated TypeScript annotations may also use the older term.

For capability names, terms such as detachment and re-indexing, and the editor operation vocabulary shared by every RuneTree library, see the informative [RTJ v1 terms and capabilities](https://github.com/runetree/public-schemas/blob/main/docs/rtj-v1-terms-and-capabilities.md) page in public-schemas.

[Model a document](../guides/modeling.md) · [Runes and structural rules](../runesets/runes.md) · [Field types](../runesets/fields.md) · [Documentation index](../README.md).
