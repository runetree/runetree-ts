# Field types and constraints

This reference covers all 26 built-in field types in RuneTree Core 0.9.4-alpha.1. A field's `type` defines its accepted values; its optional `constraint` further restricts those values. Constraints cannot widen a type's built-in range or change its representation.

## Constraint groups

The type tables below use these groups to list compatible constraint keywords:

| Group | Keywords | Applies to |
| --- | --- | --- |
| Numeric | `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf` | The scalar number |
| String | `minLength`, `maxLength` | The scalar string, measured in Unicode code points |
| Array | `minItems`, `maxItems`, `uniqueItems` | The whole variable-length array |
| Record | `minProperties`, `maxProperties` | The number of entries in the whole record |
| Choice | `enum`, `const` | Scalar value; `enum` also checks each numeric/string collection member |

Only compatible keywords are accepted in a field definition. Vectors (`vec2`, `vec3`, `vec4`) reject every constraint keyword; omit `constraint` or use an empty `{}`. `const` is forbidden for all arrays, vectors and records. `enum` is forbidden for boolean collections and vectors; for numeric/string arrays and records it checks every member value. Scalar `enum` and `const` still compare the whole scalar value. Other keywords retain their type-specific applicability: for example, `minimum` on `str` or `maxLength` on `ary-str` is a definition error.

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
| `uuid` | `UUID` | A 36-character hyphenated UUID v4 with RFC variant bits, or the nil UUID. Hex letters are case-insensitive. | String, Choice |
| `uuid-v7` | `UUID_V7` | Exactly 36 ASCII characters in hyphenated UUID v7 layout with RFC variant nibble 8, 9, a or b. Case-insensitive hex; supplied case is preserved. Nil and max are rejected. | String, Choice |
| `hex` | `HEX` | An even-length string of hexadecimal digits (`0–9`, `a–f`, `A–F`). Empty string allowed. | String, Choice |
| `base64url` | `BASE64URL` | Canonical unpadded Base64url using `A–Z`, `a–z`, `0–9`, `-`, `_`. Length modulo 4 cannot be 1; unused trailing bits must be zero. Empty string allowed. | String, Choice |

String constraints on `date`, `uuid`, `uuid-v7`, `hex` and `base64url` measure the stored text, not decoded bytes or a parsed value. Numeric constraints on `timestamp-ms` measure milliseconds.

`uuid-v7` validates representation only, with no clock, timestamp plausibility, uniqueness, reference resolution, generation or conversion. `enum` and `const` compare case-sensitively. Existing `uuid` and metadata identity rules remain UUID v4 or nil.

### Encoded content and application safety

For `base64url` and `hex`, RuneTree validates the encoding representation and supported constraints. It does not decode, inspect, sanitize or certify the safety of the encoded content. A valid RuneTree document may contain untrusted content; encoding provides neither encryption nor a guarantee that decoded bytes are safe to use.

Applications are responsible for how they use decoded content, including validation appropriate to its intended use, safe rendering or file handling, and limits on decoded or decompressed data. Apply output encoding or sanitization appropriate to the destination when needed; there is no universal sanitization step that makes content safe for every use. Limits on stored strings do not bound decompressed payload sizes.

## Array and vector field types

| Type | `RuneFieldType` constant | Built-in value rules | Compatible groups |
| --- | --- | --- | --- |
| `ary-bool` | `BOOLEAN_ARRAY` | Array of booleans. | Array |
| `ary-num` | `NUMBER_ARRAY` | Array of finite numbers. | Array, enum |
| `ary-str` | `STRING_ARRAY` | Array of well-formed Unicode strings. | Array, enum |
| `ary-safe-int` | `SAFE_INT_ARRAY` | Array of safe integers, each in ±9,007,199,254,740,991. | Array, enum |
| `vec2` | `VEC2` | Array of exactly 2 finite numbers. | None |
| `vec3` | `VEC3` | Array of exactly 3 finite numbers. | None |
| `vec4` | `VEC4` | Array of exactly 4 finite numbers. | None |

Arrays must be dense ordinary arrays with own enumerable data entries, no holes, and no extra properties. The `ary-*` types allow empty arrays unless constrained. Vectors always have their fixed width and reject all constraint keywords, including `minItems`, `maxItems` and `uniqueItems`. Repeated components are valid: `[0, 0]` and `[1, 0, 0]` pass their respective vector type checks. `required` remains a separate field property controlling presence.

Count and uniqueness constraints apply to the whole array. On numeric/string arrays, `enum` instead checks each element. For example, `maxItems` limits the number of strings in `ary-str`; it does not limit each string's length. Numeric bounds cannot be attached to `ary-num` to restrict its members.



## Record field types

| Type | `RuneFieldType` constant | Built-in value rules | Compatible groups |
| --- | --- | --- | --- |
| `obj-bool` | `BOOLEAN_RECORD` | String-keyed record of booleans. | Record |
| `obj-num` | `NUMBER_RECORD` | String-keyed record of finite numbers. | Record, enum |
| `obj-str` | `STRING_RECORD` | String-keyed record of well-formed Unicode strings. | Record, enum |
| `obj-safe-int` | `SAFE_INT_RECORD` | String-keyed record of safe integers, each in ±9,007,199,254,740,991. | Record, enum |

Records must have `Object.prototype` or a null prototype and own enumerable data properties. Symbol keys and accessors are rejected. Keys must be well-formed Unicode and cannot be `toJSON`, `__proto__`, `constructor` or `prototype`. Record member keys do not use the field-key identifier pattern. Empty records are allowed unless constrained.

`minProperties` and `maxProperties` count entries. `enum` on numeric/string records checks each property value, not property names. Other per-member constraints are not supported. These types store primitive members, not nested records or arrays.



## Identity field types

These two system-oriented types are also available on application fields. Their value validators and document structure rules are separate checks; using either type does not perform reference lookup.

| Type | `RuneFieldType` constant | Built-in value rules | Compatible groups |
| --- | --- | --- | --- |
| `stave` | `KEY` | A 2–64-character ASCII identifier. Starts with a letter, `_` or `$`; remaining characters may also include digits and `-`, but the final character cannot be `-`. Rejects `__proto__`, `constructor` and `prototype`. | String, Choice |
| `rune` | `ID` | A finite integer at the type-validator level, including negative values and values outside 1–63. A record's actual `rune` identity must separately resolve to a declared rune ID 1–63. | Numeric, Choice |

RuneTree generates the required identity fields `rune` (field ID 0) and `stave` (field ID 1). User field definitions use IDs 2–127; IDs 0 and 1 are reserved. Record staves additionally follow structural rules such as sibling uniqueness and generated `rtIdx0`, `rtIdx1`, … keys for indexed children. See [Rune structures](rune-structures.md) and [Limits](limits.md).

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
| `minProperties` | Nonnegative safe integer | Record must have at least this many entries. |
| `maxProperties` | Nonnegative safe integer | Record must have at most this many entries. |
| `enum` | Array of 1–64 primitive choices | Whole value must equal one choice, including its primitive type. |
| `const` | One primitive | Scalar must equal the constant, including its primitive type. All collections reject this keyword. |

All supplied constraints must pass together. Unknown keywords are rejected, including `pattern`, `format`, `items`, `properties` and `additionalProperties`.

### Contradictory definitions

A field definition that no value could ever satisfy because of a plain contradiction is an invalid declaration. The RuneSet (and any document or schema-only document embedding it) is rejected when it loads, even if the field is optional and never used. The error code is `invalid_jd`; the innermost error's context is `jdType: "RuneField.<key>"`, its `context.rule` is one of the `constraint.*` rules in [Error rules](errors.md#area-constraint), and `context.args.key` names the field.

| Rule | Rejected example | Innermost error message |
| --- | --- | --- |
| A minimum count may not exceed its maximum (`minLength`/`maxLength`, `minItems`/`maxItems`, `minProperties`/`maxProperties`) | `{minLength: 5, maxLength: 3}` | `[runetree] constraint.count.order: key=title minKey=minLength min=5 maxKey=maxLength max=3` |
| Numeric bounds, together with the type's own range, must leave at least one number. Exclusive bounds count: equal bounds are empty when either is exclusive. | `{minimum: 10, maximum: 5}`; `{minimum: 5, exclusiveMaximum: 5}`; `int32` with `{minimum: 3e9}` | `[runetree] constraint.range.empty: key=count type=int32 lower="minimum 3000000000" upper="the int32 range"` |
| `uuid` and `uuid-v7` are always 36 characters and `date` is always 10; length bounds must allow that length. | `uuid` with `{maxLength: 10}` | `[runetree] constraint.length.fixed: key=id type=uuid length=36` |
| `const` must be a valid value of the type and satisfy every other keyword, including `enum`. | `int32` with `{const: 1.5}`; `{const: "ab", minLength: 3}` | `[runetree] constraint.const.unsatisfied: key=code value="\"ab\"" keyword=minLength` |
| At least one `enum` choice must be a valid value of the type and satisfy the other keywords. For collections, when a minimum count requires members, at least one choice must be a valid member. | `{enum: ["ab", "cd"], minLength: 3}`; `ary-num` with `{enum: ["a"], minItems: 1}` | `[runetree] constraint.enum.none: key=status type=str` |

Equal bounds remain valid (`{minLength: 3, maxLength: 3}`, `{minimum: 5, maximum: 5}`). `defineRuneSet` does not adjust its defaults to fit: a string field declared with `max: 0` keeps the default `minLength: 1` and is rejected (`[runetree] builder.field.length-default: key=note min=1 max=0`); declare `min: 0` as well.

### Valid but unusable definitions

Some empty ranges need arithmetic or type-specific reasoning to detect. These stay **valid declarations**: the RuneSet loads, but every present value is rejected. An optional field of this kind can never be set. A required field makes its rune impossible to use in valid data (and the `runetree-utils` placeholder helper reports it).

| Case | Example |
| --- | --- |
| An integer type whose bounds contain no integer | `int32` with `{minimum: 0.2, maximum: 0.8}` |
| `multipleOf` with no multiple inside the bounds | `numb` with `{multipleOf: 5, minimum: 1, maximum: 4}` |
| A `hex` length window that contains only odd lengths | `hex` with `{minLength: 3, maxLength: 3}` |
| A `base64url` length window that contains only lengths whose remainder modulo 4 is 1 | `base64url` with `{minLength: 1, maxLength: 1}` |
| `uniqueItems` requiring more items than distinct values exist | `ary-bool` with `{uniqueItems: true, minItems: 3}`; `ary-str` with two `enum` choices, `uniqueItems` and `minItems: 3` |
| Individual `enum` choices that never match (other choices still work) | `numb` with `{enum: [1, "1"]}`: `"1"` can never match |

`multipleOf` scales decimal operands to integers, rounds them, and checks divisibility. Both scaled operands must be safe integers, and the scaled divisor must be nonzero; otherwise validation fails. It is not an approximate floating-point tolerance check.

`uniqueItems` uses canonical JSON equality: array order matters, object key order does not, and primitive types remain distinct. Current built-in array types contain only primitives.

### Choice constraints

`enum` entries and `const` must be strings, booleans or finite numbers. Null, arrays and objects are forbidden. Strings must be well-formed Unicode. Each `enum` string is limited to 64 code points; a `const` string is limited to 256 code points.

Choices never override the field type. For example, `{enum: [1, "1"]}` on `numb` can accept `1` but cannot accept `"1"`. For `enum-int`, the `enum` list is mandatory and must contain only integers. Collection members also retain their declared type: `ary-num` cannot store `"1"`, even if that string appears among the choices.

### Collection examples

```ts
// Field definitions referenced by a Rune:
{id: 2, key: "tags", type: "ary-str", constraint: {enum: ["red", "blue"]}}
{id: 3, key: "levels", type: "obj-num", constraint: {enum: [1, 2, 3]}}

// Assuming node is a valid RuneData using those fields:
node.setKey("tags", ["red", "blue"]).ok; // true
node.setKey("tags", ["red", "green"]).ok; // false; stored value unchanged
node.setKey("levels", {primary: 1, secondary: 3}).ok; // true
node.setKey("levels", {primary: 4}).ok; // false
```

The same membership rule applies to `ary-num`, `ary-safe-int`, `obj-str` and `obj-safe-int`. Record keys are unrestricted by `enum`; only their values are checked. Duplicate allowed values remain valid unless an array also has `uniqueItems: true`.

Empty arrays and records satisfy membership because they contain no disallowed values. Use `minItems` or `minProperties` to require members. `required: true` requires the field to exist, but does not itself require a nonempty collection. Optional fields may be absent; failed edits do not change stored data.

These definitions are rejected immediately, even when the field is absent:

```ts
{type: "ary-str", constraint: {const: "red"}} // const forbidden on all collections
{type: "obj-bool", constraint: {enum: [true]}} // enum forbidden on boolean collections
{type: "ary-bool", constraint: {enum: [true, false]}} // same
{type: "vec3", constraint: {enum: [-1, 0, 1]}} // all constraint keywords forbidden on vectors
```

Container choices such as `{enum: [["red"]]}` or `{const: {enabled: true}}` remain invalid: choices must be primitives. This member-level collection enum behavior is RuneTree-specific, rather than JSON Schema's whole-value enum comparison. Numeric bounds and string length constraints do not become member-level constraints.

Primitive collections deliberately provide a compact field value with a limited constraint vocabulary. When each member needs its own numeric bounds, string lengths, required fields or richer structure, model the members as child records and put those constraints on their fields. Core does not provide arbitrary per-member schemas inside collection fields.

### Presence and processing limits

`required` is a field property, not a constraint keyword. It defaults to `false`. Optional fields may be absent even when they have `const`, `enum` or a positive minimum length/count. Required fields must be present; `const` and `enum` do not insert defaults. Null is not a valid stored field value. Edit APIs can use `undefined` to request removal, subject to `required`.

Absence is the document model's representation of an optional value that has not been supplied. There is no separate stored null state. If an application must distinguish unknown, explicitly cleared and not applicable values, represent those states with an explicit status field or an application-defined record structure. Do not use an empty string or zero as a substitute unless that meaning is part of the application's schema.

Every stored value must also fit the owning document's processing limits. Defaults include 4,096 entries per collection and 1,048,576 UTF-16 code units per string, plus aggregate string and value budgets. Field constraints cannot bypass these limits. Constraint string lengths count Unicode code points, while processing string limits count UTF-16 code units. See [Limits](limits.md) for configuration and ceilings.

### References between records

RuneTree enforces parent/child relationships in the document tree. A field containing a UUID, stave or path is still a field value, not a foreign key: core does not check that its target exists, enforce unique UUID field values across records, rewrite references when targets move or disappear, or cascade deletions.

Applications that need references should define their identity and resolution conventions and maintain reference integrity themselves. Paths identify locations and can change after rename, move or indexed-list edits. For identity that must survive those edits, an application can assign a stable identifier field and resolve it independently of the record's current path.

## Example field definitions

These entries belong in a RuneSet's `fields` array; a Rune must reference their IDs to use them.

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

## Implementation references

- [Type names and fixed constants](../src/core/statics.ts)
- [Built-in value checks](../src/core/field-types.ts) and [primitive collection checks](../src/core/primitive-collections.ts)
- [Constraint compatibility and definition validation](../src/core/restrict.ts)
- [Constraint evaluation](../src/core/constraints.ts)
- [Contradictory-definition checks](../src/core/constraint-consistency.ts)
- [Field construction and validation](../src/classes/rune-field.ts)
- All-type constraint matrix tests: `test/classes/default-field-constraint-matrix.test.mjs`, and contradiction tests: `test/classes/field-constraint-consistency.test.mjs`, in the source checkout (not included in the library package).

## Other value types available by Constraints

Existing field types and constraints can express these useful value types without additional built-in validators.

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

These constraints validate a present value; use `required: true` separately to require the field. The digest definition checks representation and length, not whether the value is the SHA-256 hash of particular data.

Hex color values are stored without the `#` prefix. Applications can add `#` when displaying or using the color. For RGB or RGBA, the built-in even-length rule excludes seven-digit values, so the 6–8 length bounds accept only six or eight hex digits. RGBA stores alpha in the final two digits.

### Application-specific integer and decimal strings

Use `str` to store exact integer and decimal strings, including values beyond the safe-integer range. Supply these values as strings from the start; converting an already rounded number to a string cannot recover lost precision. RuneTree validates the string and its supported constraints. Applications are responsible for additional format and range validation, including signed or unsigned 64-bit bounds and decimal representation rules. Apply those checks when loading documents and before storing values through application write paths. RuneTree does not interpret these strings as numbers or apply numeric constraints to them.
