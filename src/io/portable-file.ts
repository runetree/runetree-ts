// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze, getOwnPropertyDescriptor, getPrototypeOf, objectKeys} from "../core/aliases.js";
import {preflightJsonText, resolveProcessingLimits, type RuneTreeProcessingLimits} from "./processing-limits.js";
import type {Result, RuneSetJD, RuneTreeJD} from "../core/interfaces.js";
import type {IRuneTree} from "../classes/class-interfaces.js";
import {tryCreateRuneTree, tryCreateStoredRuneTree} from "../classes/runetree.js";
import {resultOk, resultError, RuneTreeError, RuneTreeErrorCode, ruleError} from "../util/error.js";
import {portableRepresentation} from "./portable-representation.js";
import {parseStrictJson} from "./strict-json.js";
import type {RuneSetVersionPolicy, RuneTreeExpectMode, RuneTreeExpectOptions} from "../runeset/rune-set-expect.js";
import type {RuneModel, TypedRuneSet, TypedRuneTree} from "../runeset/typed-model.js";

/** Options for tryCreatePortableRuneTree; expect pins the RuneSet the file must follow. */
export interface RuneTreePortableOptions {
  readonly limits?: Partial<RuneTreeProcessingLimits>;
  readonly expect?: RuneSetJD;
  readonly expectMode?: RuneTreeExpectMode;
  readonly versionPolicy?: RuneSetVersionPolicy;
}

type StoredPortableOptions = RuneTreePortableOptions;

function expectSettings(options: StoredPortableOptions | undefined): Partial<RuneTreeExpectOptions<RuneSetJD>> {
  return {
    ...(options?.expect !== undefined ? {expect: options.expect} : {}),
    ...(options?.expectMode !== undefined ? {expectMode: options.expectMode} : {}),
    ...(options?.versionPolicy !== undefined ? {versionPolicy: options.versionPolicy} : {})
  };
}
const portableOptionKeys = ["limits", "expect", "expectMode", "versionPolicy"],
  portableParseOptionKeys = [...portableOptionKeys, "maxBytes"];

function hasInvalidPortableOptions(options: unknown, allowedKeys: readonly PropertyKey[]): boolean {
  return options !== undefined && (typeof options !== "object" || options === null
    || getPrototypeOf(options) !== Object.prototype
    || Reflect.ownKeys(options).some((key) => {
      const descriptor = getOwnPropertyDescriptor(options, key);
      return !allowedKeys.includes(key) || !descriptor?.enumerable || !("value" in descriptor);
    }));
}

function createPortableTree(input: unknown, options: StoredPortableOptions | undefined,
  stored: boolean): Result<IRuneTree> {
  try {
    if (hasInvalidPortableOptions(options, portableOptionKeys)) {
      throw ruleError(RuneTreeErrorCode.PROCESSING_LIMIT, "options.portable");
    }
    const limits = resolveProcessingLimits(options?.limits),
      snapshot = portableRepresentation(input, limits),
      // The shared semantic path checks keys, definitions, metadata roles, storage.
      expected = expectSettings(options);
    if (!stored) {
      return expected.expect !== undefined
        ? tryCreateRuneTree(snapshot, {limits, ...expected, expect: <RuneSetJD>expected.expect})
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

const RAW_BYTE_LIMITS = freeze(<const>{
  defaultMaxBytes: 33_554_432, // 32 MiB
  maxBytesCeiling: 134_217_728, // 128 MiB
});

export const DEFAULT_RAW_MAX_BYTES = RAW_BYTE_LIMITS.defaultMaxBytes;
export const RAW_MAX_BYTES_CEILING = RAW_BYTE_LIMITS.maxBytesCeiling;

type StoredParsePortableOptions = StoredPortableOptions & {readonly maxBytes?: number};

function parsePortableTree(input: unknown, options: StoredParsePortableOptions | undefined, stored: boolean): Result<IRuneTree>;
function parsePortableTree(input: unknown, options: RuneTreeValidatePortableOptions | undefined,
  stored: "representation"): Result<RuneTreeJD>;
function parsePortableTree(input: unknown, options: StoredParsePortableOptions | undefined,
  stored: boolean | "representation"): Result<IRuneTree | RuneTreeJD> {
  try {
    if (hasInvalidPortableOptions(options, stored === "representation" ? ["limits", "maxBytes"] : portableParseOptionKeys)) {
      throw ruleError(RuneTreeErrorCode.PROCESSING_LIMIT, "options.portable-parse");
    }

    const defaultBudget = options?.limits?.maxTotalStringCodeUnits !== undefined
        ? Math.min(RAW_BYTE_LIMITS.defaultMaxBytes, options.limits.maxTotalStringCodeUnits * 4)
        : RAW_BYTE_LIMITS.defaultMaxBytes,
      maxBytes = options?.maxBytes ?? defaultBudget;
    if (typeof maxBytes !== "number" || !Number.isSafeInteger(maxBytes) || maxBytes < 0 || maxBytes > RAW_BYTE_LIMITS.maxBytesCeiling) {
      throw ruleError(RuneTreeErrorCode.PROCESSING_LIMIT, "limit.max-bytes.range");
    }

    let text: string;
    if (typeof input === "string") {
      if (input.length > maxBytes) {
        throw ruleError(RuneTreeErrorCode.PROCESSING_LIMIT, "limit.bytes", {max: maxBytes});
      }
      const byteLength = new TextEncoder().encode(input).byteLength;
      if (byteLength > maxBytes) {
        throw ruleError(RuneTreeErrorCode.PROCESSING_LIMIT, "limit.bytes", {max: maxBytes});
      }
      text = input;
    } else if (input instanceof Uint8Array) {
      if (input.byteLength > maxBytes) {
        throw ruleError(RuneTreeErrorCode.PROCESSING_LIMIT, "limit.bytes", {max: maxBytes});
      }
      try {
        // Preserve the BOM here so byte and text inputs consume it in the same place.
        text = new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(input);
      } catch (cause: unknown) {
        throw ruleError(RuneTreeErrorCode.INVALID_JD, "json.utf8", undefined, {operation: "tryParsePortableRuneTree"}, cause);
      }
    } else {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, "portable.input.type", undefined, {operation: "tryParsePortableRuneTree"});
    }

    if (text.charCodeAt(0) === 0xfeff) {
      text = text.slice(1);
    }
    preflightJsonText(text, resolveProcessingLimits(options?.limits));
    let parsed: unknown;
    try {
      parsed = parseStrictJson(text);
    } catch (cause: unknown) {
      throw ruleError(RuneTreeErrorCode.JSON_CONVERSION, "json.syntax", undefined, {operation: "tryParsePortableRuneTree"}, cause);
    }

    if (stored === "representation") {
      return resultOk(portableRepresentation(parsed, resolveProcessingLimits(options?.limits)));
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

/** Representation policy only: runtime expectations and graph/field execution belong to loading. */
export type RuneTreeValidatePortableOptions = Pick<RuneTreeParsePortableOptions, "maxBytes" | "limits">;

/** Validate raw portable RTJ and return owned JSON data without constructing a live tree. */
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

