# RuneTree

**Portable JSON documents (`.rtj`) that describe and validate themselves for TypeScript and JavaScript.**

RuneTree combines a human-readable portable JSON file format with a live, continuously validated tree runtime—with **zero runtime dependencies**. Define your document rules once, edit records safely in memory, and save or reopen `.rtj` files that carry their schema alongside their data.

> **Initial API alpha (`0.9.4-alpha.1`)**: TypeScript APIs and builder defaults may change before 1.0. The **RTJ v1 file contract is frozen locally** as `rtj-v1-2026-12-07`, independently of the API. See the [v1 contract](https://github.com/runetree/public-schemas/blob/main/spec/rtj/v1/specification.md). GitHub and npm publication remain separate steps.

---

## Why RuneTree?

- **Schema + data in one portable JSON file (`.rtj`).** Every file embeds its `RuneSet` alongside its records, so any reader can inspect and validate a document without hunting for external schema files—or verify incoming files strictly against your application's own trusted schema (`expect` + `versionPolicy`).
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
- Projects that require full **JSON Schema** interoperability (`pattern`, `oneOf`, arbitrary recursion) or are already well served by boundary-only **Zod** validation.
- Large tabular or database workloads exceeding RuneTree's explicit document limits (63 entity types, 126 distinct fields, up to 45,000 default / 75,000 ceiling records—see [Limits](docs/limits.md)).

---

## Key Capabilities

- **26 built-in field types with deterministic constraints:** `bool`, `numb`, `int32`, `uint32`, `safe-int`, `enum-int`, `timestamp-ms`, `str`, calendar-verified `date`, RFC `uuid`, `uuid-v7`, `hex`, canonical unpadded `base64url`, fixed vectors (`vec2`, `vec3`, `vec4`), and typed arrays/records (`ary-*`, `obj-*`). See [Field types and constraints](docs/field-types-and-constraints.md).
- **8 structural presets & custom count ranges:** `Rune`, `Required Rune`, `Single Rune`, `Required Single Rune`, `List Rune`, `Required List Rune`, `Single List Rune`, and `Required Single List Rune` (builder shorthands `req`, `single`, `req_single`, `list`, `req_list`, `single_list`, `req_single_list`), plus custom `minCount`/`maxCount` ranges and rune inheritance. See [Rune structures](docs/rune-structures.md) and [Rune rule matrix](docs/rune-rule-matrix.md).
- **TypeScript inference + runtime enforcement:** Author schemas with `defineRuneSet` or `typedRuneSet` for compile-time field and record typing backed by full runtime checks.
- **Transactional drafts:** Group multi-step edits with synchronous `tree.manage((draft) => { ... })` so dependent changes validate and commit together or roll back cleanly.
- **Schema-only `.rtj` documents:** Extract, publish, load, and instantiate standalone schemas (`tryExtractSchemaDocument`, `exportSchemaDocument`, `tryParseSchemaDocument`, `tryInstantiateDataDocument`) using the same `.rtj` envelope with `"data": []`. See [Data documents and schema-only documents](docs/rtj-format.md#data-documents-and-schema-only-documents).
- **Explicit, predictable bounds:** Fixed schema limits (63 user runes, 126 distinct fields, depth 62) keep memory use predictable in browsers. See [Limits](docs/limits.md).
- **Runtime and performance evidence:** **0 runtime dependencies**. The [Typical workload profile](docs/performance.md) records the bundle footprint and measured Node/Chrome timings. [Compatibility and maintenance](docs/compatibility.md) describes the compatibility policy, verification boundaries, supported runtime floor and practical limits.

---

## License & Project Status

Apache-2.0. See the included [LICENSE](LICENSE) file.

Release maintainers: see [Publishing the npm alpha](docs/publishing.md) for qualification, initial package creation, and manual trusted publishing.
