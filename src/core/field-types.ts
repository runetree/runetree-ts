import {freeze, getOwnPropertyDescriptor, getPrototypeOf, isArray} from "./aliases.js";
import {createObjCheck} from "./primitive-collections.js";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import {RESTRICT_WORDS, RuneFieldType, TIMESTAMP_MS_MAX} from "./statics.js";
import type {FuncJsonValueValidator, JDValue} from "./interfaces.js";
import {getRegEx} from "../util/regex.js";
import {hasCodePointLength, isDataDescriptor, isFiniteNumber} from "./value-checks.js";
import type {FieldConstraint} from "./constraints.js";
import {createValidError} from "../util/error.js";

export const uint32Max = 0xffffffff;

function vector(width: 2 | 3 | 4): FuncJsonValueValidator {
  return (value) => {
    if (!isArray(value) || value.length !== width || getPrototypeOf(value) !== Array.prototype
            || Reflect.ownKeys(value).length !== width + 1) {
      return false;
    }
    for (let index = 0; index < width; index += 1) {
      const component = getOwnPropertyDescriptor(value, index);
      if (!isDataDescriptor(component) || !isFiniteNumber(component?.value)) {
        return false;
      }
    }
    return true;
  };
}

function date(value: unknown): boolean {
  if (typeof value !== "string" || value.length !== 10 || value[4] !== "-" || value[7] !== "-") {
    return false;
  }
  for (const index of [0,1,2,3,5,6,8,9]) {
    const code = value.charCodeAt(index); if (code < 48 || code > 57) {
      return false;
    }
  }
  const year = Number(value.slice(0,4)), month = Number(value.slice(5,7)), day = Number(value.slice(8)),
    leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0),
    days = [31,leap ? 29 : 28,31,30,31,30,31,31,30,31,30,31];
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= (days[month - 1] ?? 0);
}
const uuidV7 = getRegEx("uuid-v7"),
  uuid = getRegEx("uuid");
function base64url(value: unknown): boolean {
  if (typeof value !== "string" || value.length % 4 === 1) {
    return false;
  }
  let last = 0;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 65 && code <= 90) {
      last = code - 65;
    } else if (code >= 97 && code <= 122) {
      last = code - 71;
    } else if (code >= 48 && code <= 57) {
      last = code + 4;
    } else if (code === 45) {
      last = 62;
    } else if (code === 95) {
      last = 63;
    } else {
      return false;
    }
  }
  return (value.length % 4 !== 2 || (last & 15) === 0) && (value.length % 4 !== 3 || (last & 3) === 0);
}
function hex(value: unknown): boolean {
  if (typeof value !== "string" || value.length % 2 !== 0) {
    return false;
  }
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (!(code >= 48 && code <= 57) && !(code >= 65 && code <= 70) && !(code >= 97 && code <= 102)) {
      return false;
    }
  }
  return true;
}
export const fieldTypeChecks = freeze({
  ["ary-bool"]: createObjCheck("array", "boolean"),
  ["ary-num"]: createObjCheck("array", "number"),
  ["ary-str"]: createObjCheck("array", "string"),
  ["obj-bool"]: createObjCheck("object", "boolean"),
  ["obj-num"]: createObjCheck("object", "number"),
  ["obj-str"]: createObjCheck("object", "string"),
  ["ary-safe-int"]: createObjCheck("array", "safe-int"),
  ["obj-safe-int"]: createObjCheck("object", "safe-int"),
  [RuneFieldType.DATE]: date,
  [RuneFieldType.UUID_V7]: (value: unknown) => typeof value === "string" && value.length === 36 && uuidV7.test(value),
  [RuneFieldType.UUID]: (value: unknown) => typeof value === "string" && value.length === 36 && uuid.test(value),
  [RuneFieldType.BASE64URL]: base64url,
  [RuneFieldType.HEX]: hex,
  [RuneFieldType.INT32]: (value: unknown) => typeof value === "number" && Number.isInteger(value)
        && value >= -2147483648 && value <= 2147483647,
  [RuneFieldType.TIMESTAMP_MS]: (value: unknown) => typeof value === "number" && Number.isInteger(value)
        && Math.abs(value) <= TIMESTAMP_MS_MAX,
  [RuneFieldType.VEC2]: vector(2),
  [RuneFieldType.VEC3]: vector(3),
  [RuneFieldType.VEC4]: vector(4),
  [RuneFieldType.UINT32]: (value: unknown) =>
    typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= uint32Max,
  [RuneFieldType.SAFE_INT]: Number.isSafeInteger,
  [RuneFieldType.ENUM_INT]: Number.isInteger
});

export function fixedEnumChoices(constraint?: FieldConstraint): number[] {
  const choices = constraint?.enum;
  if (!choices?.length || !choices.every(Number.isInteger)) {
    throw createValidError("constraint.enum-int.choices", undefined, "enum-int");
  }
  return <number[]>choices;
}

export const isStave = (checkVal: JDValue) => {
  const regEx = getRegEx("key");
  return (typeof checkVal === "string") ? regEx.test(<string>checkVal) : false;
};

/** Actual record identities exclude structural sentinels; user stave fields retain the general key grammar. */
export const isRecordStave = (value: unknown): value is string =>
  typeof value === "string" && isStave(value) && !RESTRICT_WORDS.includes(value);

export const isFieldKey = (checkVal: JDValue): boolean =>
  typeof checkVal === "string" && getRegEx("key").test(checkVal);

export const isUtcDate: FuncJsonValueValidator = (checkVal: JDValue):boolean =>
  (typeof checkVal === "number" && Number.isSafeInteger(checkVal));


export const isBool: FuncJsonValueValidator = (checkVal: JDValue): boolean => {
  let rtnValid = false;
  if ((typeof checkVal === "string")) {
    // No allowed "true"/"FALSE" as strings for uniformity and by spec.
    rtnValid = false;
  } else if (typeof checkVal === "boolean") {
    rtnValid = true;
  }
  return rtnValid;
};

export const createStrCheck = (maxLength: number): FuncJsonValueValidator =>
  (checkVal: JDValue): boolean => typeof checkVal === "string" && hasCodePointLength(checkVal, maxLength);

export const createNumCheck = (preciseType: string, posOnly = false): FuncJsonValueValidator =>
  (checkVal: JDValue): boolean => {
    let rtnValid = false;
    if (typeof checkVal === "number" && Number.isFinite(checkVal)) {
      rtnValid = true;
      switch (preciseType) {
        case "float":
          rtnValid = Number.isFinite(checkVal);
          break;
        case "int":
          rtnValid = Number.isFinite(checkVal) && Math.floor(checkVal) === checkVal;
          break;
        default:
            // 'none' is also default
      }
    }
    if (rtnValid && posOnly) {
      rtnValid = (<number>checkVal >= 0);
    }
    return rtnValid;
  };

export {createObjCheck} from "./primitive-collections.js";

export const isIntArray = (checkValue: number[] | undefined): boolean => {
  const rtnBool = (checkValue && isArray(checkValue) && checkValue.length > 0);
  return (rtnBool) ? createObjCheck("array", "int-pos")(<number[]>checkValue) : false;
};

export interface DefaultInitItem {
  item: RuneFieldType;
  isValue: FuncJsonValueValidator;
}
const nativeNumericCheck: FuncJsonValueValidator = (value) => typeof value === "number" && Number.isFinite(value);
export const RuneDefaultTypes: DefaultInitItem[] = [{item: RuneFieldType.DATE, isValue: fieldTypeChecks.date},
  {item: RuneFieldType.UUID_V7, isValue: fieldTypeChecks["uuid-v7"]},
  {item: RuneFieldType.UUID, isValue: fieldTypeChecks.uuid},
  {item: RuneFieldType.VEC2, isValue: fieldTypeChecks.vec2},
  {item: RuneFieldType.TIMESTAMP_MS, isValue: fieldTypeChecks["timestamp-ms"]},
  {item: RuneFieldType.INT32, isValue: fieldTypeChecks.int32},
  {item: RuneFieldType.SAFE_INT_ARRAY, isValue: fieldTypeChecks["ary-safe-int"]},
  {item: RuneFieldType.SAFE_INT_RECORD, isValue: fieldTypeChecks["obj-safe-int"]},
  {item: RuneFieldType.BASE64URL, isValue: fieldTypeChecks.base64url},
  {item: RuneFieldType.HEX, isValue: fieldTypeChecks.hex}, {
  // Reserved type for a node key.
    item: RuneFieldType.KEY,
    isValue: isStave
  }, {
  // Reserved type for a Rune ID.
    item: RuneFieldType.ID,
    isValue: createNumCheck("int")
  }, {
  // standard JS number
  // INTEGER (constraint) : NUMBER + {multipleOf: 1}
  // UTC (constraint) : NUMBER + {multipleOf: 1, minimum: -9007199254740991, maximum: 9007199254740991}
  // FLOAT === NUMBER
    item: RuneFieldType.NUMBER,
    isValue: nativeNumericCheck,
  }, {
  // standard boolean
    item: RuneFieldType.BOOLEAN,
    isValue: isBool
  }, {
  // Scalar string length rules are specified by Field constraints.
    item: RuneFieldType.STRING,
    isValue: (value: JDValue): boolean => typeof value === "string" && value.isWellFormed(),
  }, {
  // Array of boolean values [true,false,..]
    item: RuneFieldType.BOOLEAN_ARRAY,
    isValue: fieldTypeChecks["ary-bool"]
  }, {
  // Array of number values [33, 4, 5.3, .322, 0, -2...]
    item: RuneFieldType.NUMBER_ARRAY,
    isValue: fieldTypeChecks["ary-num"]
  }, {
    item: RuneFieldType.VEC3,
    isValue: fieldTypeChecks.vec3
  }, {
    item: RuneFieldType.VEC4,
    isValue: fieldTypeChecks.vec4
  }, {
    item: RuneFieldType.UINT32,
    isValue: fieldTypeChecks.uint32
  }, {
    item: RuneFieldType.SAFE_INT,
    isValue: fieldTypeChecks["safe-int"]
  }, {
    item: RuneFieldType.ENUM_INT,
    isValue: fieldTypeChecks["enum-int"]
  }, {
  // String-array processing sizes belong to the owning document's policy.
    item: RuneFieldType.STRING_ARRAY,
    isValue: fieldTypeChecks["ary-str"],
  }, {
  // String-record processing sizes belong to the owning document's policy.
    item: RuneFieldType.STRING_RECORD,
    isValue: fieldTypeChecks["obj-str"]
  }, {
  // Obj:key Booleans - {"alpha": true, "beta": false, ...}
    item: RuneFieldType.BOOLEAN_RECORD,
    isValue: fieldTypeChecks["obj-bool"],
  }, {
  // Obj:key Number(JS)s - {"alpha": 1, "beta": 2, ..}
    item: RuneFieldType.NUMBER_RECORD,
    isValue: fieldTypeChecks["obj-num"],
  }
];

export const isStrArray = createObjCheck("array", "string");
export const isNumArray = createObjCheck("array", "number");
