// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import type {ChildKeys} from "./statics.js";

/** Builder-only presets: minCount, maxCount, childKeys. No wire aliases. */
export const BUILDER_RULES = <const>{
  req: [1, 0, "named"],
  single: [0, 1, "named"],
  req_single: [1, 1, "named"],
  list: [0, 0, "indexed"],
  req_list: [1, 0, "indexed"],
  single_list: [0, 1, "indexed"],
  req_single_list: [1, 1, "indexed"]
} satisfies Record<string, readonly [number, number, ChildKeys]>;

export type RuneRulesShorthand = keyof typeof BUILDER_RULES;

export type BuilderStructure<Rune> = Rune extends {readonly rule: infer Name extends RuneRulesShorthand}
  ? typeof BUILDER_RULES[Name] : readonly [0, 0, "named"];
