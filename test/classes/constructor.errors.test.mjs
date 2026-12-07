// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_ASSERT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {RuneSet, Rune, RuneField} from "../../src/internal.ts";
import {RuneTreeErrorCode, RuneTreeError} from "../../src/util/error.ts";
import fixture from "../json/rtj/test-file-a.json";

afterEach(() => {
  vi.restoreAllMocks();

});

test.each([
  [RuneField, "RuneField", RuneTreeErrorCode.INVALID_JD, fixture.runeSet.fields[0]],
  [Rune, "Rune", RuneTreeErrorCode.OPERATION_ILLEGAL, fixture.runeSet.runes[0]],
  [RuneSet, "RuneSet", RuneTreeErrorCode.INVALID_JD, fixture.runeSet]
])("%s chains verification failures with constructor context", (Constructor, jdType, code, input) => {
  const cause = new RuneTreeError(RuneTreeErrorCode.INVALID_JD, "Original verification failure");
  vi.spyOn(Constructor, STORAGE_ASSERT).mockImplementation(() => { throw cause; });
  const create = () => new Constructor(structuredClone(input));
  expect(create).toThrow(expect.objectContaining({
    name: "RuneTreeError", code, context: expect.objectContaining({jdType, operation: "new"}),
    cause: expect.toSatisfy(value => value === cause)
  }));
});
