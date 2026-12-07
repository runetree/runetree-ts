// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0


// Runtime definition classes.
export {Rune} from "./classes/rune.js";
export {RuneField} from "./classes/rune-field.js";
export {RuneTreeDraft} from "./tree/draft.js";

// Protected mutation protocol: prepare/commit plans and their effects.
export {RuneMutation} from "./tree/mutations.js";
export type {MetadataChange, PreparedMutation, ReindexedChild,
  NodeLocation, NodeRelocation, StructuralChange} from "./tree/mutations.js";

// Restoration (history replay, checkpoints).
export type {PreparedRestoration, PreparedDocumentRestoration, RestorationTargetBinding,
  RestorationBinding} from "./tree/restoration.js";

// Resolved rules for downstream compilers (replaces numeric/lifecycle definition proofs).
export {assertRuneSetJD, resolveRuneSetRules} from "./runeset/resolved-rules.js";
export type {ResolvedRuneSetRules, ResolvedRuneRule, ResolvedFieldRule, ResolveRuneSetRulesOptions,
  MutableResolvedFieldRule, MutableResolvedRuneRule} from "./runeset/resolved-rules.js";

// Native-implementation checks (definition stack, record construction) for downstream
// compilers and caches; they replace prototype and method-identity checks in consumers.
export {isNativeData, isNativeDefinition} from "./global/native.js";

// Structural constants used by downstream planners.
export {ROOT_RUNE_NAME, INDEXED_STAVE_PREFIX} from "./core/statics.js";

// Rules-only RuneSet comparison (model revision checks for downstream sync layers).
export {compareRuneSets, type RuneSetCompareOptions, type RuneSetVersionPolicy} from "./runeset/rune-set-expect.js";
