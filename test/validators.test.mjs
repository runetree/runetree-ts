// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from "vitest";
import {isArrayWithLen} from "../src/internal.ts";
import {getBuiltinValidator} from "../src/core/builtin-types.ts";
import {isIntArray} from "../src/core/field-types.ts";

describe("Validator Tests", () => {
    test("integer-array checks accept nonnegative integers and reject invalid values", () => {
        expect(isIntArray([0])).toBe(true);
        expect(isIntArray([0,3,1])).toBe(true);
        expect(isIntArray([1,2,3,1])).toBe(true);
        expect(isIntArray([1,2,3,2,1])).toBe(true);
        expect(isIntArray([])).toBe(false);
        expect(isIntArray([-2])).toBe(false);
        expect(isIntArray([2.312])).toBe(false);
        expect(isIntArray(["Dfds"])).toBe(false);
        expect(isIntArray([.334])).toBe(false);
        expect(isIntArray([undefined])).toBe(false);
        expect(isIntArray([true])).toBe(false);
        expect(isIntArray([null])).toBe(false);
        expect(isIntArray([false])).toBe(false);
        expect(isIntArray("")).toBe(false);
        expect(isIntArray(false)).toBe(false);
        expect(isIntArray(0)).toBe(false);
        expect(isIntArray({})).toBe(false);
        expect(isIntArray(undefined)).toBe(false);
        expect(isIntArray()).toBe(false);
        expect(isIntArray(true)).toBe(false);
        expect(isIntArray(1)).toBe(false);
        expect(isIntArray([false,true])).toBe(false);
        expect(isIntArray(["d","D", false])).toBe(false);
        expect(isIntArray([1,"D", false])).toBe(false);
        expect(isIntArray([1,3,4,"D", false])).toBe(false);
        expect(isIntArray([0,-2,-3,2,4,2])).toBe(false);
        expect(isIntArray([1])).toBe(true);
        expect(isIntArray([1,2,3,2,4,2])).toBe(true);
        expect(isIntArray([1,2,4])).toBe(true);
        expect(isIntArray([0,2,3,2,4,2])).toBe(true);
    });


    test('isArrayWithLen tests', () => {
        expect(isArrayWithLen()).toBe(false);
        expect(isArrayWithLen(undefined)).toBe(false);
        expect(isArrayWithLen(null)).toBe(false);
        expect(isArrayWithLen({})).toBe(false);
        expect(isArrayWithLen([])).toBe(false);
        expect(isArrayWithLen(1)).toBe(false);
        expect(isArrayWithLen(false)).toBe(false);
        expect(isArrayWithLen("dfsa")).toBe(false);

        expect(isArrayWithLen([1])).toBe(true);
        expect(isArrayWithLen(["@"])).toBe(true);
        expect(isArrayWithLen([{}])).toBe(true);
        expect(isArrayWithLen(["dfa","22", 3])).toBe(true);
        expect(isArrayWithLen([false, true])).toBe(true);
        expect(isArrayWithLen([[]])).toBe(true);
    });

    test("builtin string validator rejects lone surrogates", () => {
        const strValidator = getBuiltinValidator("str");
        expect(strValidator.isValue("hello")).toBe(true);
        expect(strValidator.isValue("\uD800")).toBe(false);
        expect(strValidator.isValue("bad\uDFFFtext")).toBe(false);
    });
});


