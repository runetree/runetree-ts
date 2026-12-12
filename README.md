# RuneTree

[![npm (beta)](https://img.shields.io/npm/v/runetree/beta?label=npm%40beta)](https://www.npmjs.com/package/runetree)
[![License](https://img.shields.io/npm/l/runetree)](LICENSE)
[![Node.js](https://img.shields.io/node/v/runetree)](docs/releases/runtime-support.md)
[![Types](https://img.shields.io/npm/types/runetree)](https://www.npmjs.com/package/runetree)
[![Runtime dependencies: 0](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen)](package.json)
[![Status: beta](https://img.shields.io/badge/status-beta-yellow)](#project-status--license)

**Portable JSON documents (`.rtj`) that describe and validate themselves for TypeScript and JavaScript.**

RuneTree pairs a human-readable, self-describing JSON file format with a live, continuously validated tree runtime—with **zero runtime dependencies**. Define your document schema once, mutate records safely in memory with atomic rollback, and save or reopen `.rtj` files that carry their rules alongside their data.

> **API beta (`0.9.6`, npm `beta` and `latest`):** TypeScript APIs may still change before 1.0, with migration steps in the CHANGELOG, while the **RTJ v1 file contract** is frozen as `rtj-v1-2026-12-12` (adopted candidate `rtj-v1-2026-12-10`). See [Publishing](docs/releases/publishing.md) for install pinning and [Migration notes](docs/releases/migration.md) for the changes in each release (including the builder's move to `runetree-utils/builder` in `0.9.5-beta.2`).

---

## When to use RuneTree (and when not to)

Boundary validators like Zod, Valibot, TypeBox, and Ajv check payloads once at import or export. RuneTree manages **living document trees** whose fields, parent/child placement, ordering, and counts stay valid across every in-memory edit, transaction, save, and reload.

**Great fit**
- **Local-first editors and workspaces** (scene/layout editors, project files, outlines, structured authoring tools) that need live structural validation, change subscriptions, and portable save/reopen files.
- **Shareable settings, presets, and project configurations** passed between browser and server or across users.
- **Untrusted user-uploaded structured files** requiring pre-parse byte/depth/value budgets, duplicate-key rejection, no user-supplied regex, and trusted-schema verification (`expect`).

**Not a fit**
- **Request/response or form payload validation** where you only validate a message once—use Zod, Valibot, TypeBox, or Ajv.
- **Full JSON Schema features** (`pattern`, `oneOf`, arbitrary nested object fields, `null` values, or automatic cross-record foreign keys).
- **Large tabular or database workloads** exceeding RuneTree's explicit bounds (63 rune types, 126 distinct fields, 45,000 default / 75,000 ceiling records—see [Limits](docs/reference/limits.md)).

See [Overview and library comparison](docs/guides/overview.md) for a side-by-side matrix against Zod, Valibot, TypeBox, and Ajv plus all deliberate exclusions.

---

## Core concepts

- **RuneSet:** the schema declaring your record types (runes), their fields, and where each type may appear.
- **Rune:** a record type (such as `taskList` or `task`) with field definitions, allowed parents/children, cardinality (`minCount`/`maxCount`), and named or indexed child keys.
- **Record (branch):** one live instance of a rune. Root records live in `data`; nested records live in a parent's `branches`.
- **Stave:** a record's key under its parent—either a named identifier (`weekend`) or, inside an indexed container, a contiguous position key (`rtIdx0`, `rtIdx1`, …).
- **RuneTree:** the live, validated in-memory document tree; an `.rtj` file is its portable UTF-8 JSON representation.

---

## Install and run

Requires **Node.js ≥22.13** (ESM or `require(esm)`). The quickstart targets `0.9.6`. Pin the exact version when reproducing this quickstart (see [installation policy](docs/releases/publishing.md#installation-and-dist-tag-policy)):

```sh
mkdir runetree-first-run
cd runetree-first-run
npm init -y
npm install --save-exact runetree@0.9.6
```

An application's rules live in a **RuneSet**. Save this schema-only document as `taskRunes.rtj` (also in this repository as [examples/taskRunes.rtj](examples/taskRunes.rtj)). It defines two runes: `taskList`, whose children are indexed, and `task`, which must sit inside a `taskList`:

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

- **Rich schemas with TypeScript inference:** Author RuneSet JSON or `typedRuneSet` literals (or code-first shorthand with `runetree-utils/builder`) across 26 built-in field types (`int32`, `uint32`, `safe-int`, `date`, `uuid`, `uuid-v7`, `hex`, `base64url`, `vec2`–`vec4`, `ary-*`, `obj-*`, and more), 14 deterministic constraints, 8 structural presets (`req`, `single`, `list`, …), custom `minCount`/`maxCount`, and rune inheritance (`extends`).
- **Customizable shapes, hierarchical or flat.** Define your own record types and arrange them as flat root lists, nested trees, or a mix. Choose named or indexed children, typed array, record and vector fields, and composable rune types with inheritance, so a RuneSet can be as small, large, simple or complex as your application needs.

- **Always-valid live editing & transactions:** Mutate records with `addBranch`, `updateBranch`, `moveBranch`, `renameBranch`, `reorderBranch`, and `deleteBranch`, group multi-step edits with synchronous `tree.manage((draft) => ...)` rollback, and observe committed batches via `tree.subscribe(...)`.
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
| **Releases** | [Publishing](docs/releases/publishing.md) · [Migration notes](docs/releases/migration.md) · [Supported runtimes](docs/releases/runtime-support.md) · [Qualification](docs/releases/qualification.md) |

Full index: [docs/README.md](docs/README.md). Shipped `.rtj` sample fixtures: [projectWorkspace.rtj](examples/projectWorkspace.rtj), [indexedReadingQueue.rtj](examples/indexedReadingQueue.rtj), and [runeStructures.rtj](examples/runeStructures.rtj) ([repository sample index](examples/sample-data.md)).

---

## Ecosystem

- **[runetree-utils](https://github.com/runetree/runetree-ts-utils)** (`npm install runetree-utils`, released in lockstep with core: install the same version): optional tree-shakable helpers built on core—the code-first `defineRuneSet` builder (`runetree-utils/builder`), placeholder data generation, TypeScript codegen, search, field filters, RuneSet inference from JSON, JSON Schema import/export, React bindings, and human-readable error formatting.
- **[public-schemas](https://github.com/runetree/public-schemas)**: the active RTJ v1 specification, the JSON Schema resources for `schemas.runetree.dev`, and the RTJ conformance fixtures and suite.

---

## Project status & license

`runetree` `0.9.6` is the current API beta, published under the npm `beta` tag, which `latest` follows; the initial public release `0.9.4-alpha.1` remains on `alpha`. From `0.9.6`, beta releases use plain version numbers: the beta status is the `beta` tag and the 0.x major version, not a version suffix. See [Publishing](docs/releases/publishing.md) for dated registry observations and the tag policy. The **RTJ v1 file contract** is frozen as `rtj-v1-2026-12-12` (adopted candidate `rtj-v1-2026-12-10`) in [public-schemas](https://github.com/runetree/public-schemas/blob/main/spec/rtj/v1/specification.md) independently of the TypeScript API; its freeze record pins the `0.9.5-beta.2` archive it assessed. That evidence and scoped TypeScript checks do not establish independent cross-language interoperability—see [Compatibility](docs/reference/compatibility.md#portability-and-qualified-implementations) and [Qualification](docs/releases/qualification.md).

Licensed under **Apache-2.0**. See [LICENSE](LICENSE).
