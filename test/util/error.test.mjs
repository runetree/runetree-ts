// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from "vitest";
import {RuneTreeErrorCode, RuneTreeError, resultError, resultOk, createValidError} from "../../src/util/error.ts";

describe("SDJ error and result contracts", () => {
  test.each([new TypeError("conversion failed"), "callback failed", undefined])(
    "preserves the original cause without stringifying it: %s", cause => {
      const error = new RuneTreeError(RuneTreeErrorCode.OPERATION_FAILED, "Conversion failed", {cause});
      expect(error).toBeInstanceOf(Error);
      expect(error).toBeInstanceOf(RuneTreeError);
      expect(error.message).toBe("Conversion failed");
      expect(error.cause).toBe(cause);
    }
  );

  test("error context remains stable after caller mutation", () => {
    const path = ["branches", 0, "title"], context = {operation: "setKey", path};
    const error = new RuneTreeError(RuneTreeErrorCode.INVALID_JD, "Invalid title", {context});
    path[2] = "changed";
    context.operation = "changed";
    expect(error.context).toEqual({operation: "setKey", path: ["branches", 0, "title"]});
    expect(() => { error.context["operation"] = "changed"; }).toThrow(TypeError);
    expect(() => error.context.path.push("changed")).toThrow(TypeError);
  });

  test.each([undefined, false, 0, ""])("represents successful falsy payload %s", value => {
    expect(resultOk(value)).toEqual({ok: true, value});
    expect(resultOk(value)).not.toHaveProperty("error");
    expect(resultOk(value).unwrap()).toBe(value);
    expect(resultOk(value).unwrap("fallback")).toBe(value);
  });

  test.each([undefined, null, false, 0, "", {fallback: true}, () => "value"])(
    "returns the supplied fallback on failure: %s", fallback => {
      const error = new Error("failed"), result = resultError(error);
      expect(result.unwrap(fallback)).toBe(fallback);
      expect(() => result.unwrap()).toThrow(error);
      expect(result).toEqual({ok: false, error});
      expect(Object.keys(result)).toEqual(["ok", "error"]);
    }
  );

  test("validation failures retain metadata and identity through a result", () => {
    const cause = new Error("original"), error = createValidError("field.test", undefined, "RuneField", cause);
    const result = resultError(error);
    expect(result.ok).toBe(false);
    expect(result.error).toBe(error);
    expect(result).not.toHaveProperty("value");
    expect(error.code).toBe(RuneTreeErrorCode.INVALID_JD);
    expect(error.context).toEqual({operation: "Verify", jdType: "RuneField", rule: "field.test"});
    expect(error.cause).toBe(cause);
  });
});
