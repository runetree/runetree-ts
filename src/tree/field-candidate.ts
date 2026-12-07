// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import type {FuncBoolean, FuncResult} from "../core/interfaces.js";
import type {ProcessingUsage} from "../io/processing-limits.js";
import {type PreparedMutation, prepareOwnedMutation, publishMutation, type StoredMutationDetails} from "./mutations.js";
import {registerMutationCommit} from "./storage-commit.js";

/**
 * Called only after data validation/normalization. The private apply closure owns
 * normalized values; legacy consumers still receive the full immutable effect.
 * No new public mutation entry point or validation bypass is exposed.
 */
export function prepareFieldMutation<Value>(owner: WeakKey, details: StoredMutationDetails<Value>,
  guard: FuncBoolean, apply: FuncResult<Value>,
  usage?: {before?: ProcessingUsage; after?: ProcessingUsage}): PreparedMutation<Value> {
  return prepareOwnedMutation(owner, details, guard, apply, undefined, usage);
}

/**
 * Core-only field path: every nested value is privately owned and can be frozen.
 * Copy record roots because the apply closure may adopt the mutable after record.
 * This is not a public ownership assertion or a replacement for generic preparation.
 */
export function preparePrivateFieldMutation<Value>(owner: WeakKey,
  details: StoredMutationDetails<Value>,
  guard: FuncBoolean, apply: FuncResult<Value>): PreparedMutation<Value> {
  const detached: StoredMutationDetails<Value> = {...details,
      ...(details.before ? {before: {...details.before}} : {}),
      ...(details.after ? {after: {...details.after}} : {})},
    plan = publishMutation<Value>(owner, detached);
  registerMutationCommit(owner, plan, details, guard, apply);
  return plan;
}
