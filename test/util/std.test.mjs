// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from "vitest";
import {cloneJson, hasOwnKey, isEmptyValue, isObjectOrFunction, isPlainRecord, jsonEqual, readKey} from "../../src/util/std-funcs.ts";

import {isDeepStrictEqual} from "node:util";

/** Small deterministic PRNG (mulberry32) so failures reproduce from the seed. */
function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const NUMBERS = [0, -0, 1, -1, 0.5, NaN, 42, 1e21, Number.MAX_SAFE_INTEGER, -Infinity, Infinity],
  STRINGS = ["", "a", "b", "key", "0", {}, "dé"],
  KEYS = ["a", "b", "c", "id", "key", "data", "0", "1", {}];

function pick(random, list) {
  return list[Math.floor(random() * list.length)];
}

function makeObject(random, entries) {
  // Define keys so "__proto__" lands as an own data key, as JSON.parse would produce.
  const record = {};
  for (const [key, value] of entries) {
    Object.defineProperty(record, key, {value, enumerable: true, writable: true, configurable: true});
  }
  return record;
}

function randomValue(random, depth = 0) {
  const roll = random();
  if (depth >= 4 || roll < 0.45) {
    const kind = Math.floor(random() * 5);
    if (kind === 0) return pick(random, NUMBERS);
    if (kind === 1) return pick(random, STRINGS);
    if (kind === 2) return random() < 0.5;
    if (kind === 3) return null;
    return undefined;
  }
  const size = Math.floor(random() * 4);
  if (roll < 0.7) {
    return Array.from({length: size}, () => randomValue(random, depth + 1));
  }
  const entries = new Map();
  for (let idx = 0; idx < size; idx++) {
    entries.set(pick(random, KEYS), randomValue(random, depth + 1));
  }
  return makeObject(random, [...entries]);
}

/** Copy with keys in reverse insertion order: equal, but differently ordered. */
function reorder(value) {
  if (Array.isArray(value)) return value.map(reorder);
  if (value === null || typeof value !== "object") return value;
  return makeObject(null, Object.keys(value).reverse().map((key) => [key, reorder(value[key])]));
}

/** Copy with exactly one leaf or key changed somewhere in the tree. */
function mutate(random, value) {
  if (Array.isArray(value) && value.length > 0 && random() < 0.7) {
    const copy = value.map(reorder), idx = Math.floor(random() * copy.length);
    copy[idx] = mutate(random, copy[idx]);
    return copy;
  }
  if (isPlainRecord(value) && Object.keys(value).length > 0 && random() < 0.7) {
    const keys = Object.keys(value), target = pick(random, keys), action = random();
    if (action < 0.2) {
      return makeObject(random, keys.filter((key) => key !== target).map((key) => [key, value[key]]));
    }
    if (action < 0.35) {
      // Same value, renamed key: tests key-set comparison rather than values.
      return makeObject(random, keys.map((key) => [key === target ? `${key}_x` : key, value[key]]));
    }
    return makeObject(random, keys.map((key) => [key, key === target ? mutate(random, value[key]) : value[key]]));
  }
  return pick(random, [...NUMBERS, ...STRINGS, true, false, null, undefined, [], {}]);
}

function collectObjects(value, found = []) {
  if (value !== null && typeof value === "object") {
    found.push(value);
    for (const key of Object.keys(value)) collectObjects(value[key], found);
  }
  return found;
}

function normalizeZero(value) {
  if (value === 0) return 0;
  if (Array.isArray(value)) return value.map(normalizeZero);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, normalizeZero(entry)]));
  }
  return value;
}

describe("jsonEqual", () => {
  test.each([
    ["identical primitives", 1, 1, true],
    ["NaN equals NaN", NaN, NaN, true],
    ["0 equals -0", 0, -0, true],
    ["nested -0", {n: [0]}, {n: [-0]}, true],
    ["null vs undefined", null, undefined, false],
    ["string vs number", "1", 1, false],
    ["key order ignored", {a: 1, b: 2}, {b: 2, a: 1}, true],
    ["undefined property is not a missing property", {a: undefined}, {}, false],
    ["missing vs undefined, same key count", {a: undefined}, {b: undefined}, false],
    ["array vs object with same entries", ["x"], {0: "x"}, false],
    ["empty array vs empty object", [], {}, false],
    ["array length differs", [1], [1, undefined], false],
    ["nested arrays", [[1, [2, [3]]]], [[1, [2, [3]]]], true],
    ["nested arrays differ deep", [[1, [2, [3]]]], [[1, [2, [4]]]], false],
    ["null-prototype object equals plain object", Object.assign(Object.create(null), {a: 1}), {a: 1}, true]
  ])("%s", (_label, alpha, beta, expected) => {
    expect(jsonEqual(alpha, beta)).toBe(expected);
    expect(jsonEqual(beta, alpha)).toBe(expected);
  });

  test("treats non-plain objects as opaque references", () => {
    const date = new Date(0);
    expect(jsonEqual(date, date)).toBe(true);
    expect(jsonEqual(new Date(0), new Date(0))).toBe(false);
    expect(jsonEqual({at: date}, {at: date})).toBe(true);
  });

  test("matches Node deep equality with signed zeros normalized on seeded random JSON values", () => {
    const random = createRandom(0x5d10), counts = {equal: 0, unequal: 0};
    for (let run = 0; run < 3000; run++) {
      const alpha = randomValue(random), mode = run % 4;
      const beta = mode === 0 ? structuredClone(alpha)
        : mode === 1 ? reorder(alpha)
          : mode === 2 ? mutate(random, alpha)
            : randomValue(random);
      const expected = isDeepStrictEqual(normalizeZero(alpha), normalizeZero(beta));
      if (jsonEqual(alpha, beta) !== expected || jsonEqual(beta, alpha) !== expected) {
        throw new Error(`run ${run} diverged from Node deep equality for ${JSON.stringify([alpha, beta])}`);
      }
      counts[expected ? "equal" : "unequal"]++;
    }
    // Guard against a generator that only ever produces one outcome.
    expect(counts.equal).toBeGreaterThan(1000);
    expect(counts.unequal).toBeGreaterThan(500);
  });
});

describe("cloneJson", () => {
  test("returns primitives and opaque objects unchanged", () => {
    const date = new Date(0), fn = () => 1;
    for (const value of [0, -0, NaN, "", "s", true, null, undefined, date, fn]) {
      expect(Object.is(cloneJson(value), value)).toBe(true);
    }
  });

  test("copies nested arrays and objects with no shared references", () => {
    const source = {list: [1, {deep: [2, {deeper: null}]}], meta: {a: undefined, b: -0}},
      copy = cloneJson(source);
    expect(jsonEqual(copy, source)).toBe(true);
    expect(Object.hasOwn(copy.meta, "a")).toBe(true);
    expect(Object.is(copy.meta.b, -0)).toBe(true);
    copy.list[1].deep[1].deeper = "changed";
    expect(source.list[1].deep[1].deeper).toBeNull();
  });

  test("keeps null prototypes and copies an own __proto__ key as data", () => {
    const bare = Object.assign(Object.create(null), {a: 1}),
      parsed = JSON.parse("{\"__proto__\": {\"polluted\": true}, \"ok\": 1}");
    expect(Object.getPrototypeOf(cloneJson(bare))).toBeNull();
    const copy = cloneJson(parsed);
    expect(Object.getPrototypeOf(copy)).toBe(Object.prototype);
    expect(Object.hasOwn(copy, "__proto__")).toBe(true);
    expect(copy.polluted).toBeUndefined();
    expect(jsonEqual(copy, parsed)).toBe(true);
    expect(copy.__proto__).not.toBe(parsed.__proto__);
  });

  test("densifies sparse arrays", () => {
    const sparse = [1, , 3], copy = cloneJson(sparse);
    expect(copy).toHaveLength(3);
    expect(Object.hasOwn(copy, 1)).toBe(true);
    expect(copy).toStrictEqual([1, undefined, 3]);
  });

  test("round-trips seeded random JSON values without sharing references", () => {
    const random = createRandom(0xc10e);
    for (let run = 0; run < 1500; run++) {
      const value = randomValue(random), copy = cloneJson(value);
      expect(jsonEqual(copy, value)).toBe(true);
      expect(copy).toStrictEqual(structuredClone(value));
      const sourceObjects = new Set(collectObjects(value));
      for (const object of collectObjects(copy)) {
        expect(sourceObjects.has(object)).toBe(false);
      }
    }
  });
});

describe("type and emptiness predicates", () => {
  const fn = () => undefined,
    samples = [
      [undefined, false, true], [null, false, true], [0, false, true], [1, false, true],
      [NaN, false, true], ["", false, true], ["x", false, false], [true, false, true],
      [false, false, true], [[], true, true], [[0], true, false], [{}, true, true],
      [{a: undefined}, true, false], [Object.create(null), true, true], [new Date(0), true, true],
      [fn, true, true], [Symbol("s"), false, true]
    ];

  test.each(samples)("classifies %s for object type and emptiness", (value, object, empty) => {
    expect(isObjectOrFunction(value)).toBe(object);
    expect(isEmptyValue(value)).toBe(empty);
  });

  test("recognizes a Map as an object", () => {
    expect(isObjectOrFunction(new Map())).toBe(true);
  });

  test("isPlainRecord accepts only plain and null-prototype objects", () => {
    expect(isPlainRecord({})).toBe(true);
    expect(isPlainRecord(Object.create(null))).toBe(true);
    for (const value of [null, undefined, [], fn, new Date(0), "x", 1, new (class Box {})()]) {
      expect(isPlainRecord(value)).toBe(false);
    }
  });
});

describe("hasOwnKey and readKey", () => {
  class Lib {
    own = 1;
    method() { return 2; }
  }
  const lib = new Lib(),
    targets = [undefined, null, 0, "", "abc", [], ["x"], {}, {a: undefined}, {a: 0},
      Object.assign(Object.create(null), {a: 1}), Object.create({a: 1}), lib],
    keys = ["a", "own", "method", "length", "0", undefined];

  test("hasOwnKey checks own properties for simple keys", () => {
    for (const target of targets) {
      for (const key of keys) {
        expect([target, key, hasOwnKey(target, key)]).toEqual([target, key, target != null && Object.hasOwn(target, key)]);
      }
    }
  });

  test("readKey reads simple keys, including inherited members", () => {
    for (const target of targets) {
      for (const key of keys) {
        expect([target, key, readKey(target, key)]).toEqual([target, key, target?.[key]]);
      }
    }
    expect(typeof readKey(lib, "method")).toBe("function");
    expect(hasOwnKey(lib, "method")).toBe(false);
  });
});
