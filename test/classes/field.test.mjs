// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {RuneSet, RuneField} from "../../src/internal.ts";
import blankDesc from "../json/desc.only.json";
import {afterEach, beforeEach, describe, expect, test} from "vitest";


const emptyItem = {
  "id": 3,
  "key": "Example",
  "type": "str"
};

const wrongItemA = {
  "id": 0,
  "key": "Example",
  "type": "avalue"
};

const wrongItemB = {
  "id": 3,
  "key": "Example",
  "type": "_DFcoure"
};

const wrongItemC = {
  "id": 3,
  "key": "Example",
  "type": "avalue",
  required: false
};
const wrongItemD = {
  "id": -1,
  "key": "Example",
  "type": "avalue"
};

const wrongItemE = {
  "id": {},
  "key": "Example",
  "type": "seevev"
};

const wrongItemF = {
  "id": 3,
  "key": "87Example",
  "type": "avalue"
};
const wrongItemG = {
  "id": 3,
  "key": "Example",
  "type": "avalue",
  "rule": {}
};
const wrongItemH = {
  "id": 5,
  "key": "Example",
  "type": "__avalue"
};



const goodItemA = {
  "id": 3,
  "key": "Example",
  "type": "str"
}


describe("Item Base Testing", () => {
  let sampleDesc;

  afterEach(() => {
    sampleDesc = undefined;


  })

  beforeEach(() => {

    sampleDesc = new RuneSet(blankDesc);
  })

  test("new() and error set", () => {
    expect(() =>{
      const classObj = new RuneField();
    }).toThrow();

    expect(() =>{
      const classObj = new RuneField(sampleDesc);
    }).toThrow();

    expect(() =>{
      const classObj = new RuneField({}, goodItemA);
    }).toThrow();

    expect(() =>{
      const classObj = new RuneField({}, {});
    }).toThrow();

    const entity = new RuneField(emptyItem, sampleDesc);
    expect(entity).toBeTruthy();

    const sdjItemity = new RuneField(goodItemA, sampleDesc);
    expect(sdjItemity).toBeTruthy();

    expect(() =>{
      const sdjItem2 = new RuneField(goodItemA, {});
    }).toThrow();

    const sdjItem2 = new RuneField(goodItemA);
    expect(sdjItem2).toBeTruthy();

  });

  test("item input error set 1", () => {
    expect(() => {
      const failCons = new RuneField(wrongItemA);
    }).toThrow();

    expect(() => {
      const failCons = new RuneField(wrongItemB);
    }).toThrow();

    expect(() => {
      const failCons = new RuneField(wrongItemC);
    }).toThrow();

    expect(() => {
      const failCons = new RuneField(wrongItemD);
    }).toThrow();
  });

  test("item input error set 2", () => {
    expect(() => {
      const failCons = new RuneField(wrongItemE);
    }).toThrow();

    expect(() => {
      const failCons = new RuneField(wrongItemF);
    }).toThrow();

    expect(() => {
      const failCons = new RuneField(wrongItemG);
    }).toThrow();

    expect(() => {
      const failCons = new RuneField(wrongItemH);
    }).toThrow();
  });

  test("rejects removed sd-index field type", () => {
    expect(() => {
      new RuneField({ id: 2, key: "idx", type: "sd-index" });
    }).toThrow();
  });

});
