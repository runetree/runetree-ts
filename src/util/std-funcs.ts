// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {defineProperty, freeze, getPrototypeOf, hasOwn, isArray, objectKeys} from "../core/aliases.js";
import type {IdentifiableField, IdentifiableRune, JDValue} from "../core/interfaces.js";
import {getRegEx} from "./regex.js";
import type {IRuneSet} from "../classes/class-interfaces.js";
import {createValidError} from "./error.js";
import {INDEXED_STAVE_PREFIX} from "../core/statics.js";


const LANGUAGE_TAG_MAX = 64;

/** Empty language means default/preserve; nonempty values are well-formed BCP 47 tags of at most 64 characters. */
export const isLanguage = (value: unknown): value is string =>
  typeof value === "string" && (value === ""
    || (value.length <= LANGUAGE_TAG_MAX && getRegEx("lang").test(value)));

/**
 * Apply BCP 47 conventional case (RFC 5646 section 2.1.1): language and extension subtags lowercase,
 * script title case, region uppercase. An empty tag resolves to the default "en".
 */
export const normalizeLanguage = (tag: string): string => {
  if (tag === "") {
    return "en";
  }
  let afterSingleton = false;
  return tag.split("-").map((subtag, index) => {
    const lower = subtag.toLowerCase();
    if (lower.length === 1) {
      afterSingleton = true;
    }
    if (index === 0 || afterSingleton) {
      return lower;
    }
    if (lower.length === 2) {
      return lower.toUpperCase();
    }
    return lower.length === 4 && getRegEx("languageScript").test(lower) ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
  }).join("-");
};

const UUID_NIL = "00000000-0000-0000-0000-000000000000",
  UUID_COMPACT_NIL = "AAAAAAAAAAAAAAAAAAAAAA",
  BASE64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export class UUID {
  static GetNew(): string {
    if (typeof globalThis.crypto.randomUUID === "function") {
      return globalThis.crypto.randomUUID();
    }
    // Web Crypto randomUUID is unavailable in some browser contexts.
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
    return UUID.#format([...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join(""));
  }

  static GetCompact(): string {
    return UUID.toCompact(UUID.GetNew());
  }

  static GetEmpty(compact: boolean = false): string {
    return compact ? UUID_COMPACT_NIL : UUID_NIL;
  }

  /** Encode all UUID bits as 22 unpadded Base64url characters. */
  static toCompact(uuid: string): string {
    if (!UUID.isId(uuid)) {
      throw createValidError("uuid.compact.input", undefined, "UUID.toCompact");
    }
    const hex = uuid.replaceAll("-", "");
    let output = "", buffer = 0, bits = 0;
    for (let index = 0; index < hex.length; index += 2) {
      buffer = (buffer << 8) | parseInt(hex.slice(index, index + 2), 16);
      bits += 8;
      while (bits >= 6) {
        bits -= 6;
        output += BASE64URL.charAt((buffer >> bits) & 63);
      }
      buffer &= (1 << bits) - 1;
    }
    if (bits) {
      output += BASE64URL.charAt(buffer << (6 - bits));
    }
    return output;
  }

  /** Decode a canonical compact UUIDv4 or nil UUID to lowercase UUID text. */
  static fromCompact(compact: string): string {
    if (!getRegEx("uuidData").test(compact)) {
      throw createValidError("uuid.compact.format", undefined, "UUID.fromCompact");
    }
    let hex = "", buffer = 0, bits = 0;
    for (const char of compact) {
      buffer = (buffer << 6) | BASE64URL.indexOf(char);
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        hex += ((buffer >> bits) & 255).toString(16).padStart(2, "0");
      }
      buffer &= (1 << bits) - 1;
    }
    const uuid = UUID.#format(hex);
    if (!UUID.isId(uuid)) {
      throw createValidError("uuid.compact.value", undefined, "UUID.fromCompact");
    }
    return uuid;
  }

  static isId(checkVal: JDValue) {
    const regEx = getRegEx("uuid");
    return (typeof checkVal === "string") ? regEx.test(<string>checkVal) : false;
  }

  static isDataId(checkVal: JDValue) {
    if (!(typeof checkVal === "string")) {
      return false;
    }
    try {
      UUID.fromCompact(<string>checkVal);
      return true;
    } catch {
      return false;
    }
  }

  static #format(hex: string): string {
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
}

export const makeIndexedStave = (index: number): string => INDEXED_STAVE_PREFIX + index;

type IndexedDefinition = IdentifiableField | IdentifiableRune;

/** Find the array position of a matching field key or Rune name. */
export const findIndexByKey = (key: string, coreArray: IndexedDefinition[]): number | undefined => {
  let rtnVal: number | undefined,
    rtnIdx = 0;
  for (const testItem of coreArray) {
    if (testItem && ("name" in testItem ? testItem.name : testItem.key) === key) {
      rtnVal = rtnIdx;
      break;
    }
    rtnIdx += 1;
  }
  return rtnVal;
};

export const getFromCoreArray = <T extends IndexedDefinition>(idOrKey: number | string, coreArray: T[]): T | undefined => {
  let index = (typeof idOrKey === "string") ? findIndexByKey(<string>idOrKey, coreArray) : idOrKey;
  return (typeof index === "number") ? coreArray[index] : undefined;
};



export function freezeRuneSet(inDesc: IRuneSet) {
  freeze(inDesc);
}

/*
  Every helper here assumes JSON-shaped input: primitives, arrays, and plain objects (prototype
  `Object.prototype` or `null`). Other objects (Date, Map, class instances) are treated as opaque
  values: compared by reference and copied by reference. Cyclic structures are not supported by jsonEqual.
*/

type PlainRecord = Record<string, unknown>;
type ObjectOrFunction = PlainRecord | unknown[] | ((...args: unknown[]) => unknown);

/** True for a non-null object whose prototype is `Object.prototype` or `null`. Arrays are excluded. */
export function isPlainRecord(value: unknown): value is PlainRecord {
  if (value === null || typeof value !== "object") {
    return false;
  }
  const proto: unknown = getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * True for any non-null object or function, arrays included. Matches Lodash `isObject`.
 * Use {@link isPlainRecord} where a call site means "a JSON object".
 */
export function isObjectOrFunction(value: unknown): value is ObjectOrFunction {
  return value !== null && (typeof value === "object" || typeof value === "function");
}

/**
 * True for `null`, `undefined`, an empty array or string, or an object with no own enumerable
 * string keys. Numbers and booleans count as empty. Matches Lodash `isEmpty` for JSON-shaped values.
 */
export function isEmptyValue(value: unknown): boolean {
  if (value === null || value === undefined) {
    return true;
  }
  if (isArray(value) || typeof value === "string") {
    return value.length === 0;
  }
  if (typeof value === "object") {
    for (const key in value) {
      if (hasOwn(value, key)) {
        return false;
      }
    }
    return true;
  }
  return true;
}

/**
 * Deep equality for JSON-shaped values, matching Lodash `isEqual` on that domain:
 * - key order is ignored;
 * - `{a: undefined}` is not equal to `{}`;
 * - `NaN` equals `NaN`, and `0` equals `-0`;
 * - an array never equals a plain object.
 */
export function jsonEqual(alpha: unknown, beta: unknown): boolean {
  if (alpha === beta) {
    return true;
  }
  if (typeof alpha === "number" && typeof beta === "number") {
    // Both NaN; finite and ±0 cases were settled by === above.
    return Number.isNaN(alpha) && Number.isNaN(beta);
  }
  if (isArray(alpha)) {
    if (!isArray(beta) || alpha.length !== beta.length) {
      return false;
    }
    for (let idx = 0; idx < alpha.length; idx += 1) {
      if (!jsonEqual(alpha[idx], beta[idx])) {
        return false;
      }
    }
    return true;
  }
  if (!isPlainRecord(alpha) || !isPlainRecord(beta)) {
    return false;
  }
  const alphaKeys = objectKeys(alpha);
  if (alphaKeys.length !== objectKeys(beta).length) {
    return false;
  }
  for (const key of alphaKeys) {
    if (!hasOwn(beta, key) || !jsonEqual(alpha[key], beta[key])) {
      return false;
    }
  }
  return true;
}

type JsonContainer = unknown[] | PlainRecord;

function cloneJsonValue(value: unknown, copies: WeakMap<JsonContainer, JsonContainer>): unknown {
  if (!isArray(value) && !isPlainRecord(value)) {
    return value;
  }
  const existing = copies.get(value);
  if (existing !== undefined) {
    return existing;
  }
  if (isArray(value)) {
    const length = value.length,
      copy: unknown[] = new Array<unknown>(length);
    copies.set(value, copy);
    for (let idx = 0; idx < length; idx += 1) {
      copy[idx] = cloneJsonValue(value[idx], copies);
    }
    return copy;
  }
  const copy: PlainRecord = getPrototypeOf(value) === null ? <PlainRecord>Object.create(null) : {};
  copies.set(value, copy);
  for (const key of objectKeys(value)) {
    const item = cloneJsonValue(value[key], copies);
    if (key === "__proto__") {
      defineProperty(copy, key, {value: item, enumerable: true, writable: true, configurable: true});
    } else {
      copy[key] = item;
    }
  }
  return copy;
}

/**
 * Deep copy of arrays and plain objects, preserving shared references within the copy.
 * Primitives and opaque objects are returned as is. Null prototypes are preserved, and
 * an own `__proto__` key is copied as data.
 */
export function cloneJson<T>(value: T): T {
  return <T>cloneJsonValue(value, new WeakMap<JsonContainer, JsonContainer>());
}

// Replacement for lodash isNil
export function isNil(value: unknown): value is null | undefined {
  return value === null || value === undefined;
}

/** Own-property check that accepts any value: `null` and `undefined` have no keys. Matches Lodash `has` for simple keys. */
export function hasOwnKey(value: unknown, key: PropertyKey): boolean {
  return value !== null && value !== undefined && hasOwn(value, key);
}

/** Property read that accepts any value, including inherited members; `null` and `undefined` give `undefined`. */
export function readKey(value: unknown, key: PropertyKey): unknown {
  return value === null || value === undefined ? undefined : (<Record<PropertyKey, unknown>>value)[key];
}
