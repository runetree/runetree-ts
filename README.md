# RuneTree

[![npm (beta)](https://img.shields.io/npm/v/runetree/beta?label=npm%40beta)](https://www.npmjs.com/package/runetree)
[![License](https://img.shields.io/npm/l/runetree)](LICENSE)
[![Node.js](https://img.shields.io/node/v/runetree)](docs/reference/runtimes.md)
[![Types](https://img.shields.io/npm/types/runetree)](https://www.npmjs.com/package/runetree)
[![Runtime dependencies: 0](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen)](package.json)
[![Status: beta](https://img.shields.io/badge/status-beta-yellow)](#project-status--license)

**Portable JSON documents (`.rtj`) that describe and validate themselves for TypeScript and JavaScript.**

RuneTree is a TypeScript and JavaScript library for building shareable, editable data. Define your data’s fields and relationships, then work with a live tree that validates changes as you make them. Save the data and its schema together in a human-readable `.rtj` file, ready to share and reopen.

Your application gives the data meaning and behavior. RuneTree keeps it consistent as you create, edit, save, and load it—with zero runtime dependencies.

---

## When to use RuneTree (and when not to)

Boundary validators like Zod, Valibot, TypeBox, and Ajv check data at selected points. RuneTree manages **living document trees** whose fields, parent/child placement, ordering, and counts stay valid through its editing APIs and across transactions, saves, and reloads.

**Great fit**

- **Local-first editors.** Build scene or layout tools where users add, move, and edit objects. Validate their fields and placement as they work, subscribe to changes, and save portable files they can reopen later.
- **Project files and workspaces.** Organize resources, tasks, and related data in a shared hierarchy. Define which objects belong together and keep those relationships consistent as the project changes.
- **Structured authoring tools.** Create outlines, catalogs, or dialogue trees with different fields and nesting rules for each kind of content. Let users modify and share that content while preserving its defined structure.
- **Application-defined behavior.** Author game content, communication flows, or action sequences as data that another application interprets. Keep the definitions editable and portable, with execution handled by the consuming application.
- **Shareable settings and presets.** Exchange configurations between users, tools, browsers, and servers. Carry the schema alongside the values so each application can validate the data it receives and modifies.
- **User-provided structured files.** Open uploaded or shared files with byte, depth, and value budgets, duplicate-key detection, and verification against your application's trusted schema (`expect`). Validation rules do not execute user-supplied regular expressions.

**Not a fit**
- **Request/response or form payload validation** where you only validate a message once—use Zod, Valibot, TypeBox, or Ajv. While RuneTree can provide these functions, its tree-management features are unnecessary for simple boundary validation.
- **Applications needing unrestricted JSON**, full JSON Schema validation, or automatic cross-node reference enforcement. RuneTree supports a more restricted data model than JSON, and does not fully support all JSON Schema features.
- **Large tabular or database workloads** exceeding RuneTree's explicit bounds (63 Runes, 126 distinct fields, 45,000 default / 75,000 ceiling nodes—see [Limits](docs/reference/limits.md)). RuneTree manages bounded in-memory data trees and portable files; it does not provide database storage or querying.

See [Overview and library comparison](docs/guides/overview.md) for a side-by-side matrix against Zod, Valibot, TypeBox, and Ajv plus all deliberate exclusions.

---

## Core concepts

A **Rune** defines the shape and structural rules for nodes in a RuneTree: their fields, valid values, permitted relationships, and how they may occur within the document.

- **RuneSet:** the document schema, containing Runes and shared field definitions.
- **Node:** an actual element of a RuneTree, governed by a Rune. Root nodes live in `data`; child nodes live in a parent's `branches`.
- **Field:** a definition of a named value, its type, and its validation rules. Runes reference shared fields from the RuneSet.
- **Field value:** the actual value held by a node for a declared field.
- **Stave:** a node's key among its siblings—either a named identifier (`weekend`) or an indexed position key (`rtIdx0`, `rtIdx1`, …).
- **Branch:** a node together with its descendants. Branch APIs address the node at the head of that branch, including a root node.
- **RuneTree:** the live, validated document tree; an `.rtj` file carries the schema and stored nodes as UTF-8 JSON.

See [Model a document](docs/guides/modeling.md) for the schema/node diagram and a practical design method, or the [vocabulary reference](docs/reference/vocabulary.md) for terminology and API-name associations.

---

## Install and run

Requires **Node.js ≥22.13** (ESM or `require(esm)`). The quickstart targets `0.9.7`. Pin the exact version when reproducing this quickstart (see [installation policy](docs/releases/installation.md#installation-and-dist-tag-policy)):

```sh
mkdir runetree-first-run
cd runetree-first-run
npm init -y
npm install --save-exact runetree@0.9.7
```

An application's rules live in a **RuneSet**. Save this schema-only document as `taskRunes.rtj` (also in this repository as [examples/taskRunes.rtj](examples/taskRunes.rtj)). It defines two Runes: `taskList`, whose children are indexed, and `task`, which must sit inside a `taskList`:

```json
{
  "$id": "https://schemas.runetree.dev/rtj/v1/runetree-schema.json",
  "rtInfo": {"name": "taskRunes.rtj", "uniqId": "15016dcc-11dc-4f88-8e94-41572635e42e", "created": 1796832000000, "modified": 1796832000000},
  "runeSet": {
    "$id": "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
    "rtInfo": {"name": "taskRunes", "uniqId": "9264c09a-79d1-4746-9bfb-8b2702a1d545", "created": 1796832000000, "modified": 1796832000000},
    "fields": [
      {"id": 2, "key": "done", "type": "bool", "required": true},
      {"id": 3, "key": "name", "type": "str", "required": true, "constraint": {"minLength": 1, "maxLength": 64}},
      {"id": 4, "key": "title", "type": "str", "required": true, "constraint": {"minLength": 1, "maxLength": 64}}
    ],
    "runes": [
      {"id": 1, "name": "task", "parentIds": [2], "fields": [2, 4]},
      {"id": 2, "name": "taskList", "fields": [3], "childIds": [1], "childKeys": "indexed"}
    ]
  },
  "data": []
}
```

Save as `workspace.mjs` and run `node workspace.mjs`. It loads the schema, appends a task with `rtIdxN`, rejects an invalid write without mutating state, saves `workspace.rtj`, and reopens it against the application's trusted RuneSet:

```js
// workspace.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { tryInstantiateDataDocument, tryParsePortableRuneTree, tryParseSchemaDocument } from "runetree";

const schema = tryParseSchemaDocument(readFileSync("taskRunes.rtj")).unwrap();
const tree = tryInstantiateDataDocument(schema, []).unwrap();
tree.addBranch("/", { rune: "taskList", stave: "weekend", name: "Weekend chores" }).unwrap();
tree.addBranch("/weekend", {
  rune: "task", stave: "rtIdxN", title: "Buy groceries", done: false,
}).unwrap();

const task = tree.getBranch("/weekend/rtIdx0").unwrap();
if (Array.isArray(task)) throw new Error("Expected one task");
task.setKey("done", true).unwrap();
const rejected = task.setKey("done", "yes");
if (!rejected.ok) {
  console.log(`Rejected edit: ${rejected.error.context.rule}`);
}
console.log(`Task done: ${task.getKey("done").unwrap()}`);

writeFileSync("workspace.rtj", JSON.stringify(tree.toRTJ(), null, 2));
const reopened = tryParsePortableRuneTree(readFileSync("workspace.rtj"), {
  expect: schema.runeSet,
}).unwrap();
console.log(`Reopened roots: ${reopened.getRootStaves().join(", ")}`);
```

Output:

```text
Rejected edit: field.value.invalid
Task done: true
Reopened roots: weekend
```

Check `result.ok` when rejection is an expected outcome, or call `unwrap()` to throw on failure (see [API reference](docs/reference/api.md#results-and-construction)). Rejected edits leave the document intact, and passing `expect` ensures reopened files match your application's trusted rules rather than only the rules embedded in the file.

**Authoring RuneSets.** Write RuneSet JSON yourself as above, or declare it with typed literals ([`typedRuneSet`](docs/runesets/runesets.md#type-explicit-id-definitions)). For code-first shorthand (`defineRuneSet` with short field types, aliases and presets) use [`runetree-utils/builder`](https://github.com/runetree/runetree-ts-utils/blob/main/docs/builder.md).

Continue with the [Workspace tutorial](docs/guides/workspace-tutorial.md) or the [Browser integration guide](docs/guides/browser-integration.md).

---

## Key capabilities

- **Rich schemas with TypeScript inference:** Author RuneSet JSON or `typedRuneSet` literals (or code-first shorthand with `runetree-utils/builder`) across 26 built-in field types (`int32`, `uint32`, `safe-int`, `date`, `uuid`, `uuid-v7`, `hex`, `base64url`, `vec2`–`vec4`, `ary-*`, `obj-*`, and more), 14 deterministic constraints, 8 structural presets expressed as `minCount`/`maxCount`/`childKeys`, and Rune inheritance (`extendIds`; `extends` in the builder).
- **Customizable shapes, hierarchical or flat.** Define your own Runes and arrange them as flat root lists, nested trees, or a mix. Choose named or indexed children, typed arrays, dictionaries, and vectors. Along with composable Rune types with inheritance, it provides a large range of simple or complex options that you can suit to your application's structure.

- **Always-valid live editing & transactions:** Mutate nodes with `addBranch`, `updateBranch`, `moveBranch`, `renameBranch`, `reorderBranch`, and `deleteBranch`, group multi-step edits with synchronous `tree.manage((draft) => ...)` rollback, and observe committed batches via `tree.subscribe(...)`.
- **Hardened portable `.rtj` files:** Embed schema + data in one file (or `"data": []` for schema-only `.rtj` envelopes), enforce pre-parse byte/depth/value budgets before `JSON.parse`, reject duplicate keys and malformed UTF-8, and verify uploads against trusted rules with `expect` and `versionPolicy`.
- **Extensible and predictable:** Zero runtime dependencies, explicit schema and processing bounds, stable error rule IDs (`context.rule`, shipped as `runetree/error-rules.json`), and a maintained `runetree/extend` protocol for custom node subclasses, commit recorders, and snapshot restoration.

---

## Documentation

| Section | Topics |
| --- | --- |
| **Guides** | [Overview & comparison](docs/guides/overview.md) · [Workspace tutorial](docs/guides/workspace-tutorial.md) · [Browser integration](docs/guides/browser-integration.md) · [Troubleshooting](docs/guides/troubleshooting.md) |
| **RuneSets** | [Authoring RuneSets](docs/runesets/runesets.md) · [Runes & structures](docs/runesets/runes.md) · [Fields & constraints](docs/runesets/fields.md) |
| **Trees & RTJ** | [Editing trees](docs/trees/editing.md) · [Saving, loading & trust](docs/trees/persistence.md) · [RTJ file format](docs/trees/rtj-format.md) · [Extending RuneTree](docs/trees/extending.md) |
| **Reference** | [API reference](docs/reference/api.md) · [Hard limits](docs/reference/limits.md) · [Error rules](docs/reference/errors.md) · [Performance](docs/reference/performance.md) · [Compatibility](docs/reference/compatibility.md) |
| **Releases** | [Installation](docs/releases/installation.md) · [Support policy](docs/reference/compatibility.md) · [Supported runtimes](docs/reference/runtimes.md) · [0.9.7 evidence](docs/reference/evidence.md) |

Full index: [docs/README.md](docs/README.md). Shipped `.rtj` sample fixtures: [projectWorkspace.rtj](examples/projectWorkspace.rtj), [indexedReadingQueue.rtj](examples/indexedReadingQueue.rtj), and [runeStructures.rtj](examples/runeStructures.rtj) ([repository sample index](examples/sample-data.md)).

---

## Ecosystem

- **[runetree-utils](https://github.com/runetree/runetree-ts-utils)** (`npm install runetree-utils`, released in lockstep with core: install the same version): optional tree-shakable helpers built on core—the code-first `defineRuneSet` builder (`runetree-utils/builder`), placeholder data generation, TypeScript codegen, search, field filters, RuneSet inference from JSON, JSON Schema import/export, React bindings, and human-readable error formatting.
- **[public-schemas](https://github.com/runetree/public-schemas)**: the active RTJ v1 specification, the JSON Schema resources for `schemas.runetree.dev`, and the RTJ conformance fixtures and suite.

---

## Project status & license

> **First supported beta: `0.9.7`.** These guides support `runetree@0.9.7` and the frozen **RTJ v1 contract `rtj-v1-2026-12-12`**. Earlier packages and contract revisions are unsupported. No changes to the current core API or contract are planned until further notice. See [Installation and package versions](docs/releases/installation.md) for package selection and [0.9.7 evidence](docs/reference/evidence.md) for recorded checks.


Licensed under **Apache-2.0**. See [LICENSE](LICENSE).
