// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, describe, expect, test} from "vitest";
import blankDesc from "../json/desc.only.json";
import {RuneTree} from "../../src/internal.ts";
import structTest from "../json/rtj/limit/structure.test.01.json";


describe("Item Base Testing", () => {
    let initJson;

    afterEach(() => {

        initJson = undefined;

    })

    beforeEach(() => {

    })

    test("illegal sdj_index assignment", () => {
        expect(() => {
            initJson = new RuneTree(structTest);
        }).toThrow();
    })
})
