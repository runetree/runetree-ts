// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {hasOwn} from "./aliases.js";
/** Internal checks shared by storage and constraint definition boundaries. */
export const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** Strings must be well-formed: unpaired UTF-16 surrogates are not Unicode scalar values (I-JSON, RFC 7493). */
export const isOrdinaryPrimitive = (value: unknown): boolean =>
  (typeof value === "string" && value.isWellFormed()) || typeof value === "boolean" || isFiniteNumber(value);

/** True for a well-formed string of at most `max` Unicode code points. */
export function hasCodePointLength(value: string, max: number): boolean {
  if (!value.isWellFormed()) {
    return false;
  }
  if (value.length <= max) {
    return true; // Code points never outnumber UTF-16 code units.
  }
  let length = 0;
  for (const _point of value) {
    length += 1;
    if (length > max) {
      return false;
    }
  }
  return true;
}

export const isDataDescriptor = (descriptor: PropertyDescriptor | undefined): descriptor is PropertyDescriptor =>
  Boolean(descriptor && descriptor.enumerable && hasOwn(descriptor, "value"));

export const isArrayIndex = (key: string, length: number): boolean => {
  const index = Number(key);
  return Number.isInteger(index) && index >= 0 && index < length && String(index) === key;
};

export const isContainerPrototype = (prototype: unknown, array: boolean): boolean =>
  (array ? prototype === Array.prototype : prototype === Object.prototype || prototype === null);
