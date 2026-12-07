// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {isArray, objectKeys} from "../core/aliases.js";
import type {
  FuncJsonValueValidator,
  IdentifiableField,
  IdentifiableRune,
  IFieldValidator,
  Info,
  RuneDataJD
} from "../core/interfaces.js";
import {hasOwnKey, isNil, isObjectOrFunction, jsonEqual, readKey, UUID} from "./std-funcs.js";
import {createValidError, RuneTreeErrorCode, validateCheck, ruleError} from "./error.js";

const checkObjKeys = (inArray: string[], chkObj: RuneDataJD,
  validateFuncs: FuncJsonValueValidator[] = []): string[] | boolean => {
  let rtnErrArray: string[] = [],
    rtnBol = false;

  if (validateFuncs.length !== inArray.length && validateFuncs.length !== 0) {
    throw ruleError(RuneTreeErrorCode.INT_VALIDATOR, "internal.verify.validators", undefined, {operation: "validateObjKeys"});
  }
  for (const key of objectKeys(chkObj).reverse()) {
    const value = chkObj[key],
      idx = inArray.indexOf(key),
      validate = (validateFuncs.length > 0 && idx > -1) ? validateFuncs[idx] : () => true,
      isValid = (typeof validate === "function" && idx > -1 && !isNil(value)) ? validate(value) : false;

    if (!isNil(value) && idx > -1 && isValid) {
      validateFuncs.splice(idx, 1);
      inArray.splice(idx, 1);
    } else if (isNil(value) && idx === -1) {
      rtnErrArray.push(`Unknown key: ${key} with no value`);
    } else if (isNil(value) && idx !== -1) {
      rtnErrArray.push(`Found expected key: '${key}' but has no value`);
    } else if (!isNil(value) && idx === -1) {
      rtnErrArray.push(`Unknown key: ${key} that has unexpected value`);
    } else if (!isNil(value) && idx !== -1 && !isValid) {
      rtnErrArray.push(`Invalid field value: found ${typeof value}`);
    }
  }
  if (inArray.length === 0) {
    rtnBol = true;
  }
  if (rtnErrArray.length > 0) {
    rtnBol = false;
  }
  return (rtnBol) ? rtnBol : rtnErrArray;
};

/** Check declared keys and values without consuming the supplied arrays. */
export const validateObjKeys = (keys: string[], data: RuneDataJD,
  checks: FuncJsonValueValidator[] = []): import("../core/interfaces.js").Result<boolean> =>
  validateCheck(() => {
    const result = checkObjKeys([...keys], data, [...checks]);
    if (result !== true) {
      throw createValidError("verify.keys", isArray(result) && result.length ? {keys: result.join(",")} : undefined, "validateObjKeys");
    }
    return true;
  });


// For default templates, this resets the key if set to the default value above.
// The maker will create default values for "default descriptions"; which can
// be modified in the maker but unique keys will be created from anything default.
// Any saved json out of a live JS or application should attach uniq key + date values.
// Default values should only be used for default unmodified descriptions/data.

// Metadata initialization: Reset placeholder identity and dates during document creation, not replay.
export const initInfo = (inSet: Info, data: boolean = false): Info => {
  const emptyUUID = UUID.GetEmpty(data);

  if (inSet.uniqId === emptyUUID) {
    // Metadata update: Baseline normalization generates identity and timestamps that replay must not regenerate.
    const now = Date.now();
    inSet.uniqId = (data) ? UUID.GetCompact() : UUID.GetNew();
    inSet.modified = now;
    inSet.created = now;
  }
  return inSet;
};


export const hasSeqIds = (coreFields: Array<{id: number}>, isItems = false): boolean => {
  if (coreFields.length === 0) {
    return true;
  }
  const startIdx = isItems ? 2 : 1,
    idSet = new Set<number>();
  for (const item of coreFields) {
    idSet.add(item.id);
  }
  if (idSet.size !== coreFields.length) {
    return false;
  }
  const endIdx = startIdx + coreFields.length - 1;
  for (let id = startIdx; id <= endIdx; id += 1) {
    if (!idSet.has(id)) {
      return false;
    }
  }
  return true;
};


export const hasUniqKeys =
  (coreFields: Array<IdentifiableField | IdentifiableRune | RuneDataJD> | undefined, keysOnly = false): boolean => {
    let len = (coreFields && coreFields.length > 1) ? coreFields.length : 0,
      justIds: number[],
      justKeys: string[],
      rtnVal = true;

    if (len > 1 && coreFields) {
      justKeys = coreFields.map((core) => {
        if ("stave" in core) {
          return core.stave;
        }
        return "key" in core ? core.key : core.name;
      });
      justKeys = [...new Set(justKeys)];
      rtnVal = (justKeys.length === coreFields.length);
      if (!keysOnly && rtnVal) {
        justIds = coreFields.map((core) => ("rune" in core ? core.rune : core.id));
        justIds = [...new Set(justIds)];
        rtnVal = (justIds.length === coreFields.length);
      }
    } else if (!coreFields) {
      return false;// ?
    }
    return rtnVal;
  };

export const assertObjProp = (object: IFieldValidator,
  objName: string, interfaceName: string) => {
  if (hasOwnKey(object, objName) && !isObjectOrFunction(readKey(object, objName))){
    throw ruleError(RuneTreeErrorCode.INT_VALIDATOR, "internal.verify.object", {interface: interfaceName, name: objName},
      {operation: "assertObjProp"});
  }
};

export const assertArrayProp = (object: IFieldValidator,
  arrayName: string, interfaceName: string) => {
  if (hasOwnKey(object, arrayName) && !isArray(readKey(object, arrayName))){
    throw ruleError(RuneTreeErrorCode.INT_VALIDATOR, "internal.verify.array", {interface: interfaceName, name: arrayName},
      {operation: "assertArrayProp"});
  }
};

export const assertFuncProp = (object: IFieldValidator,
  funcName: string, interfaceName: string) => {
  if (hasOwnKey(object, funcName) && typeof readKey(object, funcName) !== "function"){
    throw ruleError(RuneTreeErrorCode.INT_VALIDATOR, "internal.verify.function", {interface: interfaceName, name: funcName},
      {operation: "assertFuncProp"});
  }
};

export function cloneJsonExact<JDType>(unknownJSON: JDType, jdType = "func"): JDType {
  let rtnJson: JDType;

  try {
    rtnJson = JSON.parse(JSON.stringify(unknownJSON));
  } catch (cause: unknown) {
    throw ruleError(RuneTreeErrorCode.JSON_CONVERSION, "json.copy", undefined, {operation: "cloneJsonExact", jdType}, cause);
  }

  if (!jsonEqual(rtnJson, unknownJSON)) {
    throw ruleError(RuneTreeErrorCode.JSON_DATA_LOSS, "json.data-loss", undefined, {operation: "cloneJsonExact", jdType});
  }

  return rtnJson;
}
export function keyIdMatch(alphaJD: IdentifiableField, betaJD: IdentifiableField): boolean {
  return (alphaJD.key === betaJD.key && alphaJD.id === betaJD.id);
}
