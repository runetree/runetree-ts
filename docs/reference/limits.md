---
title: Hard limits and processing budgets
description: Fixed RuneSet schema caps, configurable document processing budgets and ceilings, raw input byte limits, path limits, and identifier/metadata rules.
section: reference
keywords: [limits, RUNESET_LIMITS, maxRecords, maxDepth, maxBytes, maxCollectionEntries, maxStringCodeUnits, stave, rtInfo, budgets]
---

# Hard limits and processing budgets

This page lists every fixed cap and configurable budget in `runetree`. See [Compatibility](compatibility.md#runtimes-budgets-and-practical-size) for budget-change policy and [Performance](performance.md#5-record-ceiling-benchmarks-45k--75k) for measured memory footprints at 45,000 and 75,000 records.

Limits fall into three groups:

- **[RuneSet limits](#1-runeset-schema-limits)** are fixed by the format and cannot be changed.
- **[Document processing limits](#2-document-processing-limits)** protect against very large or hostile input; each has a default and a ceiling, configurable per document.
- **[Names, keys, and metadata](#3-names-keys-and-metadata)** define identifier syntax, reserved names, and `rtInfo` format rules.

Hitting a limit returns a failed `Result` (from `try*` functions) or throws a `RuneTreeError` (from constructors). Processing limits use `RuneTreeErrorCode.PROCESSING_LIMIT` (`limit.*` rules in [Error rules](errors.md#area-limit)).

Invalid processing settings or portable/schema loader options return `config_error`, including negative, non-integer or above-ceiling budgets and invalid `maxBytes`. They do not indicate an input exceeded capacity. Small sparse arrays in parsed/programmatic input report `data_structure` (`value.collection.sparse`); operation wrappers may add context, but must not classify them as resource refusals. Arrays whose declared length already exceeds a budget can be refused as `processing_limit` before their keys or members are inspected, even if they also contain holes. Raw JSON cannot represent sparse arrays. Assessment adapters should count only `processing_limit` as a resource refusal and report invalid configuration separately from malformed input.

All limit constants are exported from the package root:

```ts
import {
  RUNESET_LIMITS,
  DEFAULT_PROCESSING_LIMITS,
  PROCESSING_LIMIT_CEILINGS,
  DEFAULT_RAW_MAX_BYTES,
  RAW_MAX_BYTES_CEILING,
} from "runetree";
```

---

## 1. RuneSet (schema) limits

These limits are fixed and exposed as `RUNESET_LIMITS`:

| Limit | Value | Notes |
| --- | --- | --- |
| User-defined runes per RuneSet | **63** | The generated root rune (`rtRootBase`) takes ID 0. User rune IDs are 1–63. |
| User-defined fields per RuneSet | **126** | Built-in `rune` and `stave` fields take IDs 0 and 1. User field IDs are 2–127. |
| Fields referenced by one rune | 128 | Every field ID slot; a single rune can reference all fields. |
| Parent IDs per rune (`parentIds`) | 64 | IDs must be 0–63. |
| Child IDs per rune (`childIds`) | 63 | |
| Direct bases per rune (`extendIds`) | **8** | |
| Inheritance depth | **8** | Counted as edges along an `extends` chain. |
| `props` entries per rune | **32** | Values must be strings, finite numbers, or booleans. |
| `props` string length | 256 code points | |
| `enum` choices per field constraint | **64** | Must be nonempty. |
| `enum` string choice length | 64 code points | |
| `const` string length | 256 code points | |

The code-first builder in `runetree-utils/builder` assigns IDs automatically, subject to the same caps.

### Pre-check budget when loading a RuneSet

Before semantic validation, raw RuneSet input is pre-checked against a fixed, non-configurable budget (including when embedded in a document):

| Budget | Value |
| --- | --- |
| Nesting depth | 12 |
| Entries in any single array or object | 128 |
| Length of any single string | 1,024 UTF-16 code units |
| Total string length | 4,194,304 code units |
| Total JSON values | 100,000 |

### Constraint value bounds

The 14 supported field constraint keywords have no additional upper bounds beyond: finite numbers for numeric bounds, `multipleOf > 0`, nonnegative safe integers for lengths and counts, and the `enum`/`const` limits above. See [Fields and constraints](../runesets/fields.md) for all built-in field type ranges.

---

## 2. Document processing limits

Every document is measured before it is built, and incoming data is measured again on each edit. Configure budgets per document via `limits`, up to the fixed ceilings:

```ts
new RuneTree(input, { limits: { maxRecords: 50_000, maxDepth: 62 } });
tryParsePortableRuneTree(text, { limits: { maxDepth: 32 }, maxBytes: 8 * 1024 * 1024 });
```

| Limit | Default | Ceiling | What it counts |
| --- | --- | --- | --- |
| `maxRecords` | 45,000 | 75,000 | Data records (nodes) in the document, and entries in any one `data` or `branches` array. |
| `maxDepth` | **62** | 62 | Levels in the data tree. A root record is level 1. |
| `maxCollectionEntries` | 4,096 | 65,536 | Entries in any single array or object field value (`ary-*` or `obj-*`). |
| `maxStringCodeUnits` | 1,048,576 (1 Mi) | 16,777,216 (16 Mi) | Length of any single string, including object keys, in UTF-16 code units. |
| `maxTotalStringCodeUnits` | 16,777,216 (16 Mi) | 67,108,864 (64 Mi) | Total length of all strings and keys in the document. |
| `maxValueNodes` | 500,000 | 2,000,000 | Total JSON values (objects, arrays, primitives) in the document. |

Rules for the `limits` option:

- `limits` must be a plain object; each value must be a safe integer from `0` up to its ceiling.
- Omitted keys keep their defaults; unknown keys are rejected.
- The embedded `runeSet` is checked under the fixed RuneSet budgets above and does not count against document budgets.
- Shared object/array references are counted each time they appear; cyclic input is rejected.
- Input nesting deeper than `2 × maxDepth + 8` is rejected outright.

### Raw input size (portable parsing)

`tryParsePortableRuneTree` checks raw input size before `JSON.parse`:

| Limit | Default | Ceiling |
| --- | --- | --- |
| `maxBytes` | 33,554,432 (32 MiB) | 134,217,728 (128 MiB) |

- The raw-byte budget defaults to 32 MiB independently of `limits.maxTotalStringCodeUnits`. Set `maxBytes` explicitly for a tighter raw-input cap. JSON punctuation/escapes and the separately budgeted embedded RuneSet do not fit a fixed multiplier of the document's decoded string budget.
- Before `JSON.parse`, a single raw-text scan rejects bracket nesting deeper than `max(2 × maxDepth + 9, 34)` and more than `maxValueNodes + 100,000` JSON values.
- `maxBytes` applies to buffered input already passed to RuneTree; your application must still bound streaming download/decompression sizes, timeouts, and concurrency. See [Trust boundaries](../trees/persistence.md#trust-boundaries).

### Data paths and root records

- **Path length:** Data path arguments (`getBranch`, `addBranch`, `moveBranch`, …) are capped at **8,320 characters** (`128 × 65`), checked before parsing.
- **Root records:** No separate cap beyond `maxRecords`, subject to each root rune's `minCount`/`maxCount` rules (see [Runes and structures](../runesets/runes.md)).

---

## 3. Names, keys, and metadata

| Identifier | Rule |
| --- | --- |
| Record key (`stave`) | **2–64 characters.** Starts with an ASCII letter, `_`, or `$`; remaining characters may also include digits or `-`, but the final character cannot be `-`. |
| Rune name, Rune `props` keys, Field key | Same rule as `stave`. |
| Reserved in every identifier role | `__proto__`, `constructor`, `prototype` (case-sensitive). Document display labels are not identifiers. |
| Additionally reserved in user Rune names | `$id`, `rtIdx`, `rtRootBase`, `stave`, `rune`, `branches`, `rtInfo` |
| Additionally reserved in user Field keys and Rune `props` keys | All user Rune-name exclusions, plus `toJSON` |
| Additionally reserved in actual record staves | `$id`, `rtIdx`, `rtRootBase`; this also restricts the matching record metadata name. |
| User field values of type `stave` | Identifier grammar and prototype-name exclusions apply; actual-record placement/indexing restrictions do not. |
| Primitive object-collection member names | Well-formed Unicode; exclude `__proto__`, `constructor`, `prototype`, `toJSON`. |
| Indexed child keys | Generated as `rtIdx0`, `rtIdx1`, … in position order. |
| Sibling keys | Must be unique under the same parent (and among root records). |

### `rtInfo` metadata and strings

| Field | Rule |
| --- | --- |
| `name` (RuneSet) | At least 4 characters. |
| `name` (record) | Must equal the record's `stave` (2–64 characters). |
| `name` (document) | Nonempty, well-formed Unicode display label (not a filesystem path). Subject to string budgets. |
| `uniqId` (document/RuneSet) | Hyphenated UUIDv4 with RFC variant bits in stored files. |
| `uniqId` (record) | Only the canonical 22-character unpadded Base64url encoding of the complete UUIDv4 bits; valid version/variant and zero unused tail bits. Hyphenated UUIDs are rejected here. |
| `created`, `modified` | Integer Unix milliseconds in **−8,640,000,000,000,000 through +8,640,000,000,000,000** (`timestamp-ms` range). Either timestamp may precede the other. |
| `lang` | Well-formed BCP 47 tag of at most **64 characters**, or `""`. Grandfathered tags are accepted only when they also match the regular tag form (for example `art-lojban`); others (`i-default`, `en-GB-oed`) are rejected. |
| All strings & object keys | Must be well-formed Unicode; unpaired UTF-16 surrogates are rejected. |

For built-in field type ranges (`int32`, `uint32`, `safe-int`, `date`, `uuid`, `uuid-v7`, `vec2`–`vec4`, etc.), see [Fields and constraints](../runesets/fields.md).

The all-zero UUID has no version or variant bits, so it is never valid stored metadata; editing APIs accept it as a request to generate new metadata. Records of runes with `dataInfo: true` must carry `rtInfo` in stored files. `createInfoJD(name)` generates document/RuneSet metadata; use `createInfoJD(stave, true)` for compact record metadata. Writers should generate distinct metadata IDs across the document, RuneSet and records, but readers do not have to detect or reject duplicates. TypeScript does not perform that duplicate scan. Applications needing identity uniqueness must enforce it separately from the required sibling-stave checks.

---

## Planning notes

- **Schema caps are permanent.** If a domain needs more than 63 record types or 126 distinct fields, split it across multiple RuneSets or documents.
- **Fields are shared across the RuneSet.** Reusing a field key across multiple runes consumes only one of the 126 field slots.
- **Maximum depth is 62** so RTJ documents with 2-level value containers stay inside `serde_json`'s default 128-level recursion limit.
- **File size does not predict peak memory.** Raw bytes, parsed JSON, runtime nodes, and export snapshots can coexist in memory; see [Performance](performance.md#5-record-ceiling-benchmarks-45k--75k).

[Fields and constraints](../runesets/fields.md) · [Performance](performance.md) · [Compatibility](compatibility.md) · [Documentation index](../README.md).
