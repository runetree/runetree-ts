// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Public application API ("runetree"). Extension hooks for subclasses and downstream
// libraries are in "./extend.ts" ("runetree/extend"). Everything else is internal.

// Types: JSON Data (JD) shapes, runtime interfaces, results, configuration.
export type {
  JDValue, JDRecord, JDArray, JDPrimitive, Result, ResultOk, ResultError, Info,
  FuncValueInput, FuncJsonValueValidator, IFieldValidator, WalkContext, RuneProps,
  RuneDataInput, RuneDataPatch, RuneDataJDValues, RuneSetInput, RuneTreeInput,
  RuneFieldInput, RuneInput, RuneFieldJD, RuneJD, RuneSetJD, RuneDataJD, RuneTreeJD
} from "./core/interfaces.js";
export type {IRuneTree, IRuneSet, IRune, IRuneData, IRuneField} from "./classes/class-interfaces.js";
export type {FieldConstraint, FieldConstraintKeyword} from "./core/constraints.js";

// Documents, trees and records.
export {RuneTree, tryCreateRuneTree} from "./classes/runetree.js";
export {RuneTreeDraft} from "./tree/draft.js";
export {RuneData} from "./classes/data.js";
export type {RuneField} from "./classes/rune-field.js";
export {tryCreatePortableRuneTree, tryParsePortableRuneTree, tryValidatePortableRuneTree,
  DEFAULT_RAW_MAX_BYTES, RAW_MAX_BYTES_CEILING,
  type RuneTreePortableOptions, type RuneTreeParsePortableOptions, type RuneTreeValidatePortableOptions} from "./io/portable-file.js";
export {tryLoadSchemaDocument, tryParseSchemaDocument, tryExtractSchemaDocument, exportSchemaDocument,
  tryInstantiateDataDocument,
  type SchemaDocument, type SchemaDocumentLoadOptions, type SchemaDocumentParseOptions} from "./io/schema-document.js";

// Host-free RuneSet construction. The code-first shorthand builder (defineRuneSet) is in runetree-utils/builder.
export {RuneSet, tryCreateRuneSet} from "./classes/rune-set.js";
export {tryCreatePortableRuneSet, tryParsePortableRuneSet,
  type RuneSetParsePortableOptions} from "./io/portable-rune-set.js";
export type {RuneTreeOptions, RuneTreeCreateOptions} from "./classes/runetree.js";

// Typed RuneSets and expected-RuneSet loading.
export {typedRuneSet} from "./runeset/typed-model.js";
export type {
  RuneFieldTypeMap, RuneModel, RuneModelEntry, RuneModelCarrier,
  RuneModelOf, ModelOfRuneSet,
  RuneSetLiteral, RuneFieldLiteral, RuneLiteral, RuneConstraintLiteral,
  RuneKey, RuneId, RuneFields,
  RuneFieldKey, RuneFieldRead, RuneFieldWrite,
  OptionalRuneFieldKey, BranchRuneKey,
  RootRuneKey, RootRunePath,
  RuneRecordInput, RuneRecordPatch, RuneRecordData, InputRuneKey, ExactRuneInput,
  TypedRuneTree, TypedRuneData, TypedRuneSet, TypedRuneSetJD, TypedRuneTreeDraft,
  TypedRuneTreeCommitBatch, TypedCommitEffect
} from "./runeset/typed-model.js";
export type {
  RuneTreeExpectMode, RuneTreeExpectOptions,
  RuneSetComparison, RuneSetVersionPolicy,
  RuneSetCompareOptions
} from "./runeset/rune-set-expect.js";

// Constants.
export {RuneFieldType, VERSION, RUNESET_LIMITS,
  RUNETREE_SCHEMA, RUNE_SET_SCHEMA, type ChildKeys,
} from "./core/statics.js";

// Capture built-in surfaces for the native checks in "runetree/extend" when this entry loads. Bundlers that
// honor package.json "sideEffects" may defer this until the extend entry is actually used.
import "./global/native.js";

// Errors and results.
export {RuneTreeError, RuneTreeErrorCode, resultOk, resultError} from "./util/error.js";
export type {ErrorArgs, ErrorContext, RuneTreeErrorOptions} from "./util/error.js";

// Helpers.
export {createInfoJD} from "./util/immutables.js";
export {isStave} from "./core/field-types.js";
export {isInfo} from "./core/validators.js";
export {isLanguage, makeIndexedStave} from "./util/std-funcs.js";

export {DEFAULT_PROCESSING_LIMITS, PROCESSING_LIMIT_CEILINGS} from "./io/processing-limits.js";
export type {RuneTreeProcessingLimits} from "./io/processing-limits.js";

export type {RuneTreeCommitBatch, RuneTreeCommitEffect} from "./tree/observation.js";
export type {NodeLocation} from "./tree/mutations.js";
