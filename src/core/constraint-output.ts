// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import type {FieldConstraint} from "./constraints.js";
import {objectKeys} from "./aliases.js";

/** Canonical public output of an already validated declaration; never changes its evaluator. */
export function exportConstraint(definition: FieldConstraint | undefined): FieldConstraint | undefined {
  if (definition === undefined) {
    return undefined;
  }
  const result = structuredClone(definition);
  for (const keyword of <const>["minLength", "minItems", "minProperties"]) {
    if (result[keyword] === 0) {
      delete result[keyword];
    }
  }
  if (result.uniqueItems === false) {
    delete result.uniqueItems;
  }
  if (result.enum) {
    result.enum = [...new Set(result.enum)];
  }
  return objectKeys(result).length > 0 ? result : undefined;
}
