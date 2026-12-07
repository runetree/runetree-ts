// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test, vi} from "vitest";
import {isConstraintObj} from "../../src/core/restrict.ts";

test.each([false, 0, "", 0.1, Number.MAX_VALUE, Number.MIN_VALUE])(
  "enum and const accept ordinary primitive %j", value => {
    expect(isConstraintObj({enum: [value], const: value})).toBe(true);
  }
);
test.each([null, undefined, NaN, Infinity, -Infinity, {}, [], new Number(1), () => 1, 1n, Symbol("choice")])(
  "enum and const reject unsupported choice %s", value => {
    expect(isConstraintObj({enum: [value]})).toBe(false);
    expect(isConstraintObj({const: value})).toBe(false);
  }
);
test.each(["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf"])(
  "%s rejects non-finite bounds", key => {
    for (const value of [NaN, Infinity, -Infinity]) expect(isConstraintObj({[key]: value})).toBe(false);
  }
);
test.each([0, 1, 64, 65, 200, 201])("enum container length %s follows inclusive limits", length => {
  expect(isConstraintObj({enum: Array(length).fill(0)})).toBe(length >= 1 && length <= 64);
});
test.each([
  ["sparse", () => Array(1)],
  ["extra property", () => Object.assign([0], {extra: 1})],
  ["symbol", () => Object.assign([0], {[Symbol("extra")]: 1})],
  ["custom prototype", () => Object.setPrototypeOf([0], {})],
  ["non-enumerable entry", () => Object.defineProperty([0], "0", {value: 0, enumerable: false})]
])("enum rejects %s containers", (_name, create) => {
  expect(isConstraintObj({enum: create()})).toBe(false);
});
test("definition and enum accessor rejection never invokes getters", () => {
  const getter = vi.fn(() => 0), definition = Object.defineProperty({}, "minimum", {get: getter, enumerable: true}),
    choices = Object.defineProperty([0], "0", {get: getter, enumerable: true});
  expect(isConstraintObj(definition)).toBe(false);
  expect(isConstraintObj({enum: choices})).toBe(false);
  expect(getter).not.toHaveBeenCalled();
});
test.each([
  ["symbol", () => ({[Symbol("extra")]: 1})],
  ["non-enumerable", () => Object.defineProperty({}, "minimum", {value: 0})],
  ["custom prototype", () => Object.create({minimum: 0})],
  ["array", () => []]
])("definition rejects %s properties or containers", (_name, create) => {
  expect(isConstraintObj(create())).toBe(false);
});
test("null-prototype and frozen ordinary definitions are accepted", () => {
  expect(isConstraintObj(Object.assign(Object.create(null), {const: false, minLength: 0}))).toBe(true);
  expect(isConstraintObj(Object.freeze({enum: Object.freeze([false, 0, ""])}))).toBe(true);
});

test("reflection failures are contained", () => {
  const {proxy, revoke} = Proxy.revocable({}, {});
  revoke();
  expect(isConstraintObj(proxy)).toBe(false);
  expect(isConstraintObj(new Proxy({}, {ownKeys() { throw new Error("reflection"); }}))).toBe(false);
  expect(isConstraintObj({enum: new Proxy([0], {getOwnPropertyDescriptor() { throw new Error("reflection"); }})})).toBe(false);
});
