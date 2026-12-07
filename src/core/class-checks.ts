// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import {STORAGE_ASSERT} from "./internal.js";
import {RuneSet} from "../classes/rune-set.js";
import {Rune} from "../classes/rune.js";
import {RuneField} from "../classes/rune-field.js";
import {RuneData} from "../classes/data.js";
import {RuneClass} from "./statics.js";
import type {RuneJDTypes} from "../global/global-interfaces.js";
import {createValidError} from "../util/error.js";

export function assertClassInst(value: unknown, type: RuneClass, required = false): void {
  const constructors = {[RuneClass.RUNESET]: RuneSet,
      [RuneClass.RUNE]: Rune,
      [RuneClass.FIELD]: RuneField,
      [RuneClass.DATA]: RuneData},
    constructor = constructors[<keyof typeof constructors>type];
  if (!constructor || (value instanceof constructor) !== required) {
    throw createValidError("instance.class", undefined, "assertClassInst");
  }
}
export function assertJD(value: RuneJDTypes, type: RuneClass): boolean {
  switch (type) {
    case RuneClass.RUNESET: RuneSet[STORAGE_ASSERT](<import("./interfaces.js").RuneSetJD>value); break;
    case RuneClass.RUNE: Rune[STORAGE_ASSERT](<import("./interfaces.js").RuneJD>value); break;
    case RuneClass.FIELD: RuneField[STORAGE_ASSERT](<import("./interfaces.js").RuneFieldJD>value); break;
    case RuneClass.DATA: RuneData[STORAGE_ASSERT](<import("./interfaces.js").RuneDataJD>value); break;
    default: throw createValidError("definition.class.unknown", undefined, "assertJD");
  }
  return true;
}
