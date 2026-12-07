# Compatibility and maintenance

This policy applies to the initial API alpha of TypeScript core `runetree`, **0.9.4-alpha.1**, including the `runetree/extend` entry point. Public APIs, extension protocols and builder defaults remain experimental before 1.0. RTJ v1 file semantics are frozen locally as `rtj-v1-2026-12-07`. Scoped local qualification identifies a particular artifact and does not automatically qualify later rebuilds; publication remains separate.

## Choose supported imports

| Import | Supported surface |
| --- | --- |
| `runetree` | Application classes/interfaces, RuneSet authoring and typed models, portable/schema-only loaders, results/errors, commit-batch types and exported limits/helpers. |
| `runetree/extend` | Definition classes, mutation/restoration types and protected-protocol support, resolved-rule inspection, native-implementation checks and RuneSet comparison. |
| `runetree/schema/runetree-schema.json` | Document JSON Schema resource. |
| `runetree/schema/rune-set-schema.json` | RuneSet JSON Schema resource. |
| `runetree/package.json` | Package metadata, including version, exports and runtime requirements. |

The package export map and shipped TypeScript declarations identify the public surface. Files under `src/`, unexported `dist/` paths, storage symbols and private helpers are implementation details even when present in an archive. Bundled files are deployment artifacts; their internal layout and generated names are not additional public module subpaths. Use one compatible core instance when extensions share classes, definitions or native-implementation identity checks.

## What applications can depend on

Public methods retain their documented signatures, result discriminants and value shapes within the release lines described below. Handle `Result` using `ok`/`value`/`error`, or deliberately use `unwrap()` to throw a failure. Constructors can throw. Error codes, rule IDs (`context.rule`), rule argument names (`context.args`) and documented context fields carry meaning; message wording, stack traces and incidental nested diagnostic text can change. See [Error rules](errors.md).

Ordinary loading and live edits enforce definition, field, placement and count rules. Rejected supported edits leave the live document unchanged. A successful managed change publishes its committed effects as one transaction batch; a failed transaction rolls back its document changes and publishes no successful commit batch. This does not undo application I/O or arbitrary side effects in callbacks. Detached exports/snapshots do not grant permission to mutate live storage or replace a tree's definition.

Root/child order is observable. An indexed definition permits **one or more child Rune types**. All direct children share one contiguous `rtIdx0`, `rtIdx1`, … sequence; every record retains its own Rune ID, parent permission and fields. Within a sibling collection, counts apply separately to each actual Rune ID. This is a union of allowed types, with no tuple/position-dependent rule. Empty containers are valid only when the relevant minima permit them.

`rtIdxN` is an append instruction only for supported direct TypeScript live-add calls into indexed parents. Portable indexed records and stored/replayed actions require concrete keys. A named container may use that text as an ordinary literal key. Paths/indices can change after structural edits; retained live record objects preserve their identity through supported moves/reorders. Export/reload constructs new runtime objects. History restoration retains identities through explicit owned-node bindings, rather than treating changing paths as permanent IDs.

Subscribers receive committed state. The protected recorder runs before public tree subscribers, which run before affected node signals; reentrant delivery is queued. `manage()` batches effects, and rejected edits do not deliver a successful batch. Subscriber exceptions are reported through the observation error handler and do not roll back a committed edit. Notification callbacks are invalidation/commit signals, not durable logs or application authorization. Internal traversal costs and undocumented ordering among unrelated subscriptions are not compatibility promises.

See [RTJ files](rtj-format.md), [Rune structures](rune-structures.md), [field constraints](field-types-and-constraints.md) and [limits](limits.md) for the detailed rules.

## Retain the definition that wrote a document

A document's RuneSet is fixed for that runtime. Applications can retain definitions externally and save them inside self-describing RTJ files. Treat an application-authored definition as trusted input to `expect`; an uploaded embedded definition does not become trusted merely because it parses.

This complete example uses only core. It retains a schema-only envelope and reopens mixed data against that saved, application-authored definition:

```js
import {
  defineRuneSet, RuneTree, tryLoadSchemaDocument, exportSchemaDocument,
  tryParsePortableRuneTree,
} from "runetree";

const authored = defineRuneSet("notes", [
  { page: { childKeys: "indexed", branches: ["paragraph", "image"] } },
  { paragraph: { parents: ["page"], fields: { text: "str" } } },
  { image: { parents: ["page"], fields: { url: "str" } } },
]);
const tree = new RuneTree(authored);
tree.addData("/", { rune: "page", stave: "home" }).unwrap();
tree.addData("/home", { rune: "paragraph", stave: "rtIdxN", text: "Hello" }).unwrap();
tree.addData("/home", { rune: "image", stave: "rtIdxN", url: "image.png" }).unwrap();

const saved = tree.toRTJ();
const schema = tryLoadSchemaDocument({ ...saved, data: [] }).unwrap();
const savedSchema = JSON.stringify(exportSchemaDocument(schema));
// Retain savedSchema with your application's schema revision registry.
const trustedDefinition = JSON.parse(savedSchema).runeSet;
const reopened = tryParsePortableRuneTree(
  new TextEncoder().encode(JSON.stringify(saved)),
  { expect: trustedDefinition },
).unwrap();
console.log(reopened.toRTJ().data[0].branches.map(child => child.stave).join(", "));
// rtIdx0, rtIdx1
```

For untrusted input, use original text/bytes with `tryParsePortableRuneTree`; `JSON.parse` first loses duplicate-key evidence and allocates before portable preflight. `expectMode: "exact"` is the default: resolved rules must match, with metadata/language excluded from comparison. `versionPolicy` defaults to exact and compares the application's `runeSet.version` after rules match. `"ignore"` or a predicate relaxes only version matching. `expectMode: "enforce"` validates records against the supplied trusted definition; it does not translate IDs, convert values or make a mismatching old document equivalent to a new schema.

`defineRuneSet` assigns Rune IDs by sorted names and field IDs by sorted field keys. Reordering declarations preserves those assignments; adding/renaming names can shift IDs. Save the exported definition rather than reconstructing an old one from edited declarations. Explicit-ID definitions remain application-controlled. A revised RuneSet is a separate definition: accepting old revisions, choosing a trusted definition and explicit conversion are application responsibilities. Core supplies no live RuneSet replacement or automatic migration engine.

Schema-only envelopes use the same RTJ format with explicit `data: []`. Load them through schema-only APIs; ordinary data loaders still enforce required roots. Instantiate a data document only with complete valid initial records.

## Extend through the maintained protocol

`runetree/extend` is supported for extensions. Subclass factories and the protected prepare/commit, transaction-validation and restoration hooks declared on core classes are extension points. A protected method is called through a subclass, not as a public application operation. Their supporting exported types preserve the separation between preparation, validation, storage commit and observation.

| Protocol | Maintained hooks / support |
| --- | --- |
| Construction | `RuneTree.createDataNode` and `RuneData.createDataNode`; validated owned definitions and parent/node ownership remain mandatory. |
| Mutations | `executeMutation`, the declared operation-specific `prepare*` methods and `commitPreparedMutation`, with exported `RuneMutation` / `PreparedMutation` types. |
| Managed commits | `validateManagedCommit` and `setCommitRecorder`; validation precedes publication. |
| Restoration | `prepareRestoreDocumentWithInsertions` and `commitPreparedRestoration`, with exported target-binding/restoration types. |
| Compiler inspection | `resolveRuneSetRules`, `assertRuneSetJD`, `compareRuneSets`, `isNativeDefinition` and `isNativeData` through the exported entry point. |

Protected storage fields and build helpers do not license direct storage writes or create additional independent commit protocols. Visibility alone does not turn every implementation helper into a compatibility promise.

For example, override both factories to retain a node subclass during root and nested construction. Supply an owned definition for a custom factory:

```ts
import {RuneTree, RuneData, defineRuneSet, type RuneDataJD, type IRune} from "runetree";
import {isNativeDefinition} from "runetree/extend";

class AppNode extends RuneData {
  protected override createDataNode(data: RuneDataJD, rune: IRune, parent?: RuneData): RuneData {
    return new AppNode(data, rune, parent);
  }
}
class AppTree extends RuneTree {
  protected override createDataNode(data: RuneDataJD, rune: IRune, parent?: RuneData): RuneData {
    return new AppNode(data, rune, parent);
  }
}
const definition = defineRuneSet("custom", [{entry: {fields: {title: "str"}}}]);
if (!isNativeDefinition(definition)) throw new Error("Expected native definitions");
const tree = new AppTree(definition.toRTJ());
tree.addData("/", {rune: "entry", stave: "one", title: "One"}).unwrap();
console.log(tree.getBranch("/one").unwrap() instanceof AppNode); // true
```

Extensions must preserve constructor/factory validation, ownership and the mutation boundary. Delegate through the base protocol when overriding it; do not modify storage directly, forge plans or publish an action before commit succeeds. Prepared plans are tied to their owning runtime and guard state, are single-use, and cannot acquire authority by copying/serialization. Stale or foreign plans fail. Restoration must use the same RuneSet, validate the complete target, bind each retained node to its owner and explicitly request new nodes where needed. It cannot introduce a revised schema.

Use exported resolved-rule/native checks for compiler eligibility instead of copying internal storage symbols or inspecting prototype/method identity. Native-only fast paths may refuse a subclass or unsupported topology. An extension's own state, external effects and persistence formats remain its responsibility, including rollback and observation consistency.

## Reader/writer and identity compatibility

| Identity | Meaning in this release |
| --- | --- |
| Core package / `VERSION` | `0.9.4-alpha.1`; identifies this package. |
| RTJ schema resource IDs | `https://schemas.runetree.dev/rtj/v1/runetree-schema.json` and `https://schemas.runetree.dev/rtj/v1/rune-set-schema.json`; canonical hosted identities; no other schema IDs, aliases or network fetches are accepted. |
| RTJ format metadata | v1 frozen locally as `rtj-v1-2026-12-07`; no new format-version member is added to document data. [Public-schemas](https://github.com/runetree/public-schemas) owns the frozen schemas, adopted semantics and scoped assessment record. Local freeze does not imply publication or independent exchange. |
| Specification revision | `rtj-working-draft-2026-12-05-uuid-v7`. |
| `runeSet.version` | RuneSet author created and controlled versioning, independent of package/format versions. |

Readers validate current rules, subject to their processing budgets. There is no blanket forward-reading guarantee, and malformed/unsafe input has no promise of continued acceptance.

Core export/reload preserves semantic content: order, per-record type/keys, stored values, the definition and valid metadata (record metadata only on runes that enable `dataInfo`). JSON member order, whitespace, numeric spelling, omitted defaults and BOM treatment are not a promise of input-byte preservation. Use content comparisons for RTJ. JSON Schema resources describe shape; successful schema validation alone does not prove valid graph/count/field semantics.

## Versions, deprecation and corrections

- **Initial API alpha:** APIs, extension protocols and builder defaults may change before 1.0. RTJ v1 acceptance and interpretation are governed by the frozen file contract; implementation fixes may restore compliance without changing that contract. Pin the exact package version and retain application-owned RuneSets and representative saved files when evaluating upgrades.
- **Release notes:** [CHANGELOG.md](../CHANGELOG.md) describes changes to public signatures, accepted data, defaults, schema bytes and extension behavior, including practical migration steps.
- **Correctness/security corrections:** explain any change that rejects previously accepted input, its affected APIs and its operational impact.
- **Release tags:** every release is tagged `v<VERSION>` (for example `v0.9.4-alpha.1`), so links to these docs at a release tag resolve.
- **1.0 planning:** define compatibility and deprecation commitments before 1.0. No LTS duration or support end date is promised for this alpha.

Package, schema and contract identities are recorded separately. Passing local checks does not establish publication.

## Runtimes, budgets and practical size

The declared Node floor is **22.13**. [Runtime smoke evidence](runtime-support.md) lists the targets recorded for this release. A browser, Bun, Deno or native-device claim must cite its actual versioned artifact/run.

RuneSet ceilings, configurable processing budgets and available process memory are different constraints. Current defaults include 45,000 records, depth 62 and 4,096 collection entries; configurable ceilings include 75,000 records and 65,536 collection entries. Portable raw input defaults to 32 MiB with a 128 MiB ceiling. Use exported constants and the complete [limits reference](limits.md); other budgets can bind first. Applications control transport size, concurrency and per-document budgets. A processing refusal is distinct from invalid format/data. Changes to defaults, ceilings or accepted ranges follow the release policy above.

An input within those limits is not a latency, memory or frame-rate guarantee. [Measured workloads](performance.md) describe their recorded hardware, including expensive moves/transactions. No timing claim follows from passing correctness or boundary checks; very large interactive transactions remain workload-dependent.

## Deliberate exclusions

RuneTree leaves these features out on purpose. They are not missing pieces planned for later.

- **No `null` values.** A field either holds a valid value or is absent. Use an optional field and leave it out instead of storing `null`.
- **No automatic links between records.** If a field holds an ID or path that points to another record, RuneTree does not check that the target exists or update the field when the target moves or is deleted. Your application keeps those references correct.
- **One member type per collection.** An array or record field (`ary-*`, `obj-*`) holds members of a single built-in type. To mix different kinds of data, use child records with different runes.
- **No position-based child rules.** An indexed list can allow several child rune types, but it cannot require a particular type at a particular position (no tuples or positional unions).
- **No swapping a document's RuneSet.** A loaded document keeps the RuneSet it was built with. To change the schema, author a new RuneSet and convert the records yourself.
- **No automatic schema migration.** RuneTree does not convert records from one RuneSet version to another.
- **Constraints only narrow the built-in types.** They do not add general JSON Schema features such as `pattern`, `oneOf` or arbitrary nesting.
- **Some rules belong to your application.** Permissions, safe rendering of stored values and business rules stay in application code.

## Evidence and its limits

This repository contains implementation-specific tests and package qualification tooling. See [runtime support](runtime-support.md) for recorded smoke evidence. No hosted-publication claim follows from local results.

## Errors

- **Rule IDs:** every error carries a readable rule ID such as `structure.count.min`. A `RuneTreeError` exposes it as `context.rule` and its values as `context.args` (frozen; string values are cut to 120 characters). All rules, their codes and argument names are listed in [Error rules](errors.md) and shipped as `runetree/error-rules.json`.
- **Compact messages:** messages read `[runetree] <rule>[ at <path>][: name=value ...]`. Plain `Error` and `TypeError` throws use the same format. Branch on `code` and `context.rule`, never on message text.
- **Rule-ID stability:** within a minor version rule IDs and argument names do not change. A renamed or removed rule is listed in [CHANGELOG.md](../CHANGELOG.md); new rules can be added in any release. `internal.*` rules report a RuneTree bug and are not part of the stable set.
