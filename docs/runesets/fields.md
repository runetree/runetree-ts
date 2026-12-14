---
title: Field types and constraints
description: Complete reference for all 26 built-in RuneTree field types, 14 constraint keywords, contradiction checks, collection enums, and value modeling patterns.
section: runesets
keywords: [field, types, constraints, enum, const, vec2, vec3, vec4, uuid, uuid-v7, date, base64url, hex, int32, uint32, safe-int, null]
---

# Field types and constraints

This reference covers all 26 built-in field types in `runetree`. A field's `type` defines its accepted values; its optional `constraint` further restricts those values. Constraints cannot widen a type's built-in range or change its representation.

## Constraint groups

The type tables below use these groups to list compatible constraint keywords:

| Group | Keywords | Applies to |
| --- | --- | --- |
| Numeric | `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf` | The scalar number |
| String | `minLength`, `maxLength` | The scalar string, measured in Unicode code points |
| Array | `minItems`, `maxItems`, `uniqueItems` | The whole variable-length array |
| Dictionary | `minProperties`, `maxProperties` | The number of entries in the whole dictionary |
| Choice | `enum`, `const` | Scalar value; `enum` also checks each numeric/string collection member |

Only compatible keywords are accepted in a field definition. Vectors (`vec2`, `vec3`, `vec4`) and the system types `rune` and `stave` reject every constraint keyword; omit `constraint`. For every field type, a supplied `constraint` object must contain at least one compatible keyword; empty `{}` is invalid. If there are no constraints, omit the property. `const` is forbidden for all arrays, vectors, and dictionaries. `enum` is forbidden for boolean collections and vectors; for numeric/string arrays and dictionaries it checks every member value. Scalar `enum` and `const` still compare the whole scalar value. Other keywords retain their type-specific applicability: for example, `minimum` on `str` or `maxLength` on `ary-str` is a definition error.

## Scalar field types

| Type | `RuneFieldType` constant | Built-in value rules | Compatible groups |
| --- | --- | --- | --- |
| `bool` | `BOOLEAN` | A JavaScript boolean: `true` or `false`. Strings such as `"true"` are invalid. | Choice |
| `numb` | `NUMBER` | Any finite JavaScript number. Rejects `NaN` and positive/negative infinity. | Numeric, Choice |
| `int32` | `INT32` | Integer from −2,147,483,648 through 2,147,483,647. | Numeric, Choice |
| `uint32` | `UINT32` | Integer from 0 through 4,294,967,295. | Numeric, Choice |
| `safe-int` | `SAFE_INT` | Integer from −9,007,199,254,740,991 through 9,007,199,254,740,991 (`Number.isSafeInteger`). | Numeric, Choice |
| `enum-int` | `ENUM_INT` | An integer in a mandatory, nonempty `constraint.enum` list. Every choice must be an integer; at most 64 choices. | Numeric, Choice |
| `timestamp-ms` | `TIMESTAMP_MS` | Integer milliseconds from −8,640,000,000,000,000 through 8,640,000,000,000,000, the JavaScript `Date` range. | Numeric, Choice |
| `str` | `STRING` | A well-formed Unicode string; empty strings are allowed unless constrained. | String, Choice |
| `date` | `DATE` | A real calendar date in `YYYY-MM-DD` form, years 0001–9999. Month lengths and Gregorian leap years are checked. | String, Choice |
| `uuid` | `UUID` | A 36-character hyphenated UUID v4 with RFC variant bits, or the all-zero UUID (`00000000-0000-0000-0000-000000000000`). Hex letters are case-insensitive. | String, Choice |
| `uuid-v7` | `UUID_V7` | Exactly 36 ASCII characters in hyphenated UUID v7 layout with RFC variant nibble 8, 9, a, or b. Case-insensitive hex; supplied case is preserved. The all-zero and all-ones UUIDs are rejected. | String, Choice |
| `hex` | `HEX` | An even-length string of hexadecimal digits (`0–9`, `a–f`, `A–F`). Empty string allowed. | String, Choice |
| `base64url` | `BASE64URL` | Canonical unpadded Base64url using `A–Z`, `a–z`, `0–9`, `-`, `_`. Length modulo 4 cannot be 1; unused trailing bits must be zero. Empty string allowed. | String, Choice |

String constraints on `date`, `uuid`, `uuid-v7`, `hex`, and `base64url` measure the stored text, not decoded bytes or a parsed value. Numeric constraints on `timestamp-ms` measure milliseconds.

`uuid-v7` validates representation only, with no clock, timestamp plausibility, uniqueness, reference resolution, generation, or conversion. `enum` and `const` compare case-sensitively. User fields of type `uuid` accept UUID v4 or the all-zero UUID. Stored metadata identities must be UUID v4 and never all-zero: document and RuneSet metadata use hyphenated UUIDs, while node metadata uses the canonical 22-character Base64url encoding. Runtime constructors and editing APIs treat a supplied all-zero identity as a request to create new metadata; portable file loaders reject it. Malformed supplied node metadata is rejected even when `dataInfo` is false; only valid metadata is discarded when tracking is disabled.

### Encoded content and application safety

For `base64url` and `hex`, RuneTree validates the encoding representation and supported constraints. It does not decode, inspect, sanitize, or certify the safety of the encoded content. A valid RuneTree document may contain untrusted content; encoding provides neither encryption nor a guarantee that decoded bytes are safe to use.

Applications are responsible for how they use decoded content, including validation appropriate to its intended use, safe rendering or file handling, and limits on decoded or decompressed data. Limits on stored strings do not bound decompressed payload sizes.

## Array and vector field types

| Type | `RuneFieldType` constant | Built-in value rules | Compatible groups |
| --- | --- | --- | --- |
| `ary-bool` | `BOOLEAN_ARRAY` | Array of booleans. | Array |
| `ary-num` | `NUMBER_ARRAY` | Array of finite numbers. | Array, `enum` |
| `ary-str` | `STRING_ARRAY` | Array of well-formed Unicode strings. | Array, `enum` |
| `ary-safe-int` | `SAFE_INT_ARRAY` | Array of safe integers, each in ±9,007,199,254,740,991. | Array, `enum` |
| `vec2` | `VEC2` | Array of exactly 2 finite numbers. | None |
| `vec3` | `VEC3` | Array of exactly 3 finite numbers. | None |
| `vec4` | `VEC4` | Array of exactly 4 finite numbers. | None |

Arrays must be dense ordinary arrays with own enumerable data entries, no holes, and no extra properties. The `ary-*` types allow empty arrays unless constrained. Vectors always have their fixed width and reject all constraint keywords, including `minItems`, `maxItems`, and `uniqueItems`. Repeated components are valid (`[0, 0]`, `[1, 0, 0]`). `required` remains a separate field property controlling presence.

Count and uniqueness constraints apply to the whole array. On numeric/string arrays, `enum` instead checks each element. For example, `maxItems` limits the number of strings in `ary-str`; it does not limit each string's length. Numeric bounds cannot be attached to `ary-num` to restrict its members.

<a id="record-field-types"></a>

## Dictionary field types

A dictionary is a string-keyed field value, not a tree node. The `obj-*` types hold dictionaries of primitive values. API constants retain their `*_RECORD` names, and TypeScript describes these values with `Record<string, T>`.

| Type | `RuneFieldType` constant | Built-in value rules | Compatible groups |
| --- | --- | --- | --- |
| `obj-bool` | `BOOLEAN_RECORD` | String-keyed dictionary of booleans. | Dictionary |
| `obj-num` | `NUMBER_RECORD` | String-keyed dictionary of finite numbers. | Dictionary, `enum` |
| `obj-str` | `STRING_RECORD` | String-keyed dictionary of well-formed Unicode strings. | Dictionary, `enum` |
| `obj-safe-int` | `SAFE_INT_RECORD` | String-keyed dictionary of safe integers, each in ±9,007,199,254,740,991. | Dictionary, `enum` |

Dictionary values must have `Object.prototype` or a null prototype and own enumerable data properties. Symbol keys and accessors are rejected. Keys must be well-formed Unicode and cannot be `toJSON`, `__proto__`, `constructor`, or `prototype`. Dictionary member keys do not use the field-key identifier pattern. Empty dictionaries are allowed unless constrained.

`minProperties` and `maxProperties` count entries. `enum` on numeric/string dictionaries checks each property value, not property names. Other per-member constraints are not supported. These types store primitive members, not nested objects or arrays.

## Identity field types

These two system-oriented types are also available on application fields. Their value validators and document structure rules are separate checks; using either type does not perform reference lookup. They remain system types there, so like vectors they accept no `constraint`: declare `str`, `int32` or another general type when a field needs bounds or choices.

| Type | `RuneFieldType` constant | Built-in value rules | Compatible groups |
| --- | --- | --- | --- |
| `stave` | `KEY` | A 2–64-character ASCII identifier. Starts with a letter, `_`, or `$`; remaining characters may also include digits and `-`, but the final character cannot be `-`. Rejects `__proto__`, `constructor`, and `prototype`. | None |
| `rune` | `ID` | A finite integer at the type-validator level, including negative values and values outside 1–63. A node's actual `rune` identity must separately resolve to a declared Rune ID 1–63. | None |

RuneTree generates the required identity fields `rune` (field ID 0) and `stave` (field ID 1). User field definitions use IDs 2–127; IDs 0 and 1 are reserved. Because both are always present, a Rune's `fields` may list 0 or 1 once: they are ignored and never exported (a repeated reference is still rejected). Node staves additionally follow structural rules such as sibling uniqueness and generated `rtIdx0`, `rtIdx1`, … keys for indexed children. See [Runes and structures](runes.md) and [Limits](../reference/limits.md).

## Constraint definitions and behavior

| Keyword | Valid definition | Effect on a present compatible value |
| --- | --- | --- |
| `minimum` | Finite number | Value must be greater than or equal to the bound. |
| `maximum` | Finite number | Value must be less than or equal to the bound. |
| `exclusiveMinimum` | Finite number | Value must be strictly greater than the bound. |
| `exclusiveMaximum` | Finite number | Value must be strictly less than the bound. |
| `multipleOf` | Finite number greater than zero | Value must satisfy RuneTree's scale-to-integer divisibility check. |
| `minLength` | Nonnegative safe integer | String must have at least this many Unicode code points. |
| `maxLength` | Nonnegative safe integer | String must have at most this many Unicode code points. |
| `minItems` | Nonnegative safe integer | Variable-length array must have at least this many entries. |
| `maxItems` | Nonnegative safe integer | Variable-length array must have at most this many entries. |
| `uniqueItems` | Boolean | When `true`, duplicate values in variable-length arrays are rejected; `false` adds no restriction. |
| `minProperties` | Nonnegative safe integer | Dictionary must have at least this many entries. |
| `maxProperties` | Nonnegative safe integer | Dictionary must have at most this many entries. |
| `enum` | Array of 1–64 primitive choices | Whole scalar (or each collection member) must equal one choice, including primitive type. |
| `const` | One primitive | Scalar must equal the constant, including primitive type. All collections reject this keyword. |

All supplied constraints must pass together. Unknown keywords are rejected, including `pattern`, `format`, `items`, `properties`, and `additionalProperties`.

### Contradictory definitions

A field definition that no value could ever satisfy because of a plain contradiction is an invalid declaration. The RuneSet (and any document or schema-only document embedding it) is rejected when it loads, even if the field is optional and never used. The error code is `invalid_jd`; the innermost error's context is `jdType: "RuneField.<key>"`, its `context.rule` is one of the `constraint.*` rules in [Error rules](../reference/errors.md#area-constraint), and `context.args.key` names the field.

| Rule | Rejected example | Innermost error message |
| --- | --- | --- |
| A minimum count may not exceed its maximum (`minLength`/`maxLength`, `minItems`/`maxItems`, `minProperties`/`maxProperties`) | `{minLength: 5, maxLength: 3}` | `[runetree] constraint.count.order: key=title minKey=minLength min=5 maxKey=maxLength max=3` |
| Numeric bounds, together with the type's own range, must leave at least one number. Exclusive bounds count: equal bounds are empty when either is exclusive. | `{minimum: 10, maximum: 5}`; `{minimum: 5, exclusiveMaximum: 5}`; `int32` with `{minimum: 3e9}` | `[runetree] constraint.range.empty: key=count type=int32 lower="minimum 3000000000" upper="the int32 range"` |
| `uuid` and `uuid-v7` are always 36 characters and `date` is always 10; length bounds must allow that length. | `uuid` with `{maxLength: 10}` | `[runetree] constraint.length.fixed: key=id type=uuid length=36` |
| `const` must be a valid value of the type and satisfy every other keyword, including `enum`. | `int32` with `{const: 1.5}`; `{const: "ab", minLength: 3}` | `[runetree] constraint.const.unsatisfied: key=code value="\"ab\"" keyword=minLength` |
| Every scalar `enum` choice must satisfy its type and the other keywords, including const. Every collection choice must satisfy the member type, even when empty collections are permitted. | `{enum: ["ab", "cd"], minLength: 3}`; `ary-num` with `{enum: ["a"], minItems: 1}` | `[runetree] constraint.enum.none: key=status type=str` |

Equal bounds remain valid (`{minLength: 3, maxLength: 3}`, `{minimum: 5, maximum: 5}`). The code-first builder in `runetree-utils/builder` does not adjust its defaults to fit: a string field declared with `max: 0` keeps the default `minLength: 1` and is rejected (`[runetree] builder.field.length-default: key=note min=1 max=0`); declare `min: 0` as well.

### Additional bounded contradiction checks

Definition loading also rejects integer intervals with no integer; hex/Base64url length windows with no valid representation; and unique arrays whose minimum exceeds their finite member domain. For example, three unique booleans or three unique strings selected from two enum choices are impossible. Invalid enum alternatives are rejected individually rather than ignored.

General satisfiability involving multipleOf is not required. A positive finite divisor remains a valid declaration even if a particular pair or interval fails evaluation. No exact-decimal simplification is substituted for the adopted policy.

Numeric interval checks use finite representable binary64 values. Exclusive bounds advance to the adjacent representable value before checking for an empty interval; integer types also require a representable integer. For example, the open interval `(9007199254740992, 9007199254740994)` is empty in binary64, and no finite value exceeds `Number.MAX_VALUE`. These declarations reject even when the field is optional and unused.

### Adopted cross-library multipleOf policy

Scale-to-Integer was adopted across RuneTree libraries on November 15, 2026 and clarified on November 18. The alignment record `public-schemas/conformance/notes/multipleof-cross-library-alignment.md` documents historical reader alignment for TypeScript, C#, Go, Rust, Python and Java. It is an established interoperability decision, not a TypeScript-only workaround; historical results do not qualify a new artifact. The authoritative RTJ contract contains the complete normative procedure under "Adopted cross-library multipleOf policy" in `public-schemas/spec/rtj/v1/candidate.md`.

`multipleOf` retains that binary64 Scale-to-Integer procedure: when both operands are safe integers, check their exact integer remainder directly. Otherwise fractional digits are zero for integers and nonzero magnitudes below 10^-6; other operands use the shortest fixed-point digit count independent of native formatter defaults or input exponent spelling. Compute the scale and products in binary64 (round-to-nearest, ties-to-even), then round products to integers with halfway ties toward positive infinity (including −1.5 becoming −1). Require safe-integer scaled operands and a nonzero scaled divisor, then check integer remainder. Thus 0.3/0.1 passes, 0.31/0.1 fails, 5e-324/1 and 1e-7/1 pass after rounding to zero, 1e-7/1e-7 fails because the scaled divisor is zero, and 1e21/1 fails the safe-integer guard. These results are intentional. Neither native floating-point remainder alone nor exact-decimal divisibility is interchangeable with this procedure; positive finite divisors are not restricted to safe integers.

Canonical public exports remove minLength/minItems/minProperties equal to zero and uniqueItems equal to false. If no keywords remain, omit constraint. Duplicate enum choices export once in first-occurrence order. Meaningful false, zero and empty stored values remain unchanged.

The [TypeScript multipleOf equivalence note](../reference/multipleof-equivalence.md) explains the ECMAScript shortcut and its independent exact-binary64 tests, with the measured scope and limitations. It does not change the adopted policy.

`uniqueItems` uses canonical JSON equality: array order matters, object key order does not, and primitive types remain distinct. Current built-in array types contain only primitives.

### Choice constraints and collections

`enum` entries and `const` must be strings, booleans, or finite numbers. Null, arrays, and objects are forbidden. Strings must be well-formed Unicode. Each `enum` string is limited to 64 code points; a `const` string is limited to 256 code points.

Choices never override the field type: `{enum: [1, "1"]}` on `numb` is an invalid declaration because the string choice cannot be used. For `enum-int`, `enum` is mandatory and contains only integers. A string choice on `ary-num` is likewise invalid even if the collection could be empty.

```ts
// Field definitions referenced by a Rune:
{ id: 2, key: "tags", type: "ary-str", constraint: { enum: ["red", "blue"] } }
{ id: 3, key: "levels", type: "obj-num", constraint: { enum: [1, 2, 3] } }

// Assuming node is a valid RuneData using those fields:
node.setKey("tags", ["red", "blue"]).ok; // true
node.setKey("tags", ["red", "green"]).ok; // false; stored value unchanged
node.setKey("levels", { primary: 1, secondary: 3 }).ok; // true
node.setKey("levels", { primary: 4 }).ok; // false
```

The same member-level `enum` rule applies to `ary-num`, `ary-safe-int`, `obj-str`, and `obj-safe-int`. Dictionary keys are unrestricted by `enum`; only property values are checked. Duplicate allowed values remain valid unless an array also sets `uniqueItems: true`. Empty arrays and dictionaries satisfy membership because they contain no disallowed values—use `minItems` or `minProperties` to require members.

These definitions are rejected immediately, even when the field is absent:

```ts
{ type: "ary-str", constraint: { const: "red" } } // const forbidden on all collections
{ type: "obj-bool", constraint: { enum: [true] } } // enum forbidden on boolean collections
{ type: "ary-bool", constraint: { enum: [true, false] } } // same
{ type: "vec3", constraint: { enum: [-1, 0, 1] } } // all constraint keywords forbidden on vectors
```

Primitive collections deliberately provide a compact field value with a limited constraint vocabulary. When each member needs its own numeric bounds, string lengths, required fields, or richer structure, model the members as child nodes and put those constraints on their fields.

### Presence and processing limits

`required` is a field property, not a constraint keyword. It defaults to `false` in RuneSet JSON and `typedRuneSet`, and to `true` in the `runetree-utils/builder` shorthand (see the [runetree-utils builder guide](https://github.com/runetree/runetree-ts-utils/blob/main/docs/builder.md)). Optional fields may be absent even when they have `const`, `enum`, or a positive minimum length/count. Required fields must be present; `const` and `enum` do not insert defaults.

`null` is not a valid stored field value. Absence is the document model's representation of an optional value that has not been supplied; edit APIs accept `undefined` to remove an optional field. If your application must distinguish unknown, explicitly cleared, and not-applicable states, model that with an explicit status field or node structure.

Every stored value must also fit the document's processing limits (defaults: 4,096 collection entries and 1,048,576 UTF-16 code units per string, plus aggregate string and value budgets). Note that constraint string lengths count **Unicode code points**, while processing string limits count **UTF-16 code units**. See [Limits](../reference/limits.md).

### References between nodes

RuneTree enforces parent/child relationships in the document tree. A field containing a UUID, stave, or path is still just a field value, not a foreign key: core does not check that its target exists, enforce unique UUID values across nodes, rewrite references when targets move or disappear, or cascade deletions. Assign a stable application ID field when identity must survive renames, moves, or indexed-list renumbering.

## Example field definitions

These entries belong in a raw RuneSet's `fields` array; a Rune must reference their IDs to use them:

```json
[
  {"id": 2, "key": "score", "type": "numb", "required": true,
    "constraint": {"minimum": 0, "maximum": 100, "multipleOf": 0.5}},
  {"id": 3, "key": "title", "type": "str",
    "constraint": {"minLength": 1, "maxLength": 80}},
  {"id": 4, "key": "tags", "type": "ary-str",
    "constraint": {"maxItems": 10, "uniqueItems": true}},
  {"id": 5, "key": "flags", "type": "obj-bool",
    "constraint": {"maxProperties": 16}},
  {"id": 6, "key": "status", "type": "enum-int",
    "constraint": {"enum": [0, 1, 2]}}
]
```

## Value modeling recipes

Existing field types and constraints express common domain types without additional built-in validators:

| Value type | Field type | Constraint |
| --- | --- | --- |
| Percentage (0–100) | `numb` | `{minimum: 0, maximum: 100}` |
| Nonnegative safe integer | `safe-int` | `{minimum: 0}` |
| Byte (0–255) | `uint32` | `{maximum: 255}` |
| SHA-256 digest in hex | `hex` | `{minLength: 64, maxLength: 64}` |
| RGB color, such as `FF8800` | `hex` | `{minLength: 6, maxLength: 6}` |
| RGBA color, such as `FF8800CC` | `hex` | `{minLength: 8, maxLength: 8}` |
| RGB or RGBA color | `hex` | `{minLength: 6, maxLength: 8}` |
| Nonempty string | `str` | `{minLength: 1}` |
| String enum | `str` | `{enum: ["red", "green", "blue"]}` |

Hex colors omit the `#` prefix (add `#` when displaying). For RGB/RGBA, the built-in even-length rule excludes seven-digit values, so lengths 6–8 accept only six or eight hex digits.

### Exact integer and decimal strings

Use `str` to store exact integer or decimal strings beyond the safe-integer range. Supply them as strings from the start (converting an already-rounded number loses precision). RuneTree validates the string and its length/choice constraints; your application owns any additional 64-bit integer or decimal syntax checks on load and write.

## Implementation references

- [Type names and fixed constants](../../src/core/statics.ts)
- [Built-in value checks](../../src/core/field-types.ts) and [primitive collection checks](../../src/core/primitive-collections.ts)
- [Constraint compatibility and definition validation](../../src/core/restrict.ts)
- [Constraint evaluation](../../src/core/constraints.ts)
- [Contradictory-definition checks](../../src/core/constraint-consistency.ts)
- [Field construction and validation](../../src/classes/rune-field.ts)

[Authoring RuneSets](runesets.md) · [Runes and structures](runes.md) · [Limits](../reference/limits.md) · [Documentation index](../README.md).
