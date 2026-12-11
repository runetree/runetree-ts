---
title: RTJ file format
description: "Wire-format reference for .rtj files: root envelope, numeric rune IDs, record metadata, validation pipeline, round-trip preservation, JSON Schemas, and RTJ v1 contract identity."
section: trees
keywords: [rtj, format, envelope, json schema, rtInfo, dataInfo, validation, round-trip, v1, specification]
---

# RTJ file format

An **RTJ** (RuneTree JSON) file is a single UTF-8 JSON document stored with the `.rtj` extension. It embeds its `RuneSet` alongside its records so a conforming RTJ implementation can validate the records without fetching an external schema. Ordinary JSON parsers can inspect the file, while full validation additionally enforces RTJ definition, field, placement, and count rules.

This page is the wire-format reference. For loader APIs, trust boundaries, `expect`, and schema-only workflows, see [Saving, loading, and trust boundaries](persistence.md). For release guarantees and portability evidence boundaries, see [Compatibility](../reference/compatibility.md).

## What a file contains

The root object has four required members and one optional member:

| Member | Contents |
| --- | --- |
| `$id` | Always `https://schemas.runetree.dev/rtj/v1/runetree-schema.json`. Identifies the document schema. |
| `rtInfo` | Document metadata: `name`, `uniqId`, `created`, and `modified` (Unix milliseconds). |
| `runeSet` | The embedded RuneSet (`$id`: `https://schemas.runetree.dev/rtj/v1/rune-set-schema.json`, `rtInfo`, `fields`, `runes`, `version`). |
| `data` | Ordered root records (`[]` in a schema-only document). |
| `lang` | Optional BCP 47 language tag (at most 64 characters) or `""`. |

The [README example](../../README.md#install-and-run) produces this `data` section:

```json
"data": [
  {
    "rune": 2,
    "stave": "weekend",
    "name": "Weekend chores",
    "branches": [
      { "rune": 1, "stave": "rtIdx0", "title": "Buy groceries", "done": true }
    ]
  }
]
```

Each record identifies its rune type with `rune` and its key with `stave`; field values sit beside them and ordered children sit in `branches`. On disk, `rune` is the rune's **numeric ID** from `runeSet.runes`. Tree live-add methods accept symbolic rune names, whereas file-shaped APIs such as `tryInstantiateDataDocument` require numeric IDs (look them up with `runeSet.runes.find((r) => r.name === "taskList").id`).

### Document and record `rtInfo`

- **Document `rtInfo.name`:** Nonempty well-formed Unicode display label, independent of filenames. Timestamps (`created`, `modified`) use the inclusive `timestamp-ms` range and preserve supplied ordering.
- **Record `rtInfo` (`dataInfo: true`):** When a rune enables `dataInfo: true`, each record carries its own `rtInfo` (`name`, `uniqId`, `created`, `modified`) with `name` equal to the record's `stave`. Stored files must include it: portable readers reject such a record without `rtInfo` (`record.info.required`) and never generate metadata while reading, so reading the same file twice gives the same result. Writers always emit it. Editing APIs generate it and update `modified` on edits (see [Record metadata on edits](editing.md#record-metadata-on-edits)). On runes without `dataInfo`, supplied valid record `rtInfo` is validated, dropped on load, and not exported. Malformed record `rtInfo` is rejected on every rune.

Document and RuneSet `rtInfo.uniqId` values are hyphenated UUIDv4 strings. Record `rtInfo.uniqId` uses only the **canonical 22-character unpadded Base64url encoding of all 128 UUIDv4 bits**, with valid version/variant bits and zero unused tail bits. It is compact, not truncated, and a hyphenated UUID is rejected in record metadata. Use `createInfoJD(stave, true)` for manually supplied record metadata. A Rune definition only declares the `dataInfo` policy; the metadata is stored on its records, whose metadata names match their staves.

Writers should keep metadata identities distinct across the document, embedded RuneSet and all records with `rtInfo`. Readers, including TypeScript, are not required to scan for duplicate IDs, reject them or regenerate them. Duplicate metadata IDs alone do not invalidate an otherwise valid file. Applications that require uniqueness must enforce it, comparing decoded UUID bits across compact/hyphenated forms and letter case. This recommendation does not require arbitrary user UUID field values to be unique. Sibling stave uniqueness remains a separate enforced structural rule.

## How a file is checked

Loading an untrusted file through `tryParsePortableRuneTree` applies these checks in order and returns a failed `Result` instead of throwing:

| Check | What it rejects | Typical result |
| --- | --- | --- |
| Input size | More bytes than `maxBytes` (default 32 MiB, ceiling 128 MiB). Raw text/bytes only. | `processing_limit`, rule `limit.bytes` |
| Text encoding | Malformed UTF-8, repeated leading BOMs or a BOM after initial JSON whitespace. One BOM at offset zero is accepted. | `invalid_jd`, rule `json.utf8` |
| JSON syntax | Invalid JSON grammar. | `json_conversion`, rule `json.syntax` |
| Duplicate members | Repeated decoded object member names, including equivalent escaped spellings. | `duplicate_key`, rule `json.duplicate-member` |
| Schema identity | Missing or unsupported `$id`. | `invalid_jd`, rule `schema.id` |
| Representation | Unknown members, wrong member types, and unpaired UTF-16 surrogates. | `invalid_jd`, rule `portable.shape` (with path), or `data_structure` |
| Processing budgets | Too many records, depth, collection entries, string length, or value nodes ([Limits](../reference/limits.md#2-document-processing-limits)). | `processing_limit`, `limit.*` rules |
| RuneSet and records | Invalid definitions (including [contradictory field constraints](../runesets/fields.md#contradictory-definitions)), unknown rune IDs, placement, cardinality, and field values. | `invalid_jd`, rule `doc.build` or `doc.runeset.init`, with the specific rule in `error.cause` |
| Expected RuneSet | Embedded RuneSet differs from application-supplied `expect`. | `runeset_mismatch` with the first differing path |

For record failures, the top-level error names the document and `error.cause` carries the specific chain—for example `doc.build` → `record.build` (`stave=rtIdx0`) → `record.field.invalid` (`rune=task key=done type=bool`). See [Error rules](../reference/errors.md).

## What a save preserves

Exporting and reloading preserves semantic content: root and branch order, each record's `rune` and `stave`, stored field values, the RuneSet, and valid supplied metadata (record `rtInfo` only on runes with `dataInfo: true`). Canonical exports omit default rune properties (`minCount: 0`, `maxCount: 0`, `childKeys: "named"`).

Byte-level output can differ from files written elsewhere: RuneTree emits object members in its own order, never writes a BOM, and leaves indentation/line endings to your `JSON.stringify` options. Compare RTJ documents by content, not raw bytes. A file written by `runetree` reloads and re-serializes identically under the same `JSON.stringify` options.

## JSON Schema resources

The package exports two draft-07 JSON Schemas (identical to the hosted `schemas.runetree.dev` v1 bytes):

- `runetree/schema/runetree-schema.json` ([source](../../src/schema/runetree-schema.json)) — envelope and record frame shape
- `runetree/schema/rune-set-schema.json` ([source](../../src/schema/rune-set-schema.json)) — RuneSet definition shape

These schemas check envelope and declaration shape only; they do not replace library semantic validation of placement, cardinality, unique sibling staves, contiguous indexed children, or field constraints.

## Versions and the RTJ v1 contract

Four separate identifiers apply to an RTJ file—keep them distinct when describing compatibility:

| Identifier | Current value | Where it appears |
| --- | --- | --- |
| Package version | `0.9.5-beta.2` | `runetree` npm package (`VERSION`). Identifies this implementation, not the format. |
| Format version | `1` | JSON Schema resource `$comment` metadata. No `formatVersion` member exists in document data. |
| Specification revision | `rtj-v1-2026-12-12` | Frozen in `public-schemas`; adopted candidate `rtj-v1-2026-12-10`. |
| RuneSet version | Author-chosen integer | `runeSet.version`, compared by `versionPolicy`. Independent of package and format versions. |

RTJ v1 is frozen as `rtj-v1-2026-12-12`, adopting candidate `rtj-v1-2026-12-10` without semantic changes. The earlier prepared December 9 freeze claims never took effect. The normative [release specification](https://github.com/runetree/public-schemas/blob/main/spec/rtj/v1/specification.md), [contract manifest](https://github.com/runetree/public-schemas/blob/main/rtj/v1/contract.json), [revision record](https://github.com/runetree/public-schemas/blob/main/rtj/v1/revision.json), and [maintenance process](https://github.com/runetree/public-schemas/blob/main/spec/rtj/v1/maintenance.md) live in `public-schemas`. Local revision metadata does not establish independent-language exchange or imply npm publication; see [Compatibility](../reference/compatibility.md#portability-and-qualified-implementations).

## Defaults and canonical exports

Canonical exports write the shortest form of each definition; reading a shortened file restores the same effective rules:

- **Versions:** `runeSet.version` is a positive safe integer. An omitted version means `1`, and exports omit `1`.
- **Language:** a missing or empty `lang` means `en`; document and RuneSet exports omit `en`.
- **Placement:** omitted `parentIds`, `[]` and `[0]` all mean root-only placement and export without `parentIds`. Omitted `childIds` or `extendIds` mean no children or bases; omitted `fields` means only the built-in `rune` and `stave` fields.
- **Omitted on export:** empty optional arrays and maps, `false` declaration flags, zero structural counts, `childKeys: "named"` and empty `branches`. `maxCount: 0` still means unlimited. Required envelope arrays stay present even when empty.
- **Names:** field keys such as `fields` or `entity` carry no legacy restrictions. The reserved names in [Limits](../reference/limits.md#3-names-keys-and-metadata), including `toJSON`, are rejected when the declaration is validated.

Every public exporter, including standalone RuneSets and schema-only documents, applies the same normalization; internal snapshots may keep defaults. Export–reload cycles keep the effective rules, stored values, metadata policy, and record and value-array order.

Next: [Saving, loading, and trust boundaries](persistence.md) · [Limits](../reference/limits.md) · [Compatibility](../reference/compatibility.md) · [Documentation index](../README.md).
