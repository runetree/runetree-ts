// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {isArray, objectKeys} from "../core/aliases.js";
import type {RuneJD} from "../core/interfaces.js";
import {ROOT_RUNE_NAME, RUNESET_LIMITS} from "../core/statics.js";
import {createValidError} from "../util/error.js";
import {hasCodePointLength} from "../core/value-checks.js";
import {assertPropertyMap} from "./rune-set-access.js";

/** True for a well-formed declaration string of at most `max` code points. */
export function hasRuneSetStringLength(value: string, max: number): boolean {
  return hasCodePointLength(value, max);
}

export const isStructuralId = (value: unknown, slots: number = RUNESET_LIMITS.runeIdSlots): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value < slots;

function assertCount(value: unknown, max: number, label: string): void {
  if (isArray(value) && value.length > max) {
    throw createValidError("runeset.count", {label, max}, "RuneSet limits");
  }
}

export function assertRuneSetCounts(value: {fields?: unknown; runes?: unknown}): void {
  assertCount(value.fields, RUNESET_LIMITS.maxFields, "User fields");
  assertCount(value.runes, RUNESET_LIMITS.maxRunes, "User runes");
}

export function assertPropertyBounds(properties: RuneJD["props"]): void {
  if (properties === undefined) {
    return;
  }
  assertPropertyMap(properties);
  if (objectKeys(properties).length > RUNESET_LIMITS.maxProps) {
    throw createValidError("rune.props.count", {max: RUNESET_LIMITS.maxProps}, "RuneSet limits");
  }
  for (const value of Object.values(properties)) {
    if (typeof value === "number" && !Number.isFinite(value)) {
      throw createValidError("rune.props.number", undefined, "RuneSet limits");
    }
    if (typeof value === "string" && !hasRuneSetStringLength(value, RUNESET_LIMITS.maxPropStringLength)) {
      throw createValidError("rune.props.string", {max: RUNESET_LIMITS.maxPropStringLength}, "RuneSet limits");
    }
  }
}

export function assertRuneBounds(rune: RuneJD): void {
  const lists = <const>[
    ["fields", rune.fields, RUNESET_LIMITS.fieldIdSlots],
    ["parentIds", rune.parentIds, RUNESET_LIMITS.runeIdSlots],
    ["childIds", rune.childIds, RUNESET_LIMITS.maxRunes],
    ["extendIds", rune.extendIds, RUNESET_LIMITS.maxBases]
  ];
  for (const [name, values, max] of lists) {
    const slots = name === "fields" ? RUNESET_LIMITS.fieldIdSlots : RUNESET_LIMITS.runeIdSlots;
    assertCount(values, max, name);
    if (isArray(values)) {
      for (const id of values) {
        // The generated root's sentinel is internal, never a valid user reference.
        const rootSentinel = rune.id === 0 && rune.name === ROOT_RUNE_NAME
          && name === "parentIds" && values.length === 1 && id === -1;
        if (!rootSentinel && !isStructuralId(id, slots)) {
          throw createValidError("rune.refs.range", {name, max: slots - 1}, "RuneSet limits");
        }
      }
    }
  }
  assertPropertyBounds(rune.props);
}
