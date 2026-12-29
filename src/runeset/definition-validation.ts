// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {isArray, objectEntries} from "../core/aliases.js";
import type {RuneFieldJD, RuneJD, RuneSetJD} from "../core/interfaces.js";
import type {RuneJDTypes} from "../global/global-interfaces.js";
import {ROOT_RUNE_NAME, RuneClass, RuneFieldType, RUNESET_LIMITS, SYS_RESERVED} from "../core/statics.js";
import {
  assertAllowedKeys, assertConstraintCompatible, assertCoreSD, assertFieldRequiredRule,
  assertRuneStructureOptions, isConstraintObj
} from "../core/restrict.js";
import {assertConstraintSatisfiable} from "../core/constraint-consistency.js";
import {FIELD_KEYS, RUNE_KEYS, RUNE_SET_KEYS} from "../core/definition-rules.js";
import {resolveBuiltinType} from "../core/builtin-types.js";
import {fixedEnumChoices, isFieldKey, isIntArray, isStave} from "../core/field-types.js";
import {isArrayWithLen, isInfoInput} from "../core/validators.js";
import {isLanguage, isNil} from "../util/std-funcs.js";
import {hasUniqKeys} from "../util/verify.js";
import {createValidError} from "../util/error.js";
import {assertRuneBounds, assertRuneSetCounts} from "./rune-set-limits.js";
import {assertDataJD} from "../core/data-definition.js";

// Stored-definition validation has no dependency on concrete runtime constructors.
export function assertFieldDefinition(inField: RuneFieldJD) {
  assertCoreSD(inField, "RuneField", isFieldKey, RUNESET_LIMITS.fieldIdSlots);
  if (inField.id > 1 && (SYS_RESERVED.includes(inField.key) || inField.key === "toJSON")) {
    throw createValidError("field.key.reserved", {key: inField.key}, "RuneField." + inField.key);
  }
  if (typeof inField.type === "string" && resolveBuiltinType(inField.type) === undefined) {
    throw createValidError("field.type.unknown", {type: inField.type}, "RuneField");
  }
  if (!inField.type || !(typeof inField.type === "string")) {
    throw createValidError("field.type.missing", {key: inField.key}, "RuneField."+ inField.key);
  } else if (!isFieldKey(inField.type)) {
    throw createValidError("field.type.format", {type: inField.type}, "RuneField." + inField.key);
  }
  if ((inField.id === 0 && (inField.type !== "rune" || inField.key !== "rune")) ||
    (inField.id === 1 && (inField.type !== "stave" || inField.key !== "stave"))) {
    throw createValidError("field.id.reserved", undefined, "RuneField." + inField.type);
  }

  assertFieldRequiredRule(inField);

  if (inField.constraint !== undefined) {
    assertConstraintCompatible(inField.type, inField.constraint);
    if (!isConstraintObj(inField.constraint, inField.type)) {
      throw createValidError("field.constraint.malformed", {key: inField.key}, "RuneField." + inField.key);
    }
  }
  if (inField.type === RuneFieldType.ENUM_INT) {
    fixedEnumChoices(inField.constraint);
  }
  // Plain contradictions are invalid declarations, even on optional and unused fields.
  assertConstraintSatisfiable(inField.key, inField.type, inField.constraint);

  assertAllowedKeys("RuneField. " + inField.key, FIELD_KEYS, inField);
}

function assertRuneArrays(inEnt: RuneJD) {
  const nameRefs = ["childIds", "parentIds", "extendIds", "fields"],
    valueRefArray: Array<number[] | undefined> = [inEnt.childIds, inEnt.parentIds, inEnt.extendIds, inEnt.fields];

  for (const [idx, keyId] of nameRefs.entries()) {
    const valueRef = valueRefArray[idx];
    if (!isNil(valueRef) && !isArray(valueRef)) {
      throw createValidError("rune.refs.array", {rune: inEnt.name, property: keyId}, "Rune." + inEnt.name);
    }
    if (isArrayWithLen(valueRef)) {
      if (!isIntArray(valueRef)) {
        throw createValidError("rune.refs.array", {rune: inEnt.name, property: keyId}, "Rune." + inEnt.name);
      } else {
        switch(keyId) {
          case "childIds":
            if (valueRef && valueRef.indexOf(0) !== -1) {
              throw createValidError("rune.child.root", {rune: inEnt.name},
                "Rune." + inEnt.name);
            }
            break;
          case "extendIds":
            if (valueRef && valueRef.indexOf(0) !== -1) {
              throw createValidError("rune.extend.root", {rune: inEnt.name}, "Rune." + inEnt.name);
            } else if (valueRef && valueRef.indexOf(inEnt.id) !== -1) {
              throw createValidError("rune.extend.self", {rune: inEnt.name}, "Rune." + inEnt.name);
            }
            break;
          default:
            // no default;
        }
      }
    }
  }
}

export function assertRuneDefinition(inEnt: RuneJD) {
  assertCoreSD(inEnt, "Rune");
  assertRuneBounds(inEnt);
  assertRuneStructureOptions(inEnt);
  if ((inEnt.id === 0 && inEnt?.name !== ROOT_RUNE_NAME) || inEnt.id < 0) {
    throw createValidError("rune.id.range", {rune: inEnt.name, id: inEnt.id}, "Rune. " + inEnt.name);
  } else if (inEnt.id === 0 && inEnt.name === ROOT_RUNE_NAME) {
    return;
  }
  if (SYS_RESERVED.includes(inEnt.name)) {
    throw createValidError("runeset.name.reserved", {kind: "Rune", key: inEnt.name}, "Rune");
  }
  assertRuneArrays(inEnt);

  if (inEnt.props !== undefined) {
    for (const [key, jValue] of objectEntries(inEnt.props)) {
      if (SYS_RESERVED.indexOf(key) !== -1 || key === "toJSON" || !isStave(key)) {
        throw createValidError("rune.prop.key", {rune: inEnt.name, key}, "Rune. " + inEnt.name);
      } else if (!((typeof jValue === "string") || typeof jValue === "number" || typeof jValue === "boolean")) {
        throw createValidError("rune.prop.value", {rune: inEnt.name, key}
          , "Rune. " + inEnt.name);
      }
    }
  }
  if (inEnt.childKeys === "indexed") {
    if (!inEnt.childIds || inEnt.childIds.length === 0) {
      throw createValidError("rune.indexed.children", undefined, "Rune. " + inEnt.name);
    }
  }
  if (!isNil(inEnt.dataInfo) && typeof inEnt.dataInfo !== "boolean") {
    throw createValidError("rune.data-info.type", undefined, "Rune. " + inEnt.name);
  }

  assertAllowedKeys("Rune. " + inEnt.name, RUNE_KEYS, inEnt);
}

export function assertRuneSetDefinition(inDesc: RuneSetJD) {
  assertRuneSetCounts(inDesc);
  if (!isInfoInput(inDesc.rtInfo) || inDesc.rtInfo.name.length < 4) {
    throw createValidError("runeset.info", undefined, "RuneSet." + inDesc.rtInfo?.name);
  } else if (isInfoInput(inDesc.rtInfo) && !isStave(inDesc.rtInfo.name)) {
    throw createValidError("runeset.name.key", {name: inDesc.rtInfo.name}, "RuneSet." + inDesc.rtInfo.name,);
  }
  if ((!inDesc.fields || !isArray(inDesc.fields))) {
    throw createValidError("runeset.fields.array", undefined, "RuneSet." + inDesc.rtInfo.name);
  } else if (!hasUniqKeys(inDesc.fields)) {
    throw createValidError("runeset.fields.unique", undefined, "RuneSet." + inDesc.rtInfo.name,);
  }
  if (!inDesc.runes) {
    inDesc.runes = [];
  } else if (inDesc.runes && !isArray(inDesc.runes)) {
    throw createValidError("runeset.runes.array", undefined, "RuneSet." + inDesc.rtInfo.name,);
  } else if (isArray(inDesc.runes) && !hasUniqKeys(inDesc.runes)) {
    throw createValidError("runeset.runes.unique", undefined, "RuneSet." + inDesc.rtInfo.name,);
  }

  if (inDesc.version !== undefined && (!Number.isSafeInteger(inDesc.version) || inDesc.version < 1)) {
    throw createValidError("runeset.version", undefined, "RuneSet." + inDesc.rtInfo?.name);
  }

  if (inDesc.lang !== undefined && !isLanguage(inDesc.lang)) {
    throw createValidError("runeset.lang", undefined,
      "RuneSet." + inDesc.rtInfo.name,);
  }

  // Check raw options before cloning or inheritance can erase/coerce malformed values.
  for (const item of inDesc.fields ?? []) {
    if (item.id < 2) {
      throw createValidError("runeset.fields.system", undefined, "RuneSet");
    }
    assertFieldDefinition(item);
  }
  for (const rune of inDesc.runes) {
    if (rune.id === 0) {
      throw createValidError("runeset.runes.root", undefined, "RuneSet");
    }
    assertRuneDefinition(rune);
  }

  assertAllowedKeys("RuneSet." + inDesc.rtInfo.name, RUNE_SET_KEYS, inDesc);
}

export function assertDefinitionJD(value: RuneJDTypes, kind: RuneClass): boolean {
  switch (kind) {
    case RuneClass.RUNESET: assertRuneSetDefinition(<RuneSetJD>value); break;
    case RuneClass.RUNE: assertRuneDefinition(<RuneJD>value); break;
    case RuneClass.FIELD: assertFieldDefinition(<RuneFieldJD>value); break;
    case RuneClass.DATA: assertDataJD(<import("../core/interfaces.js").RuneDataJD>value); break;
    default: throw createValidError("definition.class.unknown", undefined, "assertJD");
  }
  return true;
}
