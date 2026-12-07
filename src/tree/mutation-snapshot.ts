// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import type {RuneDataJD} from "../core/interfaces.js";

export function freezeSnapshot(value: unknown): void {
  if (value && typeof value === "object") {
    for (const desc of Object.values(Object.getOwnPropertyDescriptors(value))) {
      if (!desc.get) {
        freezeSnapshot(desc.value);
      }
    }
    Object.freeze(value);
  }
}

/** Attaches a lazy cached snapshot getter to a mutation details record. */
// eslint-disable-next-line @typescript-eslint/no-restricted-types
export function attachLazySnapshot<T extends object, K extends "before" | "after">(
  target: T,
  prop: K,
  compute: () => RuneDataJD | RuneDataJD
): T {
  let cached: RuneDataJD | RuneDataJD | undefined;
  Object.defineProperty(target, prop, {
    enumerable: true,
    configurable: true,
    get() {
      if (cached === undefined) {
        cached = compute();
        freezeSnapshot(cached);
      }
      return cached;
    }
  });
  return target;
}

