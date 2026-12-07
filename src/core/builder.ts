// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {finalizeRuneSet, RuneSet} from "../classes/rune-set.js";
import type {RuneSetInput} from "./interfaces.js";
import {RUNE_SET_SCHEMA} from "./statics.js";
import {createInfoJD} from "../util/immutables.js";
import type {TypedRuneSet} from "../runeset/typed-model.js";
import type {DeclarationOfEntries, ModelOfDeclaration, RuneEntries} from "./builder-interfaces.js";
import {compileRuneEntries} from "./builder-declarations.js";

export {normalizeFieldType, compileFieldConstraints} from "./builder-constraints.js";

/**
 * Defines a version 1 RuneSet from named rune entries.
 *
 * @remarks
 * Fields are required unless marked `required: false`. String field types
 * default to length bounds of 1 and 64; numeric field types have no default
 * value bounds. Arrays default to 0–64 items and records default to 0–64 properties.
 * Defaults are not adjusted to fit: a string `max` below the default `min` of 1 (for example `max: 0`)
 * is a contradiction and throws; declare `min: 0` as well.
 *
 * @typeParam Entries - The inferred array of named rune declarations.
 * @param name - RuneSet name, using the same 2–64 character key rules as a stave.
 * @param entries - A nonempty array containing one uniquely named rune per entry.
 * @param lang - Language identifier. Defaults to `"en"`.
 * @returns A finalized RuneSet with inferred rune names and field types.
 * @throws {@link RuneTreeError} if the name, entries, or schema are invalid.
 *
 * @example
 * ```ts
 * const profiles = defineRuneSet("profiles", [
 *   {userProfile: {fields: {displayName: {type: "string", max: 80}}}},
 * ]);
 * const profile = profiles.getRune("userProfile");
 * ```
 */
export function defineRuneSet<const Entries extends RuneEntries>(
  name: string,
  entries: Entries,
  lang = "en"
): RuneSet & TypedRuneSet<ModelOfDeclaration<DeclarationOfEntries<Entries>, true>> {
  const {fields, runes} = compileRuneEntries(name, entries),
    rtj: RuneSetInput = {
      $id: RUNE_SET_SCHEMA,
      rtInfo: createInfoJD(name),
      fields,
      runes,
      version: 1,
      lang
    };
  return <RuneSet & TypedRuneSet<ModelOfDeclaration<DeclarationOfEntries<Entries>, true>>><unknown>
    finalizeRuneSet(new RuneSet(rtj));
}
