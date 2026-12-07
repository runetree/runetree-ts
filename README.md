# RuneTree

[![npm (alpha)](https://img.shields.io/npm/v/runetree/alpha?label=npm%40alpha)](https://www.npmjs.com/package/runetree)
[![License](https://img.shields.io/npm/l/runetree)](LICENSE)
[![Node.js](https://img.shields.io/node/v/runetree)](docs/runtime-support.md)
[![Types](https://img.shields.io/npm/types/runetree)](https://www.npmjs.com/package/runetree)
[![Runtime dependencies: 0](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen)](package.json)
[![Status: alpha](https://img.shields.io/badge/status-alpha-orange)](#license--project-status)

**Portable JSON documents (`.rtj`) that describe and validate themselves for TypeScript and JavaScript.**

RuneTree combines a human-readable portable JSON file format with a live, continuously validated tree runtime—with **zero runtime dependencies**. Define your document rules once, edit records safely in memory, and save or reopen `.rtj` files that carry their schema alongside their data.

> **Initial API alpha (`0.9.4-alpha.1`)**: TypeScript APIs and builder defaults may change before 1.0. The **RTJ v1 file contract is frozen locally** as `rtj-v1-2026-12-07`, independently of the API. See the [v1 contract](https://github.com/runetree/public-schemas/blob/main/spec/rtj/v1/specification.md). 

---

## Core concepts

- **RuneSet:** the schema. It declares your record types (runes), their fields, and where each type may appear.
- **Rune:** a record type, such as `scene`, `mesh` or `entry`. Its rules set its fields, which runes it may contain or sit inside, how many instances are allowed, and whether its children are named or indexed.
- **Record (branch):** one instance of a rune. Root records sit directly in the document's `data`; every other record is a child of a parent record.
- **Stave:** a record's key under its parent: a name you choose (`settings`) or, in an indexed list, a position-derived key (`rtIdx0`, `rtIdx1`, …).
- **RuneTree:** the live, validated in-memory tree you edit. An `.rtj` file is its portable JSON form.

---

## Why RuneTree?

- **Schema + data in one portable JSON file (`.rtj`).** Every file embeds its `RuneSet` alongside its records, so any reader can inspect and validate a document without hunting for external schema files—or verify incoming files strictly against your application's own trusted schema (`expect` + `versionPolicy`).
- **Customizable shapes, hierarchical or flat.** Define your own record types and arrange them as flat root lists, nested trees, or a mix. Choose named or indexed children, typed array, record and vector fields, and composable rune types with inheritance, so a RuneSet can be as small, large, simple or complex as your application needs.

- **Always valid, even during live edits.** Boundary validators (like Zod or Ajv) check JSON once at import or export. RuneTree validates field types, constraints, parent/child placement, indexed lists, and cardinality (`minCount` / `maxCount`) on *every* live mutation. Rejected edits return a structured failure `Result` and leave document state untouched.
- **Hardened for untrusted file uploads.** Zero runtime dependencies, no untrusted external regex, pre-parse byte/depth/value-node budgets enforced *before* `JSON.parse`, duplicate JSON key rejection, malformed UTF-8 and unpaired-surrogate rejection, and prototype-pollution guards (`__proto__`, `constructor`, `prototype`).
- **Deliberately scoped and built for longevity.** RuneTree has 24 general-purpose field types plus two system-oriented types also usable by applications, 8 structural presets, and the frozen RTJ v1 file contract. The TypeScript API remains alpha; API compatibility commitments will be defined before 1.0.

---

## When to Use RuneTree (and When Not To)

**Great fit**
- **Local-first TypeScript editors and workspaces** (scene/layout editors, project files, structured authoring tools) that need live structural validation and clean save/reopen files.
- **Export/import systems** for application settings, user presets, themes, and custom configurations shared between client and server or across users.
- **Untrusted user-uploaded structured files** where strict pre-parse budgets, deterministic constraints, and expected-schema verification prevent whole classes of parsing bugs.

**Not a fit**
- Projects that require full **JSON Schema** interoperability (`pattern`, `oneOf`, unrestricted recursive `$ref` schemas) or are already well served by boundary-only **Zod** validation.
- Large tabular or database workloads exceeding RuneTree's explicit document limits (63 rune types, 126 distinct fields, up to 45,000 default / 75,000 ceiling records—see [Limits](docs/limits.md)).

For a side-by-side look at how RuneTree differs from Zod, Valibot, TypeBox and Ajv, see the [Schema library comparison](docs/schema-library-comparison.md).

---

## Key Capabilities

- **26 built-in field types (24 general-purpose plus 2 system-oriented identity types) with deterministic constraints:** `bool`, `numb`, `int32`, `uint32`, `safe-int`, `enum-int`, `timestamp-ms`, `str`, calendar-verified `date`, RFC `uuid`, `uuid-v7`, `hex`, canonical unpadded `base64url`, fixed vectors (`vec2`, `vec3`, `vec4`), and typed arrays/records (`ary-*`, `obj-*`). See [Field types and constraints](docs/field-types-and-constraints.md).
- **8 structural presets & custom count ranges:** `Rune`, `Required Rune`, `Single Rune`, `Required Single Rune`, `List Rune`, `Required List Rune`, `Single List Rune`, and `Required Single List Rune` (builder shorthands `req`, `single`, `req_single`, `list`, `req_list`, `single_list`, `req_single_list`), plus custom `minCount`/`maxCount` ranges and rune inheritance. See [Rune structures](docs/rune-structures.md) and [Rune rule matrix](docs/rune-rule-matrix.md).
- **TypeScript inference + runtime enforcement:** Author schemas with `defineRuneSet` or `typedRuneSet` for compile-time field and record typing backed by full runtime checks.
- **Transactional drafts:** Group multi-step edits with synchronous `tree.manage((draft) => { ... })` so dependent changes validate and commit together or roll back cleanly.
- **Schema-only `.rtj` documents:** Extract, publish, load, and instantiate standalone schemas (`tryExtractSchemaDocument`, `exportSchemaDocument`, `tryParseSchemaDocument`, `tryInstantiateDataDocument`) using the same `.rtj` envelope with `"data": []`. See [Data documents and schema-only documents](docs/rtj-format.md#data-documents-and-schema-only-documents).
- **Explicit, predictable bounds:** Fixed schema limits (63 rune types, 126 distinct fields, depth 62) keep memory use predictable in browsers. See [Limits](docs/limits.md).
- **Runtime and performance evidence:** **0 runtime dependencies**. The [Typical workload profile](docs/performance.md) records the bundle footprint and measured Node/Chrome timings. [Compatibility and maintenance](docs/compatibility.md) describes the compatibility policy, verification boundaries, supported runtime floor and practical limits. [Supported runtimes](docs/runtime-support.md) lists the Node.js floor and the runtimes that pass smoke tests.
- **Commit subscriptions:** `tree.subscribe((batch) => { ... })` delivers every committed mutation, transaction or restoration as one batch with an ordered `revision`, for syncing UI, autosave or history. Rejected and rolled-back edits notify no one.
- **Stable error rule IDs:** Every error carries a rule ID in `context.rule`, stable within a minor version. Branch on the ID, not the message text. All rules are listed in [Error rules](docs/errors.md) and shipped as `runetree/error-rules.json`.
- **Extension protocol:** `runetree/extend` exposes subclass factories, transaction-validation hooks and snapshot restoration for building features such as history replay. See [Extend through the maintained protocol](docs/compatibility.md#extend-through-the-maintained-protocol).
- **Sample documents:** [examples/](examples/) has ready-to-open `.rtj` files: an app settings preset (with a schema-only version), a project workspace, an indexed reading queue, a scene editor, and all eight structural presets in one file.

---

## Ecosystem

- **[runetree-utils](https://github.com/runetree/runetree-ts-utils)** (`npm install runetree-utils`): optional helpers on top of the core package: initial editor data, TypeScript code generation, search, field filters, RuneSet inference from sample JSON, JSON Schema import and export, React bindings, and readable error messages. Each helper is a separate entry point, so you only pull in what you use.
- **[public-schemas](https://github.com/runetree/public-schemas)**: the frozen RTJ v1 specification, conformance notes and the JSON Schema resources served from `schemas.runetree.dev`.

---

## License & Project Status

Apache-2.0. See the included [LICENSE](LICENSE) file.

