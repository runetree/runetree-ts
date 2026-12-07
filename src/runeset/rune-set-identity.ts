// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import type {RuneSet} from "../classes/rune-set.js";
import {createValidError, ruleMessage} from "../util/error.js";

// A single module-local binding, initialized by the defining module before it
// returns to consumers. Not a plugin registry and never exposed by package exports.
let nativeConstructor: typeof RuneSet | undefined;

export function initializeRuneSetIdentity(constructor: typeof RuneSet): void {
  if (nativeConstructor !== undefined) {
    throw new Error(ruleMessage("internal.identity.initialized"));
  }
  if (typeof constructor !== "function") {
    throw new TypeError(ruleMessage("internal.identity.constructor"));
  }
  nativeConstructor = constructor;
}

export function isRuneSetInstance(value: unknown): value is RuneSet {
  return nativeConstructor !== undefined && value instanceof nativeConstructor;
}

export function assertRuneSetInstance(value: unknown): void {
  if (!isRuneSetInstance(value)) {
    throw createValidError("instance.class", undefined, "assertClassInst");
  }
}
