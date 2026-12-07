// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {RuneSet, RuneTree} from "../../src/internal.ts";
import {afterEach, beforeEach, describe, expect, test} from "vitest";

const emptyDesc = { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
  "rtInfo": {
    "created": 1701390090598,
    "modified": 1701390090598,
    "name": "descName",
    "uniqId": "acb26d2f-9e17-4913-bc66-ac37f1b1b4f3"
  },
  "runes": [
    {
      "id": 1,
      "name": "dataEnt",
      "fields": [2]
    }
  ],
  "fields": [{
    "id": 2,
    "key": "someValue",
    "type": "str"
  }]
};

const blankDesc = { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
  "rtInfo": {
    "created": 1701390090598,
    "modified": 1701390090598,
    "name": "descName",
    "uniqId": "00000000-0000-0000-0000-000000000000"
  },
  "runes": [],
  "fields": []
}
let badDescA = {};

describe("Description Base Testing", () => {


  beforeEach(() => {

  });

  afterEach(() => {


  })

  test("new() and dup check, simple bad checks", () => {
    expect(() =>{
      const classObj = new RuneSet();
    }).toThrow();

    expect(()=> {
      const classDesN = new RuneSet(emptyDesc);
      expect(classDesN).toBeTruthy();
    }).not.toThrow();

    const classDesA = new RuneSet(emptyDesc);
    expect(classDesA).toBeTruthy();


    const classDesB = new RuneSet(blankDesc)
    expect(classDesB).toBeTruthy();

    let classC;
    expect(() => {
      badDescA = {"d": "adsf", "bob": false};
      classC = new RuneSet(badDescA);
    }).toThrow();
    expect(() => {
      badDescA = { "rtInfo": {
        "created": 0,
          "modified": 0,
          "name": "descName",
          "uniqId": "00000000-0000-0000-0000-000000000000"
      }};
      classC = new RuneSet(badDescA);
    }).toThrow();

    expect(() => {
      badDescA = { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",  "rtInfo": {
          "created": 0,
          "modified": 0,
          "name": "descName",
          "uniqId": "00000000-0000-0000-0000-000000000000"
        }, runes:[], fields: []};
      classC = new RuneSet(badDescA);
    }).not.toThrow(); // Valid epoch timestamps and nil placeholders are supported constructor input.


    expect(() => {
      badDescA = { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",  "runes": [],
        "fields": []};
      classC = new RuneSet(badDescA);
    }).toThrow();
  });
});

describe("Description Test set 1", () => {



  beforeEach(() => {

  })

  test("Other bad descriptions", () => {
    let classDesA = new RuneSet(emptyDesc);
    expect(classDesA).toBeTruthy();


    classDesA = undefined;
    let newEmpDesc = {...emptyDesc};

    newEmpDesc.lang = [342]
    expect(()=> {
      classDesA = new RuneSet(newEmpDesc);
    }).toThrow();
    newEmpDesc.lang = {};
    expect(()=> {
      classDesA = new RuneSet(newEmpDesc);
    }).toThrow();
    newEmpDesc.lang = "&*";
    expect(()=> {
      classDesA = new RuneSet(newEmpDesc);
    }).toThrow();
    newEmpDesc.lang = "EN";
    classDesA = new RuneSet(newEmpDesc);
    expect(classDesA.lang).toBe("en");

  });


  test("extendsId recursion exclusions", () => {
    let newBlank = structuredClone(blankDesc);
    let newDesc;

    newBlank.runes.push({
      id: 1,
      name: "subObj"
    }, {
      id: 2,
      name: "subObjA",
      extendIds: [4]
    },{
      id: 3,
      name: "subObjB",
      extendIds: [2]
    },{
      id: 4,
      name: "subObjC",
      extendIds: [3]
    });

    expect(()=>{
      newDesc = new RuneSet(newBlank);
    }).toThrow();

    newBlank = structuredClone(blankDesc);

    newBlank.runes.push({
      id: 1,
    name: "subObj"
    }, {
      id: 2,
      name: "subObjA",
    },{
      id: 3,
      name: "subObjB",
      extendIds: [1,2]
    },{
      id: 4,
      name: "subObjC",
      extendIds: [1,2,3]
    });

    expect(()=>{
      newDesc = new RuneSet(newBlank);
    }).toThrow();
  });
});
