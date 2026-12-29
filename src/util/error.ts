// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {defineProperty, freeze, objectEntries, objectKeys} from "../core/aliases.js";
import type {ResultError, ResultOk} from "../core/interfaces.js";

const DIAGNOSTIC_BOUNDS = freeze(<const>{
  // Caller-supplied values quoted in messages or path segments.
  maxExcerptCodeUnits: 120,
  maxMessageCodeUnits: 2048,
});

export const ERROR_EXCERPT_MAX = DIAGNOSTIC_BOUNDS.maxExcerptCodeUnits;
export const ERROR_MESSAGE_MAX = DIAGNOSTIC_BOUNDS.maxMessageCodeUnits;

/**
 * Bounded excerpt of a caller-supplied value for diagnostics. Values within `max` are returned
 * unchanged; longer values keep their start and report how many code units were omitted.
 */
export function excerpt(value: unknown, max: number = DIAGNOSTIC_BOUNDS.maxExcerptCodeUnits): string {
  let text: string;
  try {
    text = typeof value === "string" ? value : String(value);
  } catch {
    return "[unprintable]";
  }
  if (text.length <= max) {
    return text;
  }
  // Do not split a surrogate pair.
  const end = (text.charCodeAt(max - 1) & 0xFC00) === 0xD800 ? max - 1 : max;
  return `${text.slice(0, end)}...(+${text.length - end})`;
}

export const RuneTreeErrorCode = freeze(<const>{
  INVALID_JD: "invalid_jd",
  REQUIRED_VALUE: "required_value",
  DUPLICATE_KEY: "duplicate_key",
  MISSING_REFERENCE: "missing_reference",
  UNSUPPORTED_TYPE: "unsupported_type",
  INT_VALIDATOR: "internal_validator",
  JSON_CONVERSION: "json_conversion",
  JSON_DATA_LOSS: "json_data_loss",
  DATA_STRUCTURE: "data_structure",
  OPERATION_FAILED: "operation_failed",
  OPERATION_ILLEGAL: "operation_illegal",
  PROCESSING_LIMIT: "processing_limit",
  CONFIG_ERROR: "config_error",
  RUNESET_MISMATCH: "runeset_mismatch",
});

export type RuneTreeErrorCode = typeof RuneTreeErrorCode[keyof typeof RuneTreeErrorCode];

export interface ErrorContext {
  readonly operation?: string;
  readonly jdType?: string;
  readonly stave?: string;
  readonly runeName?: string;
  readonly runeId?: number;

  // Location relative to the input of the reported operation.
  readonly path?: ReadonlyArray<string | number>;

  /** Readable rule ID naming the exact failure, for example `rune.count.order`. */
  readonly rule?: string;
  /** Named arguments of the rule: identifiers, types, counts and limits. */
  readonly args?: ErrorArgs;
}

/** Rule arguments: primitive values only, bounded like other diagnostics. */
export type ErrorArgs = Readonly<Record<string, string | number | boolean>>;

export interface RuneTreeErrorOptions extends ErrorOptions {
  readonly context?: ErrorContext;
}

function boundedArgs(args: ErrorArgs): ErrorArgs {
  const bounded: Record<string, string | number | boolean> = {};
  for (const [name, value] of objectEntries(args)) {
    bounded[name] = typeof value === "string" ? excerpt(value) : value;
  }
  return freeze(bounded);
}

export class RuneTreeError extends Error {
  override readonly name = "RuneTreeError";
  readonly code: RuneTreeErrorCode;
  readonly context: Readonly<ErrorContext>;

  constructor(
    code: RuneTreeErrorCode,
    message: string,
    options: RuneTreeErrorOptions = {}
  ) {
    super(excerpt(message, DIAGNOSTIC_BOUNDS.maxMessageCodeUnits), options);
    this.code = options.cause instanceof RuneTreeError && options.cause.code === RuneTreeErrorCode.PROCESSING_LIMIT
      ? RuneTreeErrorCode.PROCESSING_LIMIT : code;

    const context = options.context ?? {};
    // freeze use exception on overwriting errors, as min. performance hit
    this.context = freeze({
      ...context,
      ...(context.path !== undefined
        ? {path: freeze(context.path.map((segment) => (typeof segment === "string" ? excerpt(segment) : segment)))}
        : {}),
      ...(context.args !== undefined ? {args: boundedArgs(context.args)} : {})
    });
  }
}


const BARE_ARG = /^[\w.$/:-]+$/,
  // Control, line-separator and direction characters that JSON.stringify leaves as is.
  UNSAFE_TEXT = /[\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g;

/**
 * Document text in a message: plain identifiers stay bare; anything else is quoted, with unsafe characters escaped.
 * The excerpt limit applies to the escaped text, so escaping cannot lengthen a message past its bound.
 */
function quoteText(value: string): string {
  const max = DIAGNOSTIC_BOUNDS.maxExcerptCodeUnits, head = excerpt(value);
  if (BARE_ARG.test(head)) {
    return head;
  }
  let text = "", used = 0;
  for (const char of value.slice(0, max + 1)) {
    const escaped = JSON.stringify(char).slice(1, -1)
      .replace(UNSAFE_TEXT, (unsafe) => "\\u" + unsafe.charCodeAt(0).toString(16).padStart(4, "0"));
    if (used + char.length > max || text.length + escaped.length > max) {
      break;
    }
    text += escaped;
    used += char.length;
  }
  return `"${text}${used < value.length ? `...(+${value.length - used})` : ""}"`;
}

function formatArg(value: string | number | boolean): string {
  return typeof value === "string" ? quoteText(value) : String(value);
}

/**
 * Compact rule message: `[runetree] <rule>[ at <path>][: name=value ...]`.
 * Built only from structured fields; readable explanations live in runetree-utils.
 */
export function ruleMessage(rule: string, args?: ErrorArgs, path?: ReadonlyArray<string | number>): string {
  const location = path && path.length > 0 ? " at " + path.map((segment) => quoteText(String(segment))).join(".") : "",
    names = args ? objectKeys(args) : [],
    values = names.length > 0 ? ": " + names.map((name) => `${name}=${formatArg(<string | number | boolean>args?.[name])}`).join(" ") : "";
  return `[runetree] ${rule}${location}${values}`;
}

/** The single constructor for library errors: rule ID, arguments and context in, compact message out. */
export function ruleError(code: RuneTreeErrorCode, rule: string, args?: ErrorArgs,
  context?: Omit<ErrorContext, "rule" | "args">, cause?: unknown): RuneTreeError {
  return new RuneTreeError(code, ruleMessage(rule, args, context?.path), {
    ...(cause !== undefined ? {cause} : {}),
    context: {...context, rule, ...(args ? {args} : {})}
  });
}

export function resultOk<Value>(value: Value): ResultOk<Value> {
  const result = {ok: <const>true, value};
  defineProperty(result, "unwrap", {
    enumerable: false,
    writable: true,
    value: () => value,
  });
  return <ResultOk<Value>>result;
}

export function resultError<Failure>(error: Failure): ResultError<Failure> {
  const result = {ok: <const>false, error};
  defineProperty(result, "unwrap", {
    enumerable: false,
    writable: true,
    value: (...defaults: [] | [unknown]): unknown => {
      if (defaults.length > 0) {
        return defaults[0];
      }
      throw error;
    },
  });
  return <ResultError<Failure>>result;
}

export function resultErrorOrThrow(cause: unknown): ResultError<RuneTreeError> {
  if (cause instanceof RuneTreeError) {
    return resultError(cause);
  }
  throw cause;
}

export function createValidError(rule: string, args: ErrorArgs | undefined, type: string, cause?: unknown): RuneTreeError {
  return ruleError(RuneTreeErrorCode.INVALID_JD, rule, args, {operation: "Verify", jdType: type}, cause);
}

/** Run a boolean check, preserving RuneTree errors and wrapping external failures. */
export function validateCheck(check: () => boolean): import("../core/interfaces.js").Result<boolean> {
  try {
    if (!check()) {
      return resultError(createValidError("validate.failed", undefined, "validateCheck"));
    }
    return resultOk(true);
  } catch (cause: unknown) {
    return resultError(cause instanceof RuneTreeError ? cause : createValidError("validate.threw", undefined, "validateCheck", cause));
  }
}
