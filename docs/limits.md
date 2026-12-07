# RuneTree hard limits

This page lists every fixed limit in RuneTree Core 0.9.4-alpha.1 that you can run into when you design a RuneSet, build a document, or load a file. Each limit gives its value, whether you can change it, and where it is enforced. Benchmark sections record their measured environment. See [Compatibility and maintenance](compatibility.md#runtimes-budgets-and-practical-size) for budget-change policy.

Limits fall into three groups:

- **[RuneSet limits](#1-runeset-schema-limits)** are fixed. They are part of the format and you can't change them.
- **[Processing limits](#2-document-processing-limits)** protect you from very large or hostile input. Each has a default and a ceiling, and you can configure them per document.
- **[Names, keys and values](#3-names-keys-and-paths)** are format rules for identifiers, metadata and the built-in field types.

When you hit a limit, the call either returns a failed `Result` or throws a `RuneTreeError`. The `try*` functions return the failure; the constructors throw it. Processing limits use the error code `RuneTreeErrorCode.PROCESSING_LIMIT`.

All of the limit constants below are exported from the package root:

```ts
import {RUNESET_LIMITS, DEFAULT_PROCESSING_LIMITS, PROCESSING_LIMIT_CEILINGS,
  DEFAULT_RAW_MAX_BYTES, RAW_MAX_BYTES_CEILING} from "runetree";
```

---

## 1. RuneSet (schema) limits

These limits are fixed. They are exposed as `RUNESET_LIMITS`.

| Limit | Value | Notes |
| --- | --- | --- |
| User-defined runes per RuneSet | **63** | The generated root rune (`rtRootBase`) takes ID 0. User rune IDs are 1–63. |
| User-defined fields per RuneSet | **126** | The built-in `rune` and `stave` fields take IDs 0 and 1. User field IDs are 2–127. |
| Fields referenced by one rune | 128 | This is every field ID slot, so a single rune can use all of the fields. |
| Parent IDs per rune (`parentIds`) | 64 | IDs must be 0–63. |
| Child IDs per rune (`childIds`) | 63 | |
| Direct bases per rune (`extendIds`) | **8** | |
| Inheritance depth | **8** | Counted as edges along an `extends` chain. |
| `props` entries per rune | **32** | Values must be strings, finite numbers or booleans. |
| `props` string length | 256 code points | |
| `enum` choices per field constraint | **64** | The list can't be empty. |
| `enum` string choice length | 64 code points | |
| `const` string length | 256 code points | |

When you use `defineRuneSet`, IDs are assigned for you (runes in alphabetical order), but the same counts still apply.

### Limits when loading a RuneSet

Before a RuneSet is checked against the rules above, its raw input is pre-checked against a fixed size budget. **These values are not configurable**, and they apply even when the RuneSet is embedded in a document.

| Budget | Value |
| --- | --- |
| Nesting depth | 12 |
| Entries in any single array or object | 128 |
| Length of any single string | 1,024 UTF-16 code units |
| Total string length | 4,194,304 code units |
| Total JSON values | 100,000 |

### Constraint values

Field constraints (`minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf`, `minLength`, `maxLength`, `minItems`, `maxItems`, `minProperties`, `maxProperties`, `uniqueItems`, `enum`, `const`) have no upper bounds of their own beyond these:

- Numeric bounds must be finite numbers.
- `multipleOf` must be greater than 0.
- Length and count constraints must be non-negative safe integers.
- `enum` and `const` follow the limits in the table above.

No other constraint keywords are accepted.

---

## 2. Document processing limits

Every document is measured before it is built, and incoming data is measured again on each edit. The budgets are configurable per document through the `limits` option, up to a fixed ceiling:

```ts
new RuneTree(input, {limits: {maxRecords: 50_000, maxDepth: 62}});
tryParsePortableRuneTree(text, {limits: {maxDepth: 32}, maxBytes: 8 * 1024 * 1024});
```

| Limit | Default | Ceiling | What it counts |
| --- | --- | --- | --- |
| `maxRecords` | 45,000 | 75,000 | Data records (nodes) in the document, and the entries in any one `data` or `branches` array. |
| `maxDepth` | **62** | 62 | Levels in the data tree. A root record is level 1. |
| `maxCollectionEntries` | 4,096 | 65,536 | Entries in any single array or object field value (for example `ary-str` or `obj-num`). |
| `maxStringCodeUnits` | 1,048,576 (1 Mi) | 16,777,216 (16 Mi) | Length of any single string, including object keys, in UTF-16 code units. |
| `maxTotalStringCodeUnits` | 16,777,216 (16 Mi) | 67,108,864 (64 Mi) | Total length of all strings and keys in the document. |
| `maxValueNodes` | 500,000 | 2,000,000 | Total JSON values (objects, arrays and primitives) in the document. |

Rules for the `limits` option:

- `limits` must be a plain object. Each value must be a safe integer from 0 up to its ceiling.
- Any key you leave out keeps its default. An unknown key is rejected.
- The embedded `runeSet` doesn't count toward these budgets. It is checked separately with the fixed RuneSet budgets above.
- If the same object or array is referenced more than once, it is counted each time it appears. Cyclic input is rejected.
- Input nesting deeper than `2 × maxDepth + 8` is rejected outright.

### Raw input size (portable parsing)

`tryParsePortableRuneTree` checks the size of the raw input before parsing it:

Use this API with the original text or bytes for untrusted data-document uploads. Calling `JSON.parse` yourself first allocates the parsed object before RuneTree can apply its raw-input checks and loses duplicate-member evidence. See [Trust boundaries and API selection](rtj-format.md#trust-boundaries-and-api-selection).

`maxBytes` applies to input already supplied to RuneTree. The application must also limit data while receiving or decompressing it, and control request timeouts and concurrency. Processing budgets and their ceilings do not cap total process memory: input buffers, parsed objects, runtime nodes and snapshots can coexist. Choose parser options from application policy, not from the uploaded document.

| Limit | Default | Ceiling |
| --- | --- | --- |
| `maxBytes` | 33,554,432 (32 MiB) | 134,217,728 (128 MiB) |

If you set `limits.maxTotalStringCodeUnits` but leave out `maxBytes`, the byte budget becomes the smaller of 32 MiB and `maxTotalStringCodeUnits × 4`.

After the size check and before `JSON.parse`, the raw text is scanned once. The scan refuses text that the limits would reject anyway, before any objects are built:

- bracket nesting deeper than the larger of `2 × maxDepth + 9` and 34 (34 leaves room for an embedded RuneSet at its own fixed limit);
- more than `maxValueNodes + 100,000` JSON values (the extra 100,000 is the embedded RuneSet's separate budget).

### Browser-cache benchmark at the record boundaries

The benchmark used the first 45,000 and 75,000 records from the same capacity-harness browser export. Each fixture preserves the 256-character cache payloads and a 464-byte RuneSet. The counts below exclude the RuneSet from the JSON value and UTF-16 totals.

| Records | Minified RTJ bytes | JSON values | UTF-16 units in strings and keys |
| ---: | ---: | ---: | ---: |
| 45,000 | 19,193,464 (18.30 MiB) | 450,008 | 15,772,926 |
| 75,000 | 32,003,464 (30.52 MiB) | 750,008 | 26,302,926 |

Both sizes fit within the 32 MiB raw-input budget. The 45,000-record fixture loaded with defaults. At 75,000 records, Chrome and Node first reported the value budget.

The successful 75,000-record runs opted in to 75,000 records, 2,000,000 JSON values, and 67,108,864 total string code units. Raising only the record limit still fails the value budget; raising the record and value limits then exposes the aggregate string budget.

Peak working sets on the Windows benchmark host, rounded to MiB.

| Runtime | 45k load | 45k edit | 45k export | 75k load | 75k edit | 75k export |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| TypeScript / Chrome | 1,062 | 653 | 755 | 1,239 | 901 | 1,095 |
| TypeScript / Node | 380 | 375 | 399 | 497 | 495 | 549 |

Chrome figures are phase-specific sampled sums of the browser processes' working sets and can count shared pages more than once. The edit windows captured three samples at 45,000 records and two at 75,000. Chrome's JavaScript heap immediately after load was 175 MiB and 321 MiB, respectively. Node figures are process high-water marks from separate cold runs through each phase, including preceding operations. Run-to-run variation can produce a lower peak in a longer run.

### Data paths

| Limit | Value |
| --- | --- |
| Length of a data path argument (`getBranch`, `addData`, `moveBranch`, …) | 8,320 characters (128 levels × 65) |

The path length is checked before the path is parsed.

### Root records

There is no separate cap on the number of root records beyond `maxRecords`. However, the structural properties on your Runes can constrain each type: `maxCount: 1` permits at most one instance per eligible parent (or any positive `maxCount` for a custom upper bound), and `minCount: 1` requires at least one (or any positive `minCount` for a custom lower bound). `childKeys: "indexed"` controls child keys rather than the number of containers. See [Rune structures](rune-structures.md) for all eight common names.

---

## 3. Names, keys and paths

| Identifier | Rule |
| --- | --- |
| Record key (`stave`) | **2–64 characters**. Must start with an ASCII letter, `_` or `$`. Later characters may also be digits or `-`, but the last character can't be `-`. |
| Rune name and Rune `props` keys | Same rule as a record key. |
| Field key | Same rule as a record key. |
| Reserved for all of the above | `__proto__`, `constructor`, `prototype`, `$id`, `rtIdx`, `rtRootBase`, `stave`, `rune`, `branches`, `rtInfo` |
| Indexed child keys | Generated as `rtIdx0`, `rtIdx1`, … in position order. Don't choose these yourself. |
| Sibling keys | Records under the same parent, and root records, must have unique keys. |

### `rtInfo` metadata

| Field | Rule |
| --- | --- |
| `name` (on a RuneSet) | At least 4 characters. |
| `name` (on a record) | Equal to the record's stave, so it follows the record key rule (2–64 characters). |
| `name` (on a document) | A nonempty, well-formed Unicode display label. It is not a filesystem path and needs no file extension. String processing budgets still apply. |
| `uniqId` | A UUID v4 with RFC variant bits, or the nil UUID where placeholders are allowed. Record metadata also supports the canonical 22-character unpadded Base64url UUID form. |
| `created`, `modified` | Integer Unix milliseconds in the inclusive range **−8,640,000,000,000,000 through +8,640,000,000,000,000**, matching `timestamp-ms`. Either timestamp may precede the other. |
| `lang` | A well-formed BCP 47 tag of at most **64 characters**, or `""`. Grandfathered tags aren't accepted. |

### Strings

All strings, including object keys, must be well-formed Unicode. Unpaired UTF-16 surrogates are rejected.

---

## 4. Built-in field type ranges

| Type | Accepted values |
| --- | --- |
| `numb` | Any finite number. `NaN` and `±Infinity` are rejected. |
| `int32` | Integers from −2,147,483,648 to 2,147,483,647 |
| `uint32` | Integers from 0 to 4,294,967,295 |
| `safe-int` | `Number.isSafeInteger`, which is ±(2⁵³ − 1) |
| `enum-int` | An integer from a non-empty `constraint.enum` list (up to 64 choices) |
| `timestamp-ms` | Integers with an absolute value up to 8.64 × 10¹⁵. This is the JavaScript `Date` range. |
| `date` | `YYYY-MM-DD` with a real calendar day (leap years included), years 0001–9999 |
| `uuid` | 36-character UUID v4 (RFC variant) or the nil UUID |
| `uuid-v7` | 36 ASCII characters, UUID v7 and RFC variant; case preserved, nil/max rejected |
| `vec2` / `vec3` / `vec4` | An array of exactly 2, 3 or 4 finite numbers |
| `hex` | An even number of hex digits. No length cap other than the processing limits. |
| `base64url` | Canonical unpadded base64url. No length cap other than the processing limits. |
| `str` | Any string. Its length is limited only by field constraints and `maxStringCodeUnits`. |
| `ary-*` / `obj-*` | Members must match the element type. Arrays can't be sparse. Entry counts are limited by `maxCollectionEntries`. |

---

## Planning notes

- **The schema caps are permanent.** If a design might need more than 63 node types or 126 distinct fields, split it into several RuneSets or documents. You can't raise these limits.
- **Fields are shared across the whole RuneSet.** The 126-field limit counts distinct field definitions, not fields per rune, so reusing a field key on several runes doesn't use extra slots.
- **Default and maximum depth is 62** (bounded so RTJ documents with 2-level value containers remain within `serde_json`’s default 128-level recursion limit).
- **File size doesn't predict memory use.** Raw input, parsed objects, runtime nodes and export snapshots can all exist in memory at once. See `test/capacity/README.md` for measured figures.
