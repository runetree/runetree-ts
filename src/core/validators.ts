// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze, getOwnPropertyDescriptor, getPrototypeOf, isArray, objectEntries, objectKeys} from "./aliases.js";
import type {
  FuncJsonValueValidator,
  FuncValueInput,
  IFieldValidator,
  Info,
  JDValue,
  RuneDataJD,
} from "./interfaces.js";
import {isArrayIndex, isContainerPrototype, isDataDescriptor, isOrdinaryPrimitive} from "./value-checks.js";
import {isNil, UUID} from "../util/std-funcs.js";
import type {__ANY, IntAny, IntObject} from "./internal.js";
import {TIMESTAMP_MS_MAX, MIN_NAME_CHAR, PROTOTYPE_NAMES} from "./statics.js";
import {RuneTreeErrorCode, ruleError, ruleMessage} from "../util/error.js";
import {getRegEx} from "../util/regex.js";


// Keep recursive closure setup off the primitive path, including engine-created contexts.
function validateInputContainer(value: unknown): void {
  if (!value || typeof value !== "object") {
    throw new TypeError(ruleMessage("value.unsupported"));
  }
  const array = isArray(value), keys = Reflect.ownKeys(value);
  if (!isContainerPrototype(getPrototypeOf(value), array)) {
    throw new TypeError(ruleMessage("value.prototype"));
  }
  for (const key of keys) {
    if (array && key === "length") {
      continue;
    }
    const descriptor = getOwnPropertyDescriptor(value, key);
    if (typeof key !== "string" || key === "toJSON" || !isDataDescriptor(descriptor)
        || !isOrdinaryPrimitive(descriptor.value)) {
      throw new TypeError(ruleMessage("value.collection.member"));
    }
    if (array ? !isArrayIndex(key, value.length) : PROTOTYPE_NAMES.includes(key) || !key.isWellFormed()) {
      throw new TypeError(ruleMessage("value.member-name"));
    }
  }
  if (array && keys.length !== value.length + 1) {
    throw new TypeError(ruleMessage("value.array.sparse"));
  }
}

/** Validate each Item value independently; undefined at the root denotes deletion. */
export function preInputValidator(value: unknown): void {
  try {
    if (value === undefined) {
      return;
    }
    if (typeof value !== "object") {
      if (isOrdinaryPrimitive(value)) {
        return;
      }
      throw new TypeError(ruleMessage("value.depth"));
    }
    validateInputContainer(value);
  } catch (cause: unknown) {
    throw ruleError(RuneTreeErrorCode.INVALID_JD, "value.boundary", undefined, {operation: "preInputValidator"}, cause);
  }
}

/** Preserve ordinary-data checks before values reach the fixed type validators. */
export const builtinInput: FuncValueInput = (value) => {
  try {
    preInputValidator(value);
    return value;
  } catch (cause: unknown) {
    throw ruleError(RuneTreeErrorCode.INT_VALIDATOR, "value.builtin", undefined, {operation: "builtinInput"}, cause);
  }
};

export const autoFailValidator: IFieldValidator = freeze({
  type: "unmapped", input: builtinInput, isValue: () => false
});

// Container allocation and reflection retain their original error boundaries.
function isStoreContainer(value: IntAny | JDValue, orObjAry: boolean): boolean {
  // RuneTree does not store null values for simplicity, and undefined s do not exist, and raw Date is not accepted
  const ancestors = new WeakSet<IntObject | IntAny[]>();

  function visit(current: IntAny): boolean {
    if (isOrdinaryPrimitive(current)) {
      return true;
    }

    if (current === null || typeof current !== "object" || !orObjAry) {
      return false;
    }

    const array = isArray(current),
      prototype = getPrototypeOf(current);

    // Reject boxed primitives, typed arrays, dates, class instances,
    // and custom prototypes with inherited serialization behavior.
    if (!isContainerPrototype(prototype, array)) {
      return false;
    }

    if (ancestors.has(current)) {
      return false;
    }
    ancestors.add(current);

    try {
      const keys = Reflect.ownKeys(current);
      for (const key of keys) {
        if (array && key === "length") {
          continue;
        }

        // Symbols and custom serialization hooks are not stored JSON.
        if (typeof key !== "string" || key === "toJSON") {
          return false;
        }
        // Prototype-sensitive and malformed member names are not portable stored JSON.
        if (!array && (PROTOTYPE_NAMES.includes(key) || !key.isWellFormed())) {
          return false;
        }

        const descriptor = getOwnPropertyDescriptor(current, key);

        // Reject accessors without executing them, and properties
        // JSON serialization would silently omit.
        if (!isDataDescriptor(descriptor)) {
          return false;
        }

        if (array && !isArrayIndex(key, current.length)) {
          return false;
        }

        if (!visit(descriptor.value)) {
          return false;
        }
      }
      // Arrays must be dense: own keys are indexes plus "length".
      return !array || keys.length === current.length + 1;
    } finally {
      ancestors.delete(current);
    }
  }

  try {
    return visit(<IntAny>value);
  } catch {
    // Reflection can throw for revoked proxies or hostile proxy traps.
    return false;
  }
}

export function isRuneStoreValue(value: IntAny | JDValue, orObjAry = true): boolean {
  if (typeof value === "object") {
    return isStoreContainer(value, orObjAry);
  }
  try {
    return isOrdinaryPrimitive(value);
  } catch {
    return false;
  }
}

export const isStrMin4: FuncJsonValueValidator = (checkVal: JDValue):boolean =>
  Boolean((typeof checkVal === "string") && (<string>checkVal).length >= MIN_NAME_CHAR);

/** Record metadata names follow the stave key rule (2-64 characters); other metadata roles have separate rules. */
export const isRecordInfoName: FuncJsonValueValidator = (checkVal: JDValue): boolean =>
  typeof checkVal === "string" && getRegEx("key").test(checkVal);


// Manual validation of any JavaScript array, confirms just isArray and length
export function isArrayWithLen<Type extends __ANY[]>(arrayLike: Type | undefined): boolean {
  const rtnBool = (!isNil(arrayLike) && isArray(arrayLike));
  return (rtnBool) ? arrayLike.length > 0 : false;
}

export const isInfoDate: FuncJsonValueValidator = (checkVal: JDValue):boolean =>
  typeof checkVal === "number" && Number.isSafeInteger(checkVal) && Math.abs(checkVal) <= TIMESTAMP_MS_MAX;

/** Document metadata names are nonempty Unicode display labels, not filesystem paths. */
export const isInfoName: FuncJsonValueValidator = (value: JDValue): boolean =>
  typeof value === "string" && value.length > 0 && value.isWellFormed();

export const isInfo = (inSet: Info, compact: boolean = false): boolean => {
  const keys: string[] = ["name", "uniqId", "created", "modified"],
    verifyActs: FuncJsonValueValidator[] = [isInfoName, UUID.isId, isInfoDate, isInfoDate];

  if (!inSet || objectKeys(inSet).length !== keys.length) {
    return false;
  }
  // Compact metadata belongs to records: its name is a stave and its uniqId may use the Base64url form.
  if (compact) {
    verifyActs[0] = isRecordInfoName;
    verifyActs[1] = UUID.isDataId;
  }
  for (const [key, value] of objectEntries(inSet)) {
    const keyIdx = keys.indexOf(key),
      verType = (keyIdx !== -1) ? verifyActs[keyIdx] : () => false,
      isValid = (verType && keyIdx !== -1 && !isNil(value)) ? verType(value) : false;

    if (isValid) {
      keys.splice(keyIdx, 1);
      verifyActs.splice(keyIdx, 1);
    }
  }
  return (keys.length === 0);
};


export const childTreeDepth = (startArray: RuneDataJD[]) => {
  let highestDepth = 0;
  const findChildDepth = (childArray: RuneDataJD[], lastDepth: number) => {
    let newDepth = lastDepth + 1;
    for (const subData of childArray) {
      if (newDepth > highestDepth) {
        highestDepth = newDepth;
      }
      if (subData.branches) {
        findChildDepth(subData.branches, newDepth);
      }
    }
  };
  findChildDepth(startArray, 0);
  return highestDepth;
};
