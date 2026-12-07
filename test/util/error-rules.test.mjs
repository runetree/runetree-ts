// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {ERROR_EXCERPT_MAX, RuneTreeError, RuneTreeErrorCode, ruleError, ruleMessage} from "../../src/util/error.ts";

test("rule messages carry the prefix, rule, path and arguments in a fixed order", () => {
  expect(ruleMessage("doc.empty")).toBe("[runetree] doc.empty");
  expect(ruleMessage("rune.count.order", {min: 3, max: 2}, ["runes", "task"]))
    .toBe("[runetree] rune.count.order at runes.task: min=3 max=2");
  expect(ruleMessage("field.value.invalid", {key: "done", type: "bool"}, ["weekend/rtIdx0"]))
    .toBe("[runetree] field.value.invalid at weekend/rtIdx0: key=done type=bool");
  expect(ruleMessage("record.child.depth", {limit: 62}, [])).toBe("[runetree] record.child.depth: limit=62");
});

test("string arguments that are not plain identifiers are quoted; numbers and booleans are bare", () => {
  expect(ruleMessage("x.y", {name: "has space", ok: true, n: 0.5, id: "a-b_c.d/e:f$"}))
    .toBe('[runetree] x.y: name="has space" ok=true n=0.5 id=a-b_c.d/e:f$');
  expect(ruleMessage("x.y", {name: 'quote"d'})).toBe('[runetree] x.y: name="quote\\"d"');
});

test("ruleError keeps the code, stores rule and frozen bounded args, and preserves other context", () => {
  const long = "k".repeat(ERROR_EXCERPT_MAX + 50),
    error = ruleError(RuneTreeErrorCode.INVALID_JD, "rune.prop.key", {rune: "task", key: long},
      {operation: "Verify", jdType: "Rune", path: ["runes", "task"]});
  expect(error).toBeInstanceOf(RuneTreeError);
  expect(error.code).toBe("invalid_jd");
  expect(error.context.rule).toBe("rune.prop.key");
  expect(error.context.operation).toBe("Verify");
  expect(error.context.path).toEqual(["runes", "task"]);
  expect(Object.isFrozen(error.context.args)).toBe(true);
  expect(error.context.args.key.length).toBeLessThan(long.length);
  expect(error.context.args.key.startsWith("k".repeat(ERROR_EXCERPT_MAX))).toBe(true);
  expect(error.message.startsWith("[runetree] rune.prop.key at runes.task: rune=task key=")).toBe(true);
  expect(() => { error.context.args.rune = "other"; }).toThrow(TypeError);
});

test("ruleError without arguments omits args; causes chain and processing-limit codes still propagate", () => {
  const inner = ruleError(RuneTreeErrorCode.PROCESSING_LIMIT, "limit.depth"),
    outer = ruleError(RuneTreeErrorCode.INVALID_JD, "doc.build", {name: "home.rtj"}, {operation: "new"}, inner);
  expect(Object.hasOwn(inner.context, "args")).toBe(false);
  expect(inner.message).toBe("[runetree] limit.depth");
  expect(outer.cause).toBe(inner);
  expect(outer.code).toBe(RuneTreeErrorCode.PROCESSING_LIMIT);
  expect(outer.context.rule).toBe("doc.build");
  const plain = ruleError(RuneTreeErrorCode.OPERATION_FAILED, "doc.create", undefined, undefined, new Error("x"));
  expect(plain.code).toBe("operation_failed");
  expect(plain.cause).toBeInstanceOf(Error);
});

test("args supplied directly to RuneTreeError are bounded and frozen too", () => {
  const error = new RuneTreeError(RuneTreeErrorCode.CONFIG_ERROR, "m", {context: {rule: "options.expect-mode", args: {mode: "x".repeat(500)}}});
  expect(Object.isFrozen(error.context.args)).toBe(true);
  expect(error.context.args.mode.length).toBeLessThan(500);
});
