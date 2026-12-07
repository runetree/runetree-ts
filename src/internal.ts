// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Complete internal barrel: every module export, for this repository's tests and tooling only.
// It is not reachable through the package "exports" map. Consumers use "runetree" or "runetree/extend".

export * from "./util/regex.js";
export * from "./core/internal.js";
export * from "./core/structural-authority.js";
export * from "./core/interfaces.js";
export {tryCreatePortableStoredRuneTree as tryCreatePortableRuneTree,
  tryParsePortableStoredRuneTree as tryParsePortableRuneTree,
  DEFAULT_RAW_MAX_BYTES, RAW_MAX_BYTES_CEILING,
  type RuneTreeParsePortableOptions, type RuneTreePortableOptions} from "./io/portable-file.js";
export type {FieldConstraint} from "./core/constraints.js";
export {RuneMutation} from "./tree/mutations.js";
export {attachLazySnapshot} from "./tree/mutation-snapshot.js";
export type {MetadataChange, PreparedMutation, ReindexedChild,
  NodeLocation, NodeRelocation, StructuralChange} from "./tree/mutations.js";
export * from "./core/statics.js";
export * from "./util/std-funcs.js";

export * from "./util/error.js";
export * from "./util/verify.js";
export * from "./util/immutables.js";
export * from "./core/restrict.js";

export * from "./core/validators.js";


export {StoredRuneData as RuneData, reIndexRuneData, setChildIndexChecks, validateDelete} from "./classes/data.js";
export {StoredRuneSet as RuneSet, tryCreateStoredRuneSet as tryCreateRuneSet, finalizeRuneSet,
  normalizeRuneSetInput} from "./classes/rune-set.js";
export {StoredRune as Rune, buildStoredRune, normalizeRuneInput} from "./classes/rune.js";
export {StoredRuneField as RuneField, buildStoredField, normalizeFieldInput} from "./classes/rune-field.js";
export {StoredRuneTree as RuneTree, tryCreateStoredRuneTree as tryCreateRuneTree, type RuneTreeOptions,
  type RuneTreeCreateOptions} from "./classes/runetree.js";
export * from "./classes/class-interfaces.js";

export * from "./global/global-interfaces.js";
export type {
  PreparedRestoration, PreparedDocumentRestoration, RestorationTargetBinding, RestorationBinding
} from "./tree/restoration.js";
export {resolveStoredRuneSetRules as resolveRuneSetRules} from "./runeset/resolved-rules.js";
export type {ResolvedStoredRuneSetRules, ResolvedStoredRuneRule, ResolvedStoredFieldRule} from "./runeset/resolved-rules.js";

export * from "./io/processing-limits.js";
export {tryLoadSchemaDocument, tryParseSchemaDocument, tryExtractSchemaDocument, exportSchemaDocument,
  tryInstantiateDataDocument,
  type SchemaDocument, type SchemaDocumentLoadOptions, type SchemaDocumentParseOptions} from "./io/schema-document.js";
