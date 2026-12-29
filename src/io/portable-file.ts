// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {objectKeys} from "../core/aliases.js";
import {resolveProcessingLimits, type RuneTreeProcessingLimits} from "./processing-limits.js";
import type {Result, RuneSetJD, RuneTreeJD} from "../core/interfaces.js";
import type {IRuneSet, IRuneTree} from "../classes/class-interfaces.js";
import {tryCreateRuneTree, tryCreateStoredRuneTree} from "../classes/runetree.js";
import {resultOk, resultError, RuneTreeError, RuneTreeErrorCode, ruleError} from "../util/error.js";
import {portableRepresentation} from "./portable-representation.js";
import {hasInvalidPortableOptions, parsePortableJson} from "./portable-json.js";
export {DEFAULT_RAW_MAX_BYTES, RAW_MAX_BYTES_CEILING} from "./portable-json.js";
import {hasExpectOptions, resolveEnforcedTrackedRunes,
  type RuneSetVersionPolicy, type RuneTreeExpectMode, type RuneTreeExpectOptions} from "../runeset/rune-set-expect.js";
import type {RuneModel, TypedRuneSet, TypedRuneTree} from "../runeset/typed-model.js";

/** Options for tryCreatePortableRuneTree; expect pins the RuneSet the file must follow. */
export interface RuneTreePortableOptions {
  readonly limits?: Partial<RuneTreeProcessingLimits>;
  readonly expect?: RuneSetJD | IRuneSet;
  readonly expectMode?: RuneTreeExpectMode;
  readonly versionPolicy?: RuneSetVersionPolicy;
}

type StoredPortableOptions = RuneTreePortableOptions;

function expectSettings(options: StoredPortableOptions | undefined): Partial<RuneTreeExpectOptions> {
  // Options were checked to be plain data members; a key holding undefined counts as not given.
  if (hasExpectOptions(options) && options?.expect === undefined) {
    throw ruleError(RuneTreeErrorCode.CONFIG_ERROR, "options.expect.required");
  }
  return {
    ...(options?.expect !== undefined ? {expect: options.expect} : {}),
    ...(options?.expectMode !== undefined ? {expectMode: options.expectMode} : {}),
    ...(options?.versionPolicy !== undefined ? {versionPolicy: options.versionPolicy} : {})
  };
}
const portableOptionKeys = ["limits", "expect", "expectMode", "versionPolicy"],
  portableParseOptionKeys = [...portableOptionKeys, "maxBytes"];

function createPortableTree(input: unknown, options: StoredPortableOptions | undefined,
  stored: boolean): Result<IRuneTree> {
  try {
    if (hasInvalidPortableOptions(options, portableOptionKeys)) {
      throw ruleError(RuneTreeErrorCode.CONFIG_ERROR, "options.portable");
    }
    const limits = resolveProcessingLimits(options?.limits),
      expected = expectSettings(options),
      resolveTracked = expected.expect !== undefined && expected.expectMode === "enforce"
        ? () => {
          const tracked = resolveEnforcedTrackedRunes(expected.expect, !stored);
          if (!tracked.ok) {
            throw tracked.error;
          }
          return tracked.value;
        }
        : undefined,
      snapshot = portableRepresentation(input, limits, resolveTracked);
    // The shared semantic path checks keys, definitions, metadata roles, storage.
    if (!stored) {
      return expected.expect !== undefined
        ? tryCreateRuneTree(snapshot, {limits, ...expected, expect: expected.expect})
        : tryCreateRuneTree(<RuneTreeJD>snapshot, {limits});
    }
    return expected.expect !== undefined
      ? tryCreateStoredRuneTree(snapshot, {limits, ...expected, expect: expected.expect})
      : tryCreateStoredRuneTree(<RuneTreeJD><unknown>snapshot, {limits});
  } catch (cause: unknown) {
    return resultError(cause instanceof RuneTreeError ? cause : ruleError(RuneTreeErrorCode.OPERATION_FAILED, "portable.load", undefined,
      {operation: "tryCreatePortableRuneTree"}, cause));
  }
}

/** Load a complete parsed portable file; ordinary constructors retain their input conveniences. */
export function tryCreatePortableStoredRuneTree<M extends RuneModel>
(input: unknown, options: StoredPortableOptions & RuneTreeExpectOptions<TypedRuneSet<M>>): Result<TypedRuneTree<M>>;
export function tryCreatePortableStoredRuneTree(input: unknown, options?: StoredPortableOptions): Result<IRuneTree>;
export function tryCreatePortableStoredRuneTree(input: unknown, options?: StoredPortableOptions): Result<unknown> {
  return createPortableTree(input, options, true);
}

export interface RuneTreeParsePortableOptions extends RuneTreePortableOptions {
  readonly maxBytes?: number;
}

type StoredParsePortableOptions = StoredPortableOptions & {readonly maxBytes?: number};

function parsePortableTree(input: unknown, options: StoredParsePortableOptions | undefined, stored: boolean): Result<IRuneTree>;
function parsePortableTree(input: unknown, options: RuneTreeValidatePortableOptions | undefined,
  stored: "representation"): Result<RuneTreeJD>;
function parsePortableTree(input: unknown, options: StoredParsePortableOptions | undefined,
  stored: boolean | "representation"): Result<IRuneTree | RuneTreeJD> {
  try {
    if (hasInvalidPortableOptions(options, stored === "representation" ? ["limits", "maxBytes"] : portableParseOptionKeys)) {
      throw ruleError(RuneTreeErrorCode.CONFIG_ERROR, "options.portable-parse");
    }

    const limits = resolveProcessingLimits(options?.limits),
      parsed = parsePortableJson(input, options?.maxBytes, limits, "tryParsePortableRuneTree");

    if (stored === "representation") {
      return resultOk(portableRepresentation(parsed, limits));
    }
    const portableOptions: StoredPortableOptions = {...(options?.limits ? {limits: options.limits} : {}),
      ...expectSettings(options)};
    return createPortableTree(parsed, objectKeys(portableOptions).length > 0 ? portableOptions : undefined, stored);
  } catch (cause: unknown) {
    return resultError(cause instanceof RuneTreeError ? cause : ruleError(RuneTreeErrorCode.OPERATION_FAILED, "portable.parse", undefined,
      {operation: "tryParsePortableRuneTree"}, cause));
  }
}

/** Parse and load an untrusted raw JSON string or bytes, bounding input size before parsing. */
export function tryParsePortableStoredRuneTree<M extends RuneModel>(input: unknown,
  options: StoredParsePortableOptions & RuneTreeExpectOptions<TypedRuneSet<M>>): Result<TypedRuneTree<M>>;
export function tryParsePortableStoredRuneTree(input: unknown, options?: StoredParsePortableOptions): Result<IRuneTree>;
export function tryParsePortableStoredRuneTree(input: unknown,
  options?: StoredParsePortableOptions): Result<unknown> {
  return parsePortableTree(input, options, true);
}

/** Representation/declaration policy: runtime expectations and graph/stored-field execution belong to loading. */
export type RuneTreeValidatePortableOptions = Pick<RuneTreeParsePortableOptions, "maxBytes" | "limits">;

/**
 * Check raw JSON, portable shape and declarations (including constraint compatibility/contradictions).
 * Returns owned JSON without graph resolution, placement/count checks or stored field execution.
 * Use tryParsePortableRuneTree for full data-document validation or tryParseSchemaDocument for schema-only validation.
 */
export function tryValidatePortableRuneTree(input: unknown, options?: RuneTreeValidatePortableOptions): Result<RuneTreeJD> {
  return parsePortableTree(input, options, "representation");
}

export function tryCreatePortableRuneTree<M extends RuneModel>(input: unknown,
  options: RuneTreePortableOptions & RuneTreeExpectOptions<TypedRuneSet<M>>): Result<TypedRuneTree<M>>;
export function tryCreatePortableRuneTree(input: unknown, options?: RuneTreePortableOptions): Result<IRuneTree>;
export function tryCreatePortableRuneTree(input: unknown, options?: RuneTreePortableOptions): Result<unknown> {
  return createPortableTree(input, options, false);
}

export function tryParsePortableRuneTree<M extends RuneModel>(input: unknown,
  options: RuneTreeParsePortableOptions & RuneTreeExpectOptions<TypedRuneSet<M>>): Result<TypedRuneTree<M>>;
export function tryParsePortableRuneTree(input: unknown, options?: RuneTreeParsePortableOptions): Result<IRuneTree>;
export function tryParsePortableRuneTree(input: unknown, options?: RuneTreeParsePortableOptions): Result<unknown> {
  return parsePortableTree(input, options, false);
}

