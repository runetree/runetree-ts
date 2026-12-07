// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {RuneTree} from "../../src/index.ts";
import testA from "../json/rtj/test-file-a.json";
import {afterEach, beforeEach, describe, expect, test} from "vitest";
import {json} from "node:stream/consumers";

const accurateDesc = { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
  "rtInfo": {
    "created": 1701390090598,
    "modified": 1701390090598,
    "name": "descName",
    "uniqId": "acb26d2f-9e17-4913-bc66-ac37f1b1b4f3"
  },
  "runes": [{
      "id": 1,
      "name": "someEnt",
      "fields": [2]
    }],
  "fields": [{
    "id": 2,
    "key":"exampleItem",
    "type": "numb"
  }]
}


const emptyDescItemOnly = { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
  "rtInfo": {
    "created": 1701390090598,
    "modified": 1701390090598,
    "name": "descName4234",
    "uniqId": "acb26d2f-9e17-4913-bc66-ac37f1b1b4f3"
  },
  "runes": [],
  "fields": [{
    "id": 2,
    "key":"exampleItem",
    "type": "numb"
  }]
};

const emptyDescEntityOnly = { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
  "rtInfo": {
    "created": 1701390090598,
    "modified": 1701390090598,
    "name": "descName24332",
    "uniqId": "acb26d2f-9e17-4913-bc66-ac37f1b1b4f3"
  },
  "runes": [
    {
      "id": 1,
      "name": "someEnt"
    }
  ],
  "fields":[]
};



const badDescA = { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
  "rtInfo": {
    "created": 0,
    "modified": 0,
    "name": "descName123412",
  },
  "runes": [],
  "fields": []
}

const badDescB = {
  "rtInfo": {
    "created": 0,
    "modified": 0,
    "name": "descName12342",
    "uniqId": "00000000-0000-0000-0000-000000000000"
  },
  "runes": [],
}

let badDescC = {
  "rtInfo": {
    "created": 0,
    "modified": 0,
    "name": "descName1234213",
    "uniqId": "00000000-0000-0000-0000-000000000000"
  },
  "fields": [],
};



describe("Json Class Base Testing", () => {


  afterEach(() => {


  })

  test("create errors", () => {
    expect(() =>{
      const classObj = new RuneTree({});
    }).toThrow();
    expect(() =>{
      const classObj = new RuneTree([]);
    }).toThrow();
    expect(() =>{
      const classObj = new RuneTree(11);
    }).toThrow();
    expect(() =>{
      const classObj = new RuneTree("DSs");
    }).toThrow();
    expect(() =>{
      const classObj = new RuneTree({data:[]});
    }).toThrow();
    expect(() =>{
      const classObj = new RuneTree({ runeSet:{ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", }});
    }).toThrow();
  });

  test("new() and dup check, simple bad checks", () => {
    expect(() =>{
      const classObj = new RuneTree();
    }).toThrow();

    const classDesA = new RuneTree(testA);
    expect(classDesA).toBeTruthy();


    const classDesB = new RuneTree(testA);
    expect(classDesB).toBeTruthy();

  });

  test("Json Create with Good/Bad Descriptions", () => {
    const jsonInst = new RuneTree(emptyDescItemOnly);
    expect(jsonInst).toBeTruthy();

    const secondItem = new RuneTree(emptyDescEntityOnly);
    expect(secondItem).toBeTruthy();



    expect(() => {
      const test = new RuneTree(badDescA);
    }).toThrow()

    expect(() => {
      const test = new RuneTree(badDescB);
    }).toThrow()

    expect(() => {
      const test = new RuneTree(badDescC);
    }).toThrow()



  });

  test("Json create check w/Desc Only and Without data", () => {
    const tempTestDataClone = structuredClone(testA);
    delete tempTestDataClone.data;
    const jsonInst = new RuneTree(tempTestDataClone);

    expect(tempTestDataClone.data).toBeFalsy();
    expect(testA.data).toBeTruthy();
    expect(jsonInst).toBeTruthy();
    expect(jsonInst.data).toMatchObject([]);
    expect(jsonInst[STORAGE_SNAPSHOT]().data).toMatchObject([]);

    const jsInst2 = new RuneTree(accurateDesc);
    expect(jsInst2).toBeTruthy();
    expect(jsInst2.runeSet[STORAGE_SNAPSHOT]()).toMatchObject(accurateDesc);
  });

});

describe("Default Description Lock-out", () => {


  beforeEach(() =>{

  })


  test("Std Description lock", () => {
    const classDesA = new RuneTree(testA);
    expect(classDesA[STORAGE_SNAPSHOT]()).toMatchObject(testA);

/*    expect(() => {
      classDesA.runeSet.runes[0] = undefined;
    }).toThrow();*/

/*    expect(() => {
      classDesA.runeSet.fields[0] = undefined;
    }).toThrow();*/

    expect(() => {
      classDesA.runeSet.runes = undefined;
    }).toThrow();

    expect(() => {
      classDesA.runeSet.fields = undefined;
    }).toThrow();

    expect(() => {
      classDesA.runeSet.runes[0].name = "bobo";
    }).toThrow();

    expect(() => {
      classDesA.runeSet.fields[0].id = 15;
    }).toThrow();

    expect(() => {
      classDesA.runeSet.name = undefined;
    }).toThrow();

    expect(() => {
      classDesA.runeSet.rtInfo = undefined;
    }).toThrow();

    const orgVal = classDesA.runeSet.rtInfo.name;
    classDesA.runeSet.rtInfo.name = undefined;
    expect(orgVal).toEqual(classDesA.runeSet.rtInfo.name);

    const orgVal2 = classDesA.runeSet.rtInfo.name;
    classDesA.runeSet.rtInfo.modified = undefined;
    expect(orgVal2).toEqual(classDesA.runeSet.rtInfo.name);

    const orgVal3 = classDesA.runeSet.rtInfo.name;
    classDesA.runeSet.rtInfo.uniqId = undefined;
    expect(orgVal3).toEqual(classDesA.runeSet.rtInfo.name);

    expect(() => {
      classDesA.runeSet.lang = "fr";
    }).toThrow();

  });
});


describe("Description Test set 1a", () => {



  test("round-trips descriptions and validates document language changes", () => {
    const initial = new RuneTree(testA);
    let ref, testClone;
    expect(initial).toBeTruthy();
    expect(initial[STORAGE_SNAPSHOT]()).toMatchObject(testA);

    testClone = structuredClone(testA);
    testClone.runeSet.lang = "";

    ref = new RuneTree(testClone);
    expect(ref.runeSet.lang).toBe("en");

    testClone.lang = "asdfasdga";
    expect(() =>{
      ref = new RuneTree(testClone);
    }).toThrow();

    testClone.lang = "EN";
    ref = new RuneTree(testClone);

    expect(() => {
      ref.lang = "Baballea"
    }).toThrow();

    expect(ref.setNameLang(testClone.rtInfo.name, "asdfasdga").ok).toBe(false);
    expect(ref.lang).toBe("en");

    expect(ref.setNameLang(testClone.rtInfo.name, "fr")).toEqual({ok: true, value: true});
    expect(ref.lang).toBe("fr");

    expect(ref.lang).toBe("fr");

  });
});
