// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import {getOwnPropertyDescriptor, getPrototypeOf, isArray} from "./aliases.js";
import type {FuncJsonValueValidator} from "./interfaces.js";
import {PROTOTYPE_NAMES} from "./statics.js";
import {isArrayIndex, isContainerPrototype, isDataDescriptor} from "./value-checks.js";
import {RuneTreeErrorCode, ruleError} from "../util/error.js";

export const createObjCheck = (objType: string, itemType: string): FuncJsonValueValidator => {
  const checks: Record<string, (value: unknown) => boolean> = {
      string: (value) => typeof value === "string" && value.isWellFormed(),
      boolean: (value) => typeof value === "boolean",
      number: (value) => typeof value === "number" && Number.isFinite(value),
      integer: Number.isInteger,
      "int-pos": (value) => typeof value === "number" && Number.isInteger(value) && value >= 0,
      "safe-int": Number.isSafeInteger
    },
    check = checks[itemType];
  if (!check) {
    throw ruleError(RuneTreeErrorCode.REQUIRED_VALUE, "internal.collection.member-type");
  }
  return (value) => {
    const array = isArray(value);
    if (!value || typeof value !== "object" || array !== (objType === "array")
        || !isContainerPrototype(getPrototypeOf(value), array)) {
      return false;
    }
    const keys = Reflect.ownKeys(value);
    if (array && keys.length !== value.length + 1) {
      return false;
    }
    for (const key of keys) {
      if (array && key === "length") {
        continue;
      }
      const descriptor = getOwnPropertyDescriptor(value, key);
      if (typeof key !== "string" || !isDataDescriptor(descriptor) || !check(descriptor.value)
          || (array ? !isArrayIndex(key, value.length) : key === "toJSON" || PROTOTYPE_NAMES.includes(key) || !key.isWellFormed())) {
        return false;
      }
    }
    return true;
  };
};
