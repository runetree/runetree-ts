// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {getOwnPropertyDescriptor, getPrototypeOf, hasOwn, isArray, objectEntries, objectKeys} from "./aliases.js";
import type {FieldConstraint} from "./constraints.js";
import {type JDRecord, type Result, type RuneDataJD, type RuneFieldJD, type RuneJD} from "./interfaces.js";
import {DATAJD_WORDS, RESTRICT_WORDS, RUNESET_LIMITS} from "./statics.js";
import {countsConflict, isChildKeys, isCountValue} from "./definition-rules.js";
import {hasRuneSetStringLength, isStructuralId} from "../runeset/rune-set-limits.js";
import {isFieldKey, isRecordStave, isStave} from "./field-types.js";
import {createValidError, excerpt, resultError, resultOk, type ErrorArgs} from "../util/error.js";
import {isDataDescriptor, isFiniteNumber, isOrdinaryPrimitive} from "./value-checks.js";
import {hasOwnKey, isNil} from "../util/std-funcs.js";

type KeyedId = RuneDataJD | RuneFieldJD | RuneJD;


export const assertDataKeys = (dataJD: RuneDataJD) => {
  let rtnVal = true;

  for (const [key, value] of objectEntries(dataJD)) {
    if (RESTRICT_WORDS.indexOf(key) !== -1) {
      throw createValidError("record.key.reserved", {key, stave: dataJD.stave}, "assertDataKeys");
    }
    if (DATAJD_WORDS.indexOf(key) === -1) {
      if (!isFieldKey(key) || isNil(value)) {
        throw createValidError("record.key.format", {key, stave: dataJD.stave},
          "assertDataKeys");
      }
    }
  }

  return rtnVal;
};

export const assertAllowedKeys = (type: string, goodKeys: readonly string[], jsObj: JDRecord) => {
  let otherKeys: string[] = [];
  for (const key of objectKeys(jsObj)) {
    if (goodKeys.indexOf(key) === -1) {
      otherKeys.push(key);
    }
  }
  if (otherKeys.length > 0) {
    throw createValidError("definition.keys.unknown", {keys: excerpt(otherKeys.join(","))}, type);
  }
};

export const assertCoreSD = (dataJD: KeyedId, rtcType: string, keyValidator: typeof isStave = isStave,
  slots: number = RUNESET_LIMITS.runeIdSlots): boolean => {

  const isRuneData = rtcType.startsWith("RuneData");
  let keyName;
  if (isRuneData) {
    keyName = "stave";
  } else if (rtcType.startsWith("RuneField")) {
    keyName = "key";
  } else {
    keyName = "name";
  }
  const idName = keyName === "stave" ? "rune" : "id",
    key = dataJD[keyName], id = dataJD[idName],
    hasKey = hasOwnKey(dataJD, keyName) && (typeof key === "string"),
    hasId = hasOwnKey(dataJD, idName) && typeof id === "number",
    keyValid = hasKey && (isRuneData ? isRecordStave(key) : keyValidator(key)),
    idValid: boolean = hasId && isStructuralId(id, slots);
  if (!hasKey) {
    throw createValidError("definition.key.missing", {name: keyName}, rtcType + ".identity");
  }
  if (!hasId) {
    throw createValidError("definition.id.missing", {name: idName}, rtcType + ".identity");
  }

  if (hasKey && !keyValid) {
    throw createValidError("definition.key.format", {name: keyName, key}, rtcType + ".identity");
  }

  if (hasId && !idValid) {
    throw createValidError("definition.id.range", {name: idName, key, max: slots - 1}, rtcType + ".identity");
  }

  return hasKey && keyValid && hasId && idValid;
};

export const validateRecordIdentity = (dataJD: KeyedId, rtcType: string): Result<boolean> => {
  let checkVal;
  try {
    checkVal = assertCoreSD(dataJD, rtcType);
  } catch (cause: unknown) {
    return resultError(createValidError("definition.identity.check", undefined, rtcType, cause));
  }
  if (!checkVal) {
    return resultError(createValidError("definition.identity.invalid", undefined, rtcType));
  }
  return resultOk(true);
};




/** System identity Items are generated internally, not user declarations. */
export function assertFieldRequiredRule(item: RuneFieldJD): void {
  if (item.required !== undefined && typeof item.required !== "boolean") {
    throw createValidError("field.required.type", undefined, "RuneField." + item.key);
  }
}

export function assertRuneStructureOptions(rune: RuneJD): void {
  const context = "Rune." + rune.name;
  if (hasOwn(rune, "rule")) {
    throw createValidError("rune.rule.obsolete", undefined, context);
  }
  for (const key of <const>["required", "repeatable"]) {
    if (hasOwn(rune, key)) {
      throw createValidError("rune.count.obsolete", {key}, context);
    }
  }
  for (const key of <const>["minCount", "maxCount"]) {
    if (hasOwn(rune, key) && !isCountValue(rune[key])) {
      throw createValidError("rune.count.type", {key}, context);
    }
  }
  if (countsConflict(rune.minCount, rune.maxCount)) {
    throw createValidError("rune.count.order", undefined, context);
  }
  if (hasOwn(rune, "childKeys") && !isChildKeys(rune.childKeys)) {
    throw createValidError("rune.child-keys", undefined, context);
  }
}

function isConstraintEnum(value: unknown): boolean {
  if (!isArray(value)
      || getPrototypeOf(value) !== Array.prototype) {
    return false;
  }
  const lengthDescriptor = getOwnPropertyDescriptor(value, "length"),
    length = lengthDescriptor?.value;

  if (typeof length !== "number" || !Number.isSafeInteger(length) || (length === 0 || length > RUNESET_LIMITS.maxEnumValues)
      || length < 0 || Reflect.ownKeys(value).length !== length + 1) {
    return false;
  }

  for (let index = 0; index < length; index += 1) {
    const descriptor = getOwnPropertyDescriptor(value, String(index));
    if (!isDataDescriptor(descriptor)
        || !isOrdinaryPrimitive(descriptor.value)
        || (typeof descriptor.value === "string" && !hasRuneSetStringLength(descriptor.value, RUNESET_LIMITS.maxEnumStringLength))) {
      return false;
    }
  }
  return true;
}

function isConstraintConstant(value: unknown): boolean {
  return isOrdinaryPrimitive(value) && (typeof value !== "string"
    || hasRuneSetStringLength(value, RUNESET_LIMITS.maxConstStringLength));
}

const isConstraintEntry = (key: string, value: unknown) => {
    switch (key) {
      case "minimum":
      case "maximum":
      case "exclusiveMinimum":
      case "exclusiveMaximum":
        return isFiniteNumber(value);
      case "multipleOf":
        return typeof value === "number" && Number.isFinite(value) && value > 0;
      case "minLength":
      case "maxLength":
      case "minItems":
      case "maxItems":
      case "minProperties":
      case "maxProperties":
        return typeof value === "number"
              && Number.isSafeInteger(value) && value >= 0;
      case "uniqueItems":
        return typeof value === "boolean";
      case "enum":
        return isConstraintEnum(value);
      case "const":
        return isConstraintConstant(value);
      default:
        return false;
    }
  },

  NUMERIC_FIELD_TYPES = new Set<string>(["numb", "int32", "uint32", "safe-int", "enum-int", "timestamp-ms"]),
  STRING_FIELD_TYPES = new Set<string>(["str", "uuid", "uuid-v7", "date", "hex", "base64url"]),
  // Vectors and the system types rune/stave accept no constraint keywords.
  UNCONSTRAINED_FIELD_TYPES = new Set<string>(["vec2", "vec3", "vec4", "rune", "stave"]),
  ARRAY_FIELD_TYPES = new Set<string>(["vec2", "vec3", "vec4", "ary-safe-int", "ary-bool", "ary-num", "ary-str"]),
  OBJECT_FIELD_TYPES = new Set<string>(["obj-safe-int", "obj-str", "obj-bool", "obj-num"]),

  isConstraintCompatible = (key: string, fieldType?: string): boolean => {
    if (fieldType === undefined) {
      return true;
    }
    if (UNCONSTRAINED_FIELD_TYPES.has(fieldType)) {
      return false;
    }
    switch (key) {
      case "minimum":
      case "maximum":
      case "exclusiveMinimum":
      case "exclusiveMaximum":
      case "multipleOf":
        return NUMERIC_FIELD_TYPES.has(fieldType);
      case "minLength":
      case "maxLength":
        return STRING_FIELD_TYPES.has(fieldType);
      case "minItems":
      case "maxItems":
      case "uniqueItems":
        return ARRAY_FIELD_TYPES.has(fieldType);
      case "minProperties":
      case "maxProperties":
        return OBJECT_FIELD_TYPES.has(fieldType);
      case "enum":
        return !["ary-bool", "obj-bool", "vec2", "vec3", "vec4"].includes(fieldType);
      case "const":
        return !ARRAY_FIELD_TYPES.has(fieldType) && !OBJECT_FIELD_TYPES.has(fieldType);
      default:
        return false;
    }
  };

export function assertConstraintCompatible(type: string, constraint: FieldConstraint | undefined): void {
  if (constraint === undefined) {
    return;
  }
  for (const key of Reflect.ownKeys(constraint)) {
    if (typeof key !== "string" || !hasOwn(constraint, key)) {
      continue;
    }
    if (!isConstraintCompatible(key, type)) {
      throw createValidError("constraint.keyword.type", {keyword: key, type}, "RuneField");
    }
  }
}

export const isConstraintObj = (inConstObj: unknown, fieldType?: string): boolean => {
  try {
    if (inConstObj === null || typeof inConstObj !== "object"
        || isArray(inConstObj)) {
      return false;
    }

    const prototype = getPrototypeOf(inConstObj);
    if (prototype !== Object.prototype && prototype !== null) {
      return false;
    }

    const keys = Reflect.ownKeys(inConstObj);
    if (keys.length === 0) {
      return false;
    }
    for (const key of keys) {
      if (typeof key !== "string") {
        return false;
      }

      const descriptor = getOwnPropertyDescriptor(inConstObj, key);
      if (!isDataDescriptor(descriptor)) {
        return false;
      }

      if (!isConstraintEntry(key, descriptor.value) || !isConstraintCompatible(key, fieldType)) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
};

/** Shared by document and prepared topology validation. */
export function childCardinalityError(rune: {minCount?: number; maxCount?: number},
  count: number): readonly [rule: string, args: ErrorArgs] | undefined {
  const minCount = rune.minCount ?? 0, maxCount = rune.maxCount ?? 0;
  if (count < minCount) {
    return ["structure.count.min", {min: minCount}];
  }
  if (maxCount > 0 && count > maxCount) {
    return ["structure.count.max", {max: maxCount}];
  }
  return undefined;
}
