# Rune structures

For names, values, builder shorthands, purposes, and examples in one table, see the [Rune rule matrix](rune-rule-matrix.md).

Rune structure has three independent properties. Omitted values resolve to minCount=0, maxCount=0 (unlimited), and childKeys="named". The full defaults are simply a **Rune**.

| Common name | minCount | maxCount | childKeys |
|---|---|---|---|
| Rune | 0 | 0 | named |
| Required Rune | 1 | 0 | named |
| Single Rune | 0 | 1 | named |
| Required Single Rune | 1 | 1 | named |
| List Rune | 0 | 0 | indexed |
| Required List Rune | 1 | 0 | indexed |
| Single List Rune | 0 | 1 | indexed |
| Required Single List Rune | 1 | 1 | indexed |

These common names are documentation and UI presets. Store the properties on the Rune definition; do not add a separate preset-name or rule field. Minimum and maximum counts apply globally to instances of that Rune under each eligible parent, including root placements. Single means at most one per parent, not one global instance. Required Single means exactly one.

childKeys controls the Rune's direct children's keys. Its own key is governed by its parent. A Single List Rune permits at most one list container per parent, while that container may contain many entries. Required List variants require containers to exist; they do not require entries inside them. Set minCount=1 on the child Rune to make every existing container nonempty. Required descendants do not cause optional ancestors to exist.

## Builder shorthand

In defineRuneSet declarations, rule is an optional shorthand for a complete structural preset:

| rule value | Common name | minCount | maxCount | childKeys |
|---|---|---|---|---|
| omitted | Rune | 0 | 0 | named |
| req | Required Rune | 1 | 0 | named |
| single | Single Rune | 0 | 1 | named |
| req_single | Required Single Rune | 1 | 1 | named |
| list | List Rune | 0 | 0 | indexed |
| req_list | Required List Rune | 1 | 0 | indexed |
| single_list | Single List Rune | 0 | 1 | indexed |
| req_single_list | Required Single List Rune | 1 | 1 | indexed |

~~~ts
const schema = defineRuneSet("quick", [
  {summary: {rule: "req_single"}},
  {queue: {rule: "req_single_list", canContain: ["entry"]}},
  {entry: {rule: "req", mustBeInside: ["queue"]}}
]);
~~~

Matching explicit minCount/maxCount/childKeys values may accompany rule. Conflicting values are rejected rather than silently overriding the preset. Unknown or malformed shorthand names are rejected. Existing indexed-child and required-cycle checks still apply. Omitting rule gives default Rune behavior; no explicit default shorthand is needed.

This is builder-only syntax. Runtime definitions and portable exports contain only the independent structural properties (with default omission), never rule. Raw RuneSet declarations and schemas do not accept this authoring alias. RuneRulesShorthand is the exported TypeScript union for the seven supported names, and builder model inference resolves them to the corresponding structural types.
## Authoring

~~~ts
import {defineRuneSet} from "runetree";

const schema = defineRuneSet("reading", [
  {queue: {minCount: 1, maxCount: 1, childKeys: "indexed", canContain: ["entry"]}},
  {entry: {minCount: 1, mustBeInside: ["queue"], fields: {title: "str"}}}
]);
~~~

queue is a Required Single List Rune; entry is a Required Rune. Supply a complete initial tree with one queue containing at least one entry. A RuneSet-only constructor cannot create an empty document that violates required roots. Indexed children use contiguous position-derived keys such as rtIdx0; numeric path segments may select them. An indexed Rune must declare one or more permitted child Rune types.

## Nested indexed lists

A Required Single List Rune named Board can index Row instances. Row can itself be a Required List Rune, indexing Required Rune Cell instances. This requires one Board, at least one Row in Board, and at least one Cell in each Row. Setting Row.minCount to 0 permits an empty Board; setting Cell.minCount to 0 permits empty existing Rows. Each maxCount property independently controls instances at its own level.

The [runeStructures example](../examples/runeStructures.rtj) contains all eight presets in its first eight Rune definitions, plus this nested Board/Row/Cell arrangement under requiredSingleListRune. The [workspace](../examples/projectWorkspace.rtj) demonstrates Rune, Required Rune, Single Rune, and Required Single Rune behaviors in application data; the [reading queue](../examples/indexedReadingQueue.rtj) demonstrates List Rune indexing.

## Inheritance and validation

Structural properties are local to each Rune, even when fields and props are inherited. Omission uses the defaults above rather than base values. A derived Rune does not satisfy required occurrences of a different Rune ID. Mandatory-child cycles are rejected at RuneSet validation, including unused cycles; recursion with an optional terminating edge remains valid. Rejected edits preserve state. Atomic restoration validates the complete proposed topology before publishing it.

## Initial release schema contract

The release target is the initial v1 contract. That designation is recorded in the JSON Schema resources' $comment metadata. RuneTree documents, RuneSets, builders, interfaces, and resolved views have no separate formatVersion property or FORMAT_VERSION constant.

Portable files use the existing schema identifiers:

- [RuneTree schema](https://schemas.runetree.dev/rtj/v1/runetree-schema.json)
- [RuneSet schema](https://schemas.runetree.dev/rtj/v1/rune-set-schema.json)

Readers validate these identifiers and the supported declaration shapes. Unknown properties are rejected. Builders may omit envelope identifiers and supply them on export, but reject conflicting supplied identifiers.

RuneSet.version remains its application/domain-schema revision. Canonical exports omit minCount=0, maxCount=0, and childKeys="named"; explicit defaults and omission have identical meaning. A raw `rule` property on a Rune is rejected; builder shorthand is described above.


## Count ranges

Both counts are uint32 integers. Reject negative, fractional, null, boolean, nonfinite, and out-of-range values. A nonzero maxCount must be at least minCount. Use minCount=2/maxCount=5 for two through five, 3/3 for exactly three, or 2/0 for at least two. These custom ranges have no additional preset names. Exports omit zero counts and named childKeys; resolved definitions expose all defaults.

Rune-level required/repeatable are replaced and rejected; RuneField.required is unchanged. Count bounds stay local through inheritance. Mandatory-child edges are those with positive child minCount. Initial forests and atomic restoration validate complete final counts; ordinary edits cannot leave a parent below a minimum or above a finite maximum. Runtime processing limits remain independent.

Shorthands expand to exact preset tuples. For custom ranges use explicit properties: rule: "req" with minCount: 2 conflicts. RuneSet.version remains the domain revision; format version metadata stays in schemas.

## Live append convenience

Under an indexed parent, list.addBranch({rune: imageRune, stave: "rtIdxN", ...fields}) appends using the current direct-child count, across all permitted types. RuneTree.addData and manage draft additions delegate to this boundary. Inputs are copied; signatures still require a string stave. Stored records, commit effects and exports contain the concrete key, such as rtIdx3. Sequential draft additions see prior draft edits; rejection consumes no index and rollback restores state.

Only the direct live addition resolves this exact case-sensitive token. Construction, portable loading, schema-only instantiation, nested subtree input, patches, restoration/replay, lookup, deletion, rename and move require their ordinary keys. Under a named parent rtIdxN remains a literal stave. Numeric document paths and numeric local lookup retain their existing meanings; string local key "0" is not an alias.

Schema IDs and v1 resource metadata stay fixed; the package version and the format specification revision are separate identities. No formatVersion member is introduced.
