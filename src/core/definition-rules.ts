// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// One table of definition rules shared by the portable shape check (io/portable-representation),
// public input keys (io/rtj-rune-set), semantic definition checks (runeset/definition-validation)
// and structural options (core/restrict). Each layer keeps its own checks, order and errors;
// only the rule values and small predicates live here. Field types stay in builtin-types.ts.

import {freeze} from "./aliases.js";
import {RUNESET_LIMITS} from "./statics.js";

/** Stored field definition keys. */
export const FIELD_KEYS: readonly string[] = freeze(["id", "key", "type", "required", "constraint"]);
/** Public field input also accepts `name` as an alias of `key`. */
export const FIELD_INPUT_KEYS: readonly string[] = freeze([...FIELD_KEYS, "name"]);
/** Stored rune definition keys. */
export const RUNE_KEYS: readonly string[] = freeze(["id", "name", "fields", "extendIds", "parentIds", "childIds",
  "minCount", "maxCount", "childKeys", "props", "dataInfo"]);
/** Public rune input also accepts symbolic `parents`, `branches` and `extends`. */
export const RUNE_INPUT_KEYS: readonly string[] = freeze([...RUNE_KEYS, "parents", "branches", "extends"]);
/** RuneSet definition keys, stored and input alike. */
export const RUNE_SET_KEYS: readonly string[] = freeze(["$id", "rtInfo", "fields", "runes", "version", "lang"]);

/** Highest field ID and highest rune ID. */
export const MAX_FIELD_ID = RUNESET_LIMITS.fieldIdSlots - 1;
export const MAX_RUNE_ID = RUNESET_LIMITS.runeIdSlots - 1;

/** Reference arrays on a stored rune: [name, max id, min id, max entries]. */
export const RUNE_REFERENCE_LIMITS = freeze(<const>[
  ["fields", MAX_FIELD_ID, 0, RUNESET_LIMITS.fieldIdSlots],
  ["extendIds", MAX_RUNE_ID, 1, RUNESET_LIMITS.maxBases],
  ["parentIds", MAX_RUNE_ID, 0, RUNESET_LIMITS.runeIdSlots],
  ["childIds", MAX_RUNE_ID, 1, RUNESET_LIMITS.maxRunes],
]);

/** `minCount` and `maxCount` are uint32 integers. */
export const MAX_COUNT_VALUE = 0xffffffff;

export function isCountValue(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_COUNT_VALUE;
}

/** A finite `maxCount` (non-zero) below `minCount`. Both values must already be valid counts or absent. */
export function countsConflict(minCount: number | undefined, maxCount: number | undefined): boolean {
  const max = maxCount ?? 0;
  return max !== 0 && (minCount ?? 0) > max;
}

export function isChildKeys(value: unknown): boolean {
  return value === "named" || value === "indexed";
}
