// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import testA from "../json/rtj/test-file-a.json";
import testB from "../json/rtj/test-file-b.json";
import {afterEach, describe, expect, test} from "vitest";
import {RuneTree} from "../../src/internal.ts";

describe("RuneData Test Suite - Small File Testing", () => {
    let testJson, dataObj, betaObj;

    test("Initial confirmations", () => {
        testJson = new RuneTree(testA);
        expect(testJson).toBeTruthy();
        dataObj = testJson.getBranch("/" + (testA.data[0].stave)).value;
        expect(dataObj).toBeTruthy();
        expect(dataObj.stave).toBe(testA.data[0].stave);
        expect(dataObj.branches.length).toBe(3);
        expect(dataObj.branches[0].index).toBe(0);
        expect(dataObj.branches[1].index).toBe(1);
        expect(dataObj.branches[2].index).toBe(2);
        betaObj = testJson.getBranch("/home.home_page1").value;
        expect(betaObj).toBeTruthy();
        expect(betaObj.stave).toBe("home_page1");
        expect(betaObj.branches.length).toBe(3);
        expect(betaObj.branches[0].index).toBe(0);
        expect(betaObj.branches[1].index).toBe(1);
        expect(betaObj.branches[2].index).toBe(2);
        expect(testJson.runeSet[STORAGE_SNAPSHOT]()).toMatchObject(testA.runeSet);
        expect(dataObj[STORAGE_SNAPSHOT](true)).toMatchObject(testA.data[0]);
        expect(betaObj[STORAGE_SNAPSHOT](true)).toMatchObject(testA.data[0].branches[0]);
        expect(testJson[STORAGE_SNAPSHOT]()).toMatchObject(testA);
        const cleanNew = testJson[STORAGE_SNAPSHOT]();

        const outJD = new RuneTree(cleanNew);
        expect(outJD[STORAGE_SNAPSHOT]()).toMatchObject(testA);
    });

    test("Test-File B",() => {
        testJson = new RuneTree(testB);
        expect(testJson).toBeTruthy();
        expect(testJson[STORAGE_SNAPSHOT]()).toMatchObject(testB);
    });
});
