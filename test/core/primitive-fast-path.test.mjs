// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, expect, test, vi} from "vitest";
import {isRuneStoreValue, preInputValidator, builtinInput} from "../../src/core/validators.ts";
import {RuneTreeErrorCode, RuneTreeError} from "../../src/util/error.ts";

afterEach(() => vi.restoreAllMocks());

test("primitive storage validation does not construct container cycle tracking", () => {
  const Original = WeakSet;
  let allocations = 0;
  vi.stubGlobal("WeakSet", new Proxy(Original, {construct(target, args) {
    allocations++;
    return Reflect.construct(target, args);
  }}));
  let results, primitiveAllocations, containerAllocations;
  try {
    results = [0, -0, 1, Number.MIN_VALUE, Number.MAX_VALUE, true, false, "", "text"]
      .map(value => isRuneStoreValue(value, false));
    primitiveAllocations = allocations;
    isRuneStoreValue({child: [1]});
    containerAllocations = allocations;
  } finally {
    vi.unstubAllGlobals();
  }
  expect(results.every(Boolean)).toBe(true);
  expect(primitiveAllocations).toBe(0);
  expect(containerAllocations).toBeGreaterThan(0);
});

test.each([0, -0, NaN, Infinity, -Infinity])("root numeric predicate runs once: %s", value => {
  const original = Number.isFinite;
  let calls = 0;
  const spy = vi.spyOn(Number, "isFinite").mockImplementation(input => { calls++; return original(input); });
  let stored, inputError, storedCalls, inputCalls;
  try {
    stored = isRuneStoreValue(value);
    storedCalls = calls;
    calls = 0;
    try { preInputValidator(value); } catch (error) { inputError = error; }
    inputCalls = calls;
  } finally { spy.mockRestore(); }
  expect(storedCalls).toBe(1);
  expect(inputCalls).toBe(1);
  expect(stored).toBe(original(value));
  expect(inputError === undefined).toBe(original(value));
});

test("predicate failures retain the existing store/input exception boundaries", () => {
  const cause = new TypeError("predicate failure");
  const spy = vi.spyOn(Number, "isFinite").mockImplementation(() => { throw cause; });
  let stored, error;
  try {
    stored = isRuneStoreValue(1);
    try { preInputValidator(1); } catch (caught) { error = caught; }
  } finally { spy.mockRestore(); }
  expect(stored).toBe(false);
  expect(error).toBeInstanceOf(RuneTreeError);
  expect(error.code).toBe(RuneTreeErrorCode.INVALID_JD);
  expect(error.cause).toBe(cause);
  expect(error.context.operation).toBe("preInputValidator");
});

test("root absence/null routing stays distinct from nested absence/null", () => {
  expect(() => preInputValidator(undefined)).not.toThrow();
  expect(isRuneStoreValue(undefined)).toBe(false);
  expect(() => preInputValidator(null)).toThrow(RuneTreeError);
  for (const value of [{value: undefined}, {value: null}, [undefined], [null]]) {
    expect(() => preInputValidator(value)).toThrow(RuneTreeError);
    expect(isRuneStoreValue(value)).toBe(false);
  }
  // value.builtin is a plain TypeError (not a RuneTreeError) carrying the boundary failure as its cause.
  expect(() => builtinInput(null)).toThrow(TypeError);
});
