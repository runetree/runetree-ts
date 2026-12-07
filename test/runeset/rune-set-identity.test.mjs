// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
// Import only the identity module so its binding starts uninitialized (isolate: true gives this file its own registry).
import {assertRuneSetInstance, initializeRuneSetIdentity, isRuneSetInstance} from "../../src/runeset/rune-set-identity.ts";
import {RuneTreeError} from "../../src/util/error.ts";

test("identity checks reject everything before initialization and accept only the bound constructor after", () => {
  class Bound {}
  expect(isRuneSetInstance(new Bound())).toBe(false);
  expect(() => assertRuneSetInstance(new Bound())).toThrow(RuneTreeError);
  expect(() => assertRuneSetInstance({})).toThrow(/instance\.class/);

  expect(() => initializeRuneSetIdentity("RuneSet")).toThrow(TypeError);
  expect(() => initializeRuneSetIdentity(undefined)).toThrow(/internal\.identity\.constructor/);

  initializeRuneSetIdentity(Bound);
  expect(isRuneSetInstance(new Bound())).toBe(true);
  expect(() => assertRuneSetInstance(new Bound())).not.toThrow();
  expect(isRuneSetInstance({})).toBe(false);
  expect(() => initializeRuneSetIdentity(class Other {})).toThrow(/internal\.identity\.initialized/);
});
