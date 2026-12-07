// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {hasOwn, isArray} from "../core/aliases.js";
import type {JDRecord, RuneJD, RuneSetInput} from "../core/interfaces.js";
import {hasOwnInputKeys} from "../core/internal.js";
import {FIELD_INPUT_KEYS, RUNE_INPUT_KEYS, RUNE_SET_KEYS} from "../core/definition-rules.js";
import {assertAllowedKeys, assertRuneStructureOptions} from "../core/restrict.js";
import {assertSchemaIdentity} from "./schema-identity.js";
import {createValidError} from "../util/error.js";

/** Check public definition keys after descriptor preflight. */
export function assertRTJField(input: unknown): void {
  if (!hasOwnInputKeys(input, "type") || !(hasOwnInputKeys(input, "key") || hasOwnInputKeys(input, "name"))) {
    throw createValidError("field.shape", undefined, "RuneField");
  }
  const field = <JDRecord>input;
  assertAllowedKeys("RuneField", FIELD_INPUT_KEYS, field);
  if (hasOwn(field, "required") && typeof field["required"] !== "boolean") {
    throw createValidError("field.required.type", undefined, "RuneField");
  }
}

export function assertRTJRune(input: unknown): void {
  if (!hasOwnInputKeys(input, "name")) {
    throw createValidError("rune.shape", undefined, "Rune");
  }
  const rune = <JDRecord>input;
  assertAllowedKeys("Rune", RUNE_INPUT_KEYS, rune);
  assertRuneStructureOptions(<RuneJD>rune);
}

export function assertRTJRuneSet(input: unknown): void {
  if (!hasOwnInputKeys(input, "rtInfo", "fields", "runes")) {
    throw createValidError("runeset.shape", undefined, "RuneSet");
  }
  const set = <RuneSetInput>input;
  assertAllowedKeys("RuneSet", RUNE_SET_KEYS, set);
  assertSchemaIdentity(set, "RuneSet", hasOwn(set, "$id"));
  if (!isArray(set.fields) || !isArray(set.runes)) {
    throw createValidError("runeset.sections.array", undefined, "RuneSet");
  }
  set.fields.forEach(assertRTJField);
  set.runes.forEach(assertRTJRune);
}
