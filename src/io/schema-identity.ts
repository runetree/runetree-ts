// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import {hasOwn} from "../core/aliases.js";
import {RUNE_SET_SCHEMA, RUNETREE_SCHEMA} from "../core/statics.js";
import {createValidError} from "../util/error.js";

/** Check the existing schema identifier before normalizing portable input. */
export function assertSchemaIdentity(input: unknown, kind: "RuneTree" | "RuneSet", portable = true): void {
  const record = <Record<string, unknown>>input;
  if (!record || typeof record !== "object") {
    throw createValidError("schema.envelope", undefined, kind);
  }
  const schema = kind === "RuneTree" ? RUNETREE_SCHEMA[0] : RUNE_SET_SCHEMA;
  if ((portable || hasOwn(record, "$id")) && record["$id"] !== schema) {
    throw createValidError("schema.id", undefined, kind + ".$id");
  }
}
