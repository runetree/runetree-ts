// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {getBuiltinValidator} from "../../src/core/builtin-types.ts";
import {RuneTreeError, RuneTreeErrorCode} from "../../src/util/error.ts";

test("built-in validator lookup returns registered types and rejects unknown ones with MISSING_REFERENCE", () => {
  expect(getBuiltinValidator("str")).toBe(getBuiltinValidator("str"));
  let caught;
  try {
    getBuiltinValidator("not-a-builtin-type");
  } catch (cause) {
    caught = cause;
  }
  expect(caught).toBeInstanceOf(RuneTreeError);
  expect(caught.code).toBe(RuneTreeErrorCode.MISSING_REFERENCE);
  expect(caught.context.rule).toBe("internal.type.registry");
  expect(caught.context.args).toEqual({type: "not-a-builtin-type"});
});
