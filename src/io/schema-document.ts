// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze, getOwnPropertyDescriptor, getPrototypeOf, isArray, isFrozen} from "../core/aliases.js";
import {RuneSet, tryCreateRuneSet} from "../classes/rune-set.js";
import type {IRuneSet, IRuneTree} from "../classes/class-interfaces.js";
import type {Result, RuneTreeJD} from "../core/interfaces.js";
import {resultError, resultOk, RuneTreeError, RuneTreeErrorCode, ruleError} from "../util/error.js";
import {
  tryCreatePortableRuneTree,
  tryValidatePortableRuneTree,
  type RuneTreePortableOptions,
  type RuneTreeValidatePortableOptions
} from "./portable-file.js";
import {portableRepresentation} from "./portable-representation.js";
import type {RuneTreeExpectOptions} from "../runeset/rune-set-expect.js";
import type {RuneModel, TypedRuneSet, TypedRuneTree} from "../runeset/typed-model.js";
import {normalizeLanguage} from "../util/std-funcs.js";

import {resolveProcessingLimits, type RuneTreeProcessingLimits} from "./processing-limits.js";

/**
 * Validated schema-only RuneTree. `document` is the ordinary envelope with `data: []`.
 * `runeSet` is a reusable definition. This is not an editable data runtime.
 */
export interface SchemaDocument {
  readonly document: RuneTreeJD;
  readonly runeSet: IRuneSet;
}

export interface SchemaDocumentLoadOptions {
  readonly limits?: Partial<RuneTreeProcessingLimits>;
}

export interface SchemaDocumentParseOptions extends SchemaDocumentLoadOptions {
  readonly maxBytes?: number;
}


function failure(cause: unknown, operation: string): Result<never> {
  return resultError(cause instanceof RuneTreeError ? cause
    : ruleError(RuneTreeErrorCode.OPERATION_FAILED, "schema.load", undefined, {jdType: "RuneTree", operation}, cause));
}

function reject(operation: string, rule: string): Result<never> {
  return resultError(ruleError(RuneTreeErrorCode.DATA_STRUCTURE, rule, undefined, {jdType: "RuneTree", operation}));
}

function assertOptions(options: unknown, allowed: readonly PropertyKey[], operation: string): void {
  if (options === undefined) {
    return;
  }
  const invalid = !options || typeof options !== "object" || getPrototypeOf(options) !== Object.prototype
    || Reflect.ownKeys(options).some((key) => {
      const descriptor = getOwnPropertyDescriptor(options, key);
      return !allowed.includes(key) || !descriptor?.enumerable || !("value" in descriptor);
    });
  if (invalid) {
    throw ruleError(RuneTreeErrorCode.CONFIG_ERROR, "options.schema", {allowed: allowed.join(", ")}, {jdType: "RuneTree", operation});
  }
}

function freezeJson(value: unknown): void {
  if (!value || typeof value !== "object" || isFrozen(value)) {
    return;
  }
  for (const child of Object.values(value)) {
    freezeJson(child);
  }
  freeze(value);
}

function assertHandle(schema: SchemaDocument, operation: string): void {
  if (!schema || typeof schema !== "object" || !(schema.runeSet instanceof RuneSet)
    || !isArray(schema.document?.data) || schema.document.data.length !== 0) {
    throw ruleError(RuneTreeErrorCode.INVALID_JD, "schema.handle", undefined, {jdType: "RuneTree", operation});
  }
}

function publish(document: RuneTreeJD, runeSet: IRuneSet): SchemaDocument {
  const copy = structuredClone(document);
  copy.data = [];
  copy.runeSet = runeSet.toRTJ();
  const lang = normalizeLanguage(copy.lang ?? "");
  if (lang === "en") {
    delete copy.lang;
  } else {
    copy.lang = lang;
  }
  freezeJson(copy);
  return freeze({document: copy, runeSet});
}

function compileDefinition(document: RuneTreeJD): Result<IRuneSet> {
  return tryCreateRuneSet(structuredClone(document.runeSet));
}

function ownedEnvelope(input: unknown, limits: Partial<RuneTreeProcessingLimits> | undefined): RuneTreeJD {
  return portableRepresentation(input, resolveProcessingLimits(limits));
}

/** Only accepts the privately owned result of portable representation validation. */
function finishSchema(document: RuneTreeJD, operation: string): Result<SchemaDocument> {
  const definition = compileDefinition(document);
  if (!definition.ok) {
    return definition;
  }
  if (!isArray(document.data) || document.data.length !== 0) {
    return reject(operation, "schema.data.nonempty");
  }
  return resultOk(publish(document, definition.value));
}

function loadEnvelope(input: unknown, options: SchemaDocumentLoadOptions | undefined,
  operation: string): Result<SchemaDocument> {
  try {
    assertOptions(options, ["limits"], operation);
    return finishSchema(ownedEnvelope(input, options?.limits), operation);
  } catch (cause: unknown) {
    return failure(cause, operation);
  }
}

/** Load a parsed portable document that explicitly contains `data: []`. Nonempty data is rejected. */
export function tryLoadSchemaDocument(input: unknown, options?: SchemaDocumentLoadOptions): Result<SchemaDocument> {
  return loadEnvelope(input, options, "tryLoadSchemaDocument");
}

/** Parse raw JSON, then load it with schema-only rules. Byte and processing budgets still apply. */
export function tryParseSchemaDocument(input: unknown, options?: SchemaDocumentParseOptions): Result<SchemaDocument> {
  try {
    assertOptions(options, ["limits", "maxBytes"], "tryParseSchemaDocument");
    const validateOptions: RuneTreeValidatePortableOptions = {
        ...(options?.maxBytes !== undefined ? {maxBytes: options.maxBytes} : {}),
        ...(options?.limits !== undefined ? {limits: options.limits} : {})
      },
      parsed = tryValidatePortableRuneTree(input,
        options?.maxBytes !== undefined || options?.limits !== undefined ? validateOptions : undefined);
    if (!parsed.ok) {
      return parsed;
    }
    // The raw reader already checked budgets/representation and owns this value.
    // Keep the existing schema-only diagnostic operation while skipping revalidation/copying.
    return finishSchema(parsed.value, "tryLoadSchemaDocument");
  } catch (cause: unknown) {
    return failure(cause, "tryParseSchemaDocument");
  }
}

/**
 * Copy a validated definition into a schema-only envelope.
 * Empty data uses schema-only validation. Nonempty data is accepted only after the whole
 * document passes instantiated-data validation. The source object is not modified.
 */
export function tryExtractSchemaDocument(input: unknown, options?: SchemaDocumentLoadOptions): Result<SchemaDocument> {
  try {
    assertOptions(options, ["limits"], "tryExtractSchemaDocument");
    const document = ownedEnvelope(input, options?.limits),
      definition = compileDefinition(document);
    if (!definition.ok) {
      return definition;
    }
    if (!isArray(document.data)) {
      return reject("tryExtractSchemaDocument", "schema.data.nonempty");
    }
    if (document.data.length !== 0) {
      const loaded = tryCreatePortableRuneTree(structuredClone(document),
        options?.limits !== undefined ? {limits: options.limits} : undefined);
      if (!loaded.ok) {
        return loaded;
      }
    }
    return resultOk(publish(document, definition.value));
  } catch (cause: unknown) {
    return failure(cause, "tryExtractSchemaDocument");
  }
}

/** Clone the validated envelope. The clone has `data: []` and does not share objects with the handle. */
export function exportSchemaDocument(schema: SchemaDocument): RuneTreeJD {
  assertHandle(schema, "exportSchemaDocument");
  return structuredClone(schema.document);
}

/**
 * Build a data runtime only from a complete candidate array.
 * Required records and fields are enforced by ordinary portable construction.
 */
export function tryInstantiateDataDocument<M extends RuneModel>(schema: SchemaDocument, data: unknown,
  options: RuneTreePortableOptions & RuneTreeExpectOptions<TypedRuneSet<M>>): Result<TypedRuneTree<M>>;
export function tryInstantiateDataDocument(schema: SchemaDocument, data: unknown,
  options?: RuneTreePortableOptions): Result<IRuneTree>;
export function tryInstantiateDataDocument(schema: SchemaDocument, data: unknown,
  options?: RuneTreePortableOptions): Result<unknown> {
  try {
    assertHandle(schema, "tryInstantiateDataDocument");
    assertOptions(options, ["limits", "expect", "expectMode", "versionPolicy"], "tryInstantiateDataDocument");
    if (!isArray(data)) {
      return reject("tryInstantiateDataDocument", "schema.instantiate.data");
    }
    // The portable loader checks the original representation and budgets before taking ownership.
    const document = {...schema.document, data};
    return tryCreatePortableRuneTree(document, options);
  } catch (cause: unknown) {
    return failure(cause, "tryInstantiateDataDocument");
  }
}
