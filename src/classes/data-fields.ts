// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {getPrototypeOf, isArray} from "../core/aliases.js";
import {DEFAULT_PROCESSING_LIMITS, limitsFor, preflightBatch, snapshotSubmitted} from "../io/processing-limits.js";
import {fieldValidator, runeField} from "../runeset/rune-set-access.js";
import {RuneMutation} from "../tree/mutations.js";
import {type Result, type RuneDataJD, type RuneDataJDValues, type RuneDataPatch, type RuneDataPatchJD} from "../core/interfaces.js";


import {isRuneStoreValue} from "../core/validators.js";
import type {IRune} from "./class-interfaces.js";

import {cloneJson, isObjectOrFunction} from "../util/std-funcs.js";
import {resultError, resultOk, RuneTreeError, RuneTreeErrorCode, type ErrorArgs} from "../util/error.js";

/*
  Field-value and input-shape checks used by RuneData. Plain functions: callers pass the rune whose
  Items apply and an error factory that adds the node's error context.
*/

/** Builds an operation error with the calling node's context and path (RuneData.#operationError). */
export type NodeErrorFactory = (code: RuneTreeErrorCode, rule: string, args: ErrorArgs | undefined, operation: string,
  cause?: unknown) => RuneTreeError;

/** Detached copy of a stored object or array value; primitives are returned as is. */
export function cloneFieldValue<InputOrOutput>(newVal: InputOrOutput): InputOrOutput {
  return (isObjectOrFunction(newVal) || isArray(newVal)) ? cloneJson(newVal) : newVal;
}

/** Copy a batch input's own enumerable fields into a null-prototype snapshot, rejecting non-plain objects. */
/** Evaluate own enumerable getters once, then detach before inspecting idrune or validating fields. */
export function snapshotBatch(input: RuneDataJD | RuneDataPatch | RuneDataPatchJD, operation: RuneMutation,
  fail: NodeErrorFactory, owner?: WeakKey): Result<RuneDataPatchJD> {
  try {
    if (!input || typeof input !== "object" || isArray(input)) {
      return resultError(fail(RuneTreeErrorCode.INVALID_JD,
        "record.batch.shape", undefined, operation));
    }
    const prototype = getPrototypeOf(input);
    if (prototype !== Object.prototype && prototype !== null) {
      return resultError(fail(RuneTreeErrorCode.INVALID_JD,
        "record.batch.shape", undefined, operation));
    }
    preflightBatch(input, owner);
    const snapshot = <RuneDataPatchJD>snapshotSubmitted(input, owner ? limitsFor(owner) : DEFAULT_PROCESSING_LIMITS);
    return resultOk(snapshot);
  } catch (cause: unknown) {
    return resultError(fail(RuneTreeErrorCode.JSON_CONVERSION,
      "record.batch.copy", undefined, operation, cause));
  }
}

/**
 * Normalize and validate each named field of a batch candidate before anything is stored: input
 * conversion, required checks, JSON validity, then the Field validator on an isolated copy.
 * An undeclared key fails the batch. A normalized optional absence is removed from modObj.
 * The first failure is returned.
 */
export function validateFields(rune: IRune, updateKeys: readonly string[], modObj: RuneDataJD,
  fail: NodeErrorFactory): Result<RuneDataJD> {
  let firstError;
  for (const itemName of updateKeys) {
    const fieldRef = runeField(rune, itemName, false);
    let checkVal: RuneDataJDValues | undefined,
      isValid: boolean;

    if (!fieldRef) {
      firstError = fail(RuneTreeErrorCode.MISSING_REFERENCE,
        "field.undeclared", {key: itemName}, "updateKeys");
      break;
    }

    try {
      // Input transformation: Batch normalization must be recorded as stored results for deterministic replay.
      checkVal = fieldValidator(fieldRef).input(modObj[itemName]);
    } catch (cause: unknown) {
      firstError = fail(RuneTreeErrorCode.OPERATION_FAILED,
        "field.convert", {key: itemName, type: fieldRef.type}, "updateKeys", cause);
      break;
    }

    if (checkVal === undefined) {
      if (fieldRef.required) {
        firstError = fail(RuneTreeErrorCode.REQUIRED_VALUE, "field.required", {key: itemName},
          "updateKeys");
        break;
      }

      delete modObj[itemName];
      continue;
    }
    if (!isRuneStoreValue(checkVal)) {
      firstError = fail(RuneTreeErrorCode.INVALID_JD, "field.value.json", {key: itemName},
        "updateKeys");
      break;
    }

    const validationValue = cloneFieldValue(checkVal);
    try {
      // Validation: Isolate callback mutations from the normalized value that will be stored.
      isValid = fieldValidator(fieldRef).isValue(validationValue);
    } catch (cause: unknown) {
      firstError = fail(RuneTreeErrorCode.OPERATION_FAILED,
        "field.validate.threw", {key: itemName, type: fieldRef.type}, "updateKeys", cause);
      break;
    }

    if (!isValid) {
      firstError = fail(RuneTreeErrorCode.OPERATION_FAILED,
        "field.value.invalid", {key: itemName, type: fieldRef.type}, "updateKeys");
      break;
    } else {
      if (!isRuneStoreValue(validationValue)) {
        firstError = fail(
          RuneTreeErrorCode.INVALID_JD,
          "field.value.json-after", {key: itemName},
          "updateKeys");
        break;
      }

      modObj[itemName] = cloneFieldValue(checkVal);
    }
  }

  if (firstError) {
    return resultError(firstError);
  } else {
    return resultOk(modObj);
  }
}

// Compatibility export; shape checks do not depend on mutation/field dispatch.
export {assertDataJD} from "../core/data-definition.js";
