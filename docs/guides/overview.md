---
title: Overview and library comparison
description: What RuneTree is, deliberate design exclusions, and how it compares with Zod, Valibot, TypeBox, and Ajv.
section: guides
keywords: [overview, comparison, zod, valibot, typebox, ajv, exclusions, non-goals, redos, regex, null]
---

# Overview and library comparison

This guide explains what RuneTree is designed for, what it deliberately leaves out, and how `runetree` (`0.9.7`) compares with four widely used schema libraries: Zod 4, Valibot 1, TypeBox 1, and Ajv 8. Facts about the other libraries come from their own documentation and published benchmarks as of December 2026; check their current releases before relying on a specific figure.

## The short version

Boundary validators **validate values**: data arrives, is checked against a schema, and is used. RuneTree **defines documents**: which kinds of nodes exist, which may sit under which, how many, and how the resulting tree is edited, observed, saved, and reloaded from untrusted files. RuneTree overlaps with boundary validators only on the checking step.

If your data is a message (a request body, a form, a config file), use Zod, Valibot, TypeBox, or Ajv. If your data is a tree of typed nodes that people edit, save, reopen, and share, RuneTree replaces a validator plus the state, structure, and file-format code you would otherwise write around it.

## Deliberate exclusions

RuneTree leaves these features out on purpose. They are not missing pieces planned for later.

- **No `null` values.** A field either holds a valid value or is absent. Use an optional field and leave it out instead of storing `null`. See [Presence and absence](../runesets/fields.md#presence-and-processing-limits).
- **No automatic links between nodes.** If a field holds an ID or path that points to another node, RuneTree does not check that the target exists or update the field when the target moves or is deleted. Your application keeps those references correct.
- **One member type per collection.** An array or dictionary field (`ary-*`, `obj-*`) holds members of a single built-in type. To mix different kinds of data, use child nodes with different Runes.
- **No fields with the same name but different types.** A named field is unique to a RuneSet. RuneTree does not allow you to use "userId" as a number in one Rune and a string in another.
- **No position-based child rules.** An indexed list can allow several child Rune types, but it cannot require a particular type at a particular position (no tuples or positional unions).
- **No swapping a document's RuneSet.** A loaded document keeps the RuneSet it was built with. To change the schema, author a new RuneSet and convert the nodes yourself.
- **No automatic schema migration.** RuneTree does not convert nodes from one RuneSet version to another. See [Retaining definitions and schema evolution](../runesets/runesets.md#retain-definitions-and-evolve-schemas).
- **Constraints only narrow built-in types.** They do not add general JSON Schema features such as `pattern`, `oneOf`, or arbitrary nesting.
- **Application rules stay in your application.** Permissions, safe rendering of stored values, and business logic stay in application code.

## Download size

Approximate minified + gzipped size added to a browser bundle:

| Library | Small schema | Notes |
| --- | --- | --- |
| Valibot 1 | ~0.7–1.3 KB | One function per check; grows with what you import. |
| Zod Mini 4 | ~2–4 KB | Functional, tree-shakable variant of Zod. |
| Zod 4 | ~5–13 KB | About 7 KB more with `z.compile`. |
| TypeBox 1 | ~14–23 KB | Depends on which submodules you import. |
| Ajv 8 | 30+ KB | Standalone (build-time) code avoids most of the Ajv runtime. |
| RuneTree | ~42.7 kB | 143.1 kB minified, no runtime dependencies. |

RuneTree's figure is the prebuilt ESM bundle of the `0.9.7` build (`dist/runetree.esm.js`, gzip -9; 143,120 bytes minified, 42,666 gzipped, measured 2026-12-28). Its size includes the document model, editing, change notification, and hardened file loading, not only validation, so compare it against a validator *plus* the libraries you would pair it with. See [Browser integration](browser-integration.md#recorded-bundle-results) and [Performance](../reference/performance.md) for measured consumer bundles.

## Feature comparison matrix

✅ built in · 🟡 partial, separate package or workaround · ❌ not supported

| Capability | Zod 4 | Valibot 1 | TypeBox 1 | Ajv 8 | RuneTree |
| --- | --- | --- | --- | --- | --- |
| How you write a schema | Chained methods (Mini: functions) | Composed functions | Builder producing JSON Schema objects | JSON Schema or JTD documents | RuneSet JSON or `typedRuneSet` Runes and field types; code-first `defineRuneSet` in `runetree-utils/builder`; open-source RuneSet editor |
| TypeScript type inference | ✅ | ✅ | ✅ | 🟡 `JSONSchemaType<T>` (type to schema, not inference) | ✅ `typedRuneSet`, `ModelOfRuneSet` (and `defineRuneSet` in `runetree-utils/builder`) |
| Export to JSON Schema | ✅ `z.toJSONSchema` | 🟡 `@valibot/to-json-schema` | ✅ schemas are JSON Schema | ✅ native | 🟡 `runetree-utils/conversion/to-json-schema` (lossy; format schemas built in, see below) |
| Import JSON Schema | 🟡 `z.fromJSONSchema` | ❌ | ✅ | ✅ draft-06/07/2019-09/2020-12; draft-04 via plugin | 🟡 `runetree-utils/conversion/json-schema` (structure, with warnings) |
| Standard Schema interface | ✅ | ✅ | 🟡 via TypeMap | ❌ | ❌ |
| Arbitrarily nested objects | ✅ | ✅ | ✅ | ✅ | 🟡 fields hold flat arrays or dictionaries of primitives; nesting uses branches |
| Unions / discriminated unions | ✅ | ✅ | ✅ | ✅ | 🟡 structural: a child node may be governed by any permitted child Rune, keyed by `rune` |
| Recursive types | ✅ | ✅ | ✅ | ✅ | ✅ a Rune can permit children governed by that same Rune |
| Transforms / coercion | ✅ | ✅ | ✅ Encode/Decode | 🟡 `coerceTypes`, `useDefaults` | 🟡 core stores values unchanged; `runetree-utils/filter-facade` encodes/decodes |
| Async validation | ✅ | ✅ | ❌ | ✅ | ❌ by design: every edit validates synchronously and atomically; run async lookups before the edit |
| Custom checks | ✅ refine | ✅ pipe/check | ✅ | ✅ custom keywords | 🟡 extension hooks in `runetree/extend`; per-field checks with `runetree-utils/filter-facade` |
| Regex `pattern` on strings | ✅ | ✅ | ✅ | ✅ | ❌ by design (see [Regular expressions and ReDoS](#regular-expressions-and-redos)) |
| Built-in typed fields (`int32`, `uuid`, `date`, `base64url`, vectors…) | 🟡 string formats | 🟡 actions | 🟡 formats | 🟡 ajv-formats | ✅ 26 field types |
| Parent/child rules and child counts | ❌ | ❌ | ❌ | ❌ | ✅ parents, branches, min/max counts, indexed children |
| Schema inheritance | 🟡 `.extend` | 🟡 spread entries | 🟡 `Composite` / `allOf` | 🟡 `allOf` / `$ref` | ✅ `extends`, up to 8 bases and 8 levels |
| Edit a document in place (add, update, move, rename, reorder) | ❌ | ❌ | 🟡 Value Diff/Patch | ❌ | ✅ |
| Change subscriptions and transactional drafts | ❌ | ❌ | ❌ | ❌ | ✅ `subscribe`, `manage` with rollback |
| Portable file with the schema embedded | ❌ | ❌ | ❌ | ❌ | ✅ RTJ |
| Hardened loading of untrusted files | ❌ | ❌ | ❌ | 🟡 | ✅ byte limit before parsing, duplicate members rejected, processing limits, reserved keys |
| Check a file against a trusted schema and compare schema versions | ❌ | ❌ | ❌ | ❌ | ✅ `expect` |
| Works under strict CSP (no `eval`) | ✅ non-JIT fallback | ✅ | ✅ dynamic fallback | 🟡 needs standalone (build-time) code | ✅ no generated code |
| Errors returned instead of thrown | ✅ `safeParse` | ✅ `safeParse` | ✅ `Check` + `Errors` | ✅ | ✅ `Result` from `try*` functions |

### RuneTree and JSON Schema

RuneTree ships two JSON Schemas (draft-07): `rune-set-schema.json` checks that a RuneSet is well formed, and `runetree-schema.json` checks the RTJ envelope and the node frame (`stave`, `rune`, `branches`). Neither describes the fields and child rules of one particular RuneSet; that per-RuneSet schema is what "Export to JSON Schema" means in the matrix. Several core rules cannot be written in JSON Schema at all—including unique sibling staves, contiguous indexed children, real calendar dates, and parser-level limits—so RuneTree remains the authority for RTJ data.

## Which library fits which job

| Scenario | Best fit | Why |
| --- | --- | --- |
| Form or edge validation where every kilobyte counts | Valibot or Zod Mini | Smallest bundles for typical forms |
| API request/response validation in a TypeScript app | Zod | Largest ecosystem, strong inference, wide framework support |
| OpenAPI/REST contracts shared with non-JavaScript services | TypeBox | TypeScript authoring with JSON Schema output and fast checks |
| Existing JSON Schema, or high-throughput server validation | Ajv | Most complete JSON Schema support; compiled validators |
| A hierarchy of typed nodes that users save, reopen, and share (editors, workspaces, outlines, project files) | RuneTree | Structure rules, editing, change notification, and a portable file format together |
| Loading user-uploaded documents safely | RuneTree, or Ajv plus your own hardening | RuneTree bounds input before parsing and checks it against your trusted RuneSet |
| One JSON payload with nested unions | Zod, Valibot, TypeBox, or Ajv | RuneTree fields cannot nest dictionaries or hold unions |

## How to choose

1. **Message or document?** If data arrives, is checked, and is used, choose one of the four validators. If it lives as a tree of nodes that is edited, observed, saved, and reopened, RuneTree is designed for that.
2. **For messages: must the schema be language-neutral?** Yes: TypeBox or Ajv. TypeScript-only: Zod or Valibot.
3. **TypeScript-only: does bundle size decide?** On the client or at the edge, Valibot or Zod Mini; otherwise Zod.
4. **For documents: how much structure is there?** Rules such as "only nodes governed by these Runes under that parent, at most N of them, indexed children, inheritance" are declarative in RuneTree. Elsewhere you combine a validator with a state library and write the structure rules yourself.
5. **Will documents come from untrusted users?** RuneTree's loading safeguards (size bounds, duplicate-member rejection, processing limits, `expect`) are built in; with the other libraries they are your responsibility.

## Regular expressions and ReDoS

None of the four libraries ships its own regex engine; all use the JavaScript engine's backtracking matcher, so a slow pattern or a slow built-in format can stall validation.

| Library | Who supplies patterns | Linear-time engine option | Past ReDoS advisories |
| --- | --- | --- | --- |
| Zod | You (`.regex()`) and built-in formats | No | Email format, CVE-2023-4316 (fixed in 3.22.3) |
| Valibot | You (`v.regex()`) and built-in actions | No | `emoji` action, CVE-2025-66020 (fixed in 1.2.0) |
| TypeBox | You (`pattern`) and formats you register | No | Seen in a downstream framework's `url` format |
| Ajv | The schema author; ajv-formats | Yes: `code.regExp` (for example RE2) | `pattern` with `$data`, CVE-2025-69873 (fixed in 8.18.0) |
| RuneTree | RuneTree only | Not needed | None known |

RuneTree has no user-supplied `pattern` keyword. Its few regular expressions are fixed and library-authored (identifiers, UUIDs, language tags, file names), use bounded quantifiers, and run after length checks. This matters because an RTJ file loaded without `expect` is checked against its own embedded RuneSet: a `pattern` keyword would let the file's author choose the regex. Use built-in typed fields (`hex`, `base64url`, `uuid`, `date`, `enum`) where other libraries would use a pattern.

## Sources

- Zod Mini sizes: https://zod.dev/packages/mini
- Zod `z.compile` size: https://zod.dev/blog/introducing-z-compile
- Valibot v1: https://valibot.dev/blog/valibot-v1-the-1-kb-schema-library/
- Library size and speed comparison: https://dev.to/dzakh/zod-v4-17x-slower-and-why-you-should-care-1m1
- Ajv standalone code: https://ajv.js.org/standalone
- Ajv security and ReDoS: https://ajv.js.org/security.html
- TypeBox 1.x: https://www.npmjs.com/package/typebox
- Standard Schema: https://standardschema.dev
- CVE-2023-4316 (Zod): https://nvd.nist.gov/vuln/detail/CVE-2023-4316
- CVE-2025-66020 (Valibot): https://nvd.nist.gov/vuln/detail/CVE-2025-66020
- CVE-2025-69873 (Ajv): https://nvd.nist.gov/vuln/detail/CVE-2025-69873

[Workspace tutorial](workspace-tutorial.md) · [Limits](../reference/limits.md) · [Documentation index](../README.md).
