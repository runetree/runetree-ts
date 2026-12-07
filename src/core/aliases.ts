// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Internal aliases for built-ins the minifier cannot shorten. Never exported publicly.
// Captured once at module load, so later tampering with Object or Array does not change the
// library's checks. This module has no imports, so it always evaluates before its importers.

export const {
  defineProperty,
  entries: objectEntries,
  freeze,
  getOwnPropertyDescriptor,
  getPrototypeOf,
  hasOwn,
  isFrozen,
  keys: objectKeys
} = Object;
export const {isArray} = Array;
