// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import type {IRuneSet} from "../classes/class-interfaces.js";
import type {Result} from "../core/interfaces.js";
import {tryCreateRuneSet} from "../classes/rune-set.js";
import {resultError, RuneTreeError, RuneTreeErrorCode, ruleError} from "../util/error.js";
import {DESCRIPTION_PROCESSING} from "./processing-traversal.js";
import {portableRuneSetRepresentation} from "./portable-representation.js";
import {hasInvalidPortableOptions, parsePortableJson} from "./portable-json.js";

export interface RuneSetParsePortableOptions {
  readonly maxBytes?: number;
}

/** Strict parsed standalone RuneSet loading, including metadata, direct references and graph rules. */
export function tryCreatePortableRuneSet(input: unknown): Result<IRuneSet> {
  try {
    return tryCreateRuneSet(portableRuneSetRepresentation(input));
  } catch (cause: unknown) {
    return resultError(cause instanceof RuneTreeError ? cause
      : ruleError(RuneTreeErrorCode.OPERATION_FAILED, "portable.runeset.load", undefined,
        {operation: "tryCreatePortableRuneSet"}, cause));
  }
}

/** Strict text/UTF-8 standalone reader with byte, duplicate-member and fixed RuneSet processing guards. */
export function tryParsePortableRuneSet(input: unknown, options?: RuneSetParsePortableOptions): Result<IRuneSet> {
  try {
    if (hasInvalidPortableOptions(options, ["maxBytes"])) {
      throw ruleError(RuneTreeErrorCode.CONFIG_ERROR, "options.portable");
    }
    return tryCreatePortableRuneSet(parsePortableJson(input, options?.maxBytes, DESCRIPTION_PROCESSING, "tryParsePortableRuneSet"));
  } catch (cause: unknown) {
    return resultError(cause instanceof RuneTreeError ? cause
      : ruleError(RuneTreeErrorCode.OPERATION_FAILED, "portable.runeset.parse", undefined,
        {operation: "tryParsePortableRuneSet"}, cause));
  }
}
