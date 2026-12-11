// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {preflightJsonText, type RuneTreeProcessingLimits} from "./processing-limits.js";
import {parseStrictJson} from "./strict-json.js";
import {RuneTreeError, RuneTreeErrorCode, ruleError} from "../util/error.js";
import {getOwnPropertyDescriptor, getPrototypeOf} from "../core/aliases.js";

export function hasInvalidPortableOptions(options: unknown, allowedKeys: readonly PropertyKey[]): boolean {
  return options !== undefined && (typeof options !== "object" || options === null
    || getPrototypeOf(options) !== Object.prototype
    || Reflect.ownKeys(options).some((key) => {
      const descriptor = getOwnPropertyDescriptor(options, key);
      return !allowedKeys.includes(key) || !descriptor?.enumerable || !("value" in descriptor);
    }));
}

export const DEFAULT_RAW_MAX_BYTES = 33_554_432;
export const RAW_MAX_BYTES_CEILING = 134_217_728;

function decode(input: unknown, maxBytes: number, operation: string): string {
  if (typeof input === "string") {
    if (input.length > maxBytes || new TextEncoder().encode(input).byteLength > maxBytes) {
      throw ruleError(RuneTreeErrorCode.PROCESSING_LIMIT, "limit.bytes", {max: maxBytes});
    }
    return input;
  }
  if (!(input instanceof Uint8Array)) {
    throw ruleError(RuneTreeErrorCode.INVALID_JD, "portable.input.type", undefined, {operation});
  }
  if (input.byteLength > maxBytes) {
    throw ruleError(RuneTreeErrorCode.PROCESSING_LIMIT, "limit.bytes", {max: maxBytes});
  }
  try {
    // Preserve the BOM so byte and decoded text inputs use the same policy.
    return new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(input);
  } catch (cause: unknown) {
    throw ruleError(RuneTreeErrorCode.INVALID_JD, "json.utf8", undefined, {operation}, cause);
  }
}

/** Shared bounded raw-input path for document, schema-only and standalone RuneSet readers. */
export function parsePortableJson(input: unknown, maxBytes: number | undefined,
  limits: RuneTreeProcessingLimits, operation: string): unknown {
  const byteLimit = maxBytes === undefined ? DEFAULT_RAW_MAX_BYTES : maxBytes;
  if (typeof byteLimit !== "number" || !Number.isSafeInteger(byteLimit) || byteLimit < 0 || byteLimit > RAW_MAX_BYTES_CEILING) {
    throw ruleError(RuneTreeErrorCode.CONFIG_ERROR, "limit.max-bytes.range");
  }
  let text = decode(input, byteLimit, operation);
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  if (/^[ \t\r\n]*\uFEFF/.test(text)) {
    throw ruleError(RuneTreeErrorCode.INVALID_JD, "json.utf8", undefined, {operation});
  }
  preflightJsonText(text, limits);
  try {
    return parseStrictJson(text);
  } catch (cause: unknown) {
    if (cause instanceof RuneTreeError) {
      throw cause;
    }
    throw ruleError(RuneTreeErrorCode.JSON_CONVERSION, "json.syntax", undefined, {operation}, cause);
  }
}
