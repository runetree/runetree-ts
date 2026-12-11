// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {RuneData, RuneSet, Rune} from "../../src/internal.ts"
import blankDesc from "../json/desc.only.json";
import {afterEach, beforeEach, describe, expect, test} from "vitest";
import exp from "node:constants";


const emptyEnt = {
  "id": 1,
  "name": "Example",
  "fields": [2, 3]
};

function createDescription() {
  const input = structuredClone(blankDesc);
  input.fields.push({id: 3, key: "____", type: "str"});
  input.runes[0].fields.push(3);
  return new RuneSet(input);
}

const emptyData = {
  "id": 3,
  "key": "Example",
  "type": "something"
};

const wrongDataA = {
  "rune": 0,
  "stave": "Example",
  "branches": {}
};

const wrongDataB = {
  "rune": 3,
  "stave": "Example",
  "branches": [1,2,3]
};

const wrongDataC = {
  "rune": 3,
  "stave": "Example",
  "rtInfo": "something"
};
const wrongDataD = {
  "rune": -1,
  "stave": "Example",
};

const wrongDataE = {
  "rune": {},
  "stave": "Example",

};

const wrongDataF = {
  "rune": 3,
  "stave": "87Example",

};
const wrongDataG = {
  "rune": 3,
  "stave": "Example",
  "rtInfo": []
};
const wrongDataH = {
  "rune": 5,
  "stave": "Example",
  "%$%": "value"
};

const wrongDataI = {
  "rune": 3,
  "stave": "Example",
  "branches": [{"rune" : 3, "stave": "something"}, {}]
};

const wrongDataJ = {
  "rune": 3,
  "stave": "Example",
  "dfa f aa": "data value",
  "branches": [{"rune" : 3, "stave": "something"}]
};


const wrongDataK = {
  "rune": 3,
  "stave": "Example",
  "badValue": "afsdf",
  "branches": [{"rune" : 3, "stave": "something"}, {}]
};

const wrongDataL = {
  "rune": 3,
  "stave": "Example",
  "bsfzbslur": () => {return true},
  "branches": [{"rune" : 3, "stave": "something"}]
};

const wrongDataM = {
  "rune": 3,
  "stave": "Example",
  "$id": "valeiu",
  "branches": [{"rune" : 3, "stave": "something"}]
};

const wrongDataN = {
  "id": 3,
  "name": "Example",
  "fields": [3,3,2],
  "branches": [{"rune" : 3, "stave": "something"}]
};

const goodDataA = {
  "rune": 1,
  "stave": "Example",
  "____" : "value"
}

const goodData = {
  "rune": 1,
  "stave": "gooddata",
  "someValue" : "value"
}

describe("Data Base Testing", () => {
  let sampDesc, sampleEntity;

  afterEach(() => {
    sampleEntity = undefined;
    sampDesc = undefined;


  })

  beforeEach(() => {

    sampDesc = createDescription();
    sampleEntity = sampDesc.getRune(1);
  })

  test("new() and error set", () => {
    expect(() =>{
      const classObj = new RuneData();
    }).toThrow();

    expect(() =>{
      const classObj = new RuneData(sampleEntity);
    }).toThrow();

    expect(() =>{
      const classObj = new RuneData(sampDesc);
    }).toThrow();

    expect(() =>{
      const classObj = new RuneData({}, goodDataA);
    }).toThrow();

    const dataObj = new RuneData(goodDataA, sampleEntity);
    expect(dataObj).toBeTruthy();

    expect(dataObj.path).toBe("/" + goodDataA.stave);
    expect(dataObj.rune).toBe(goodDataA.rune);
    expect(dataObj.stave).toBe(goodDataA.stave);
    expect(dataObj.runeDefinition).toBe(sampleEntity);

  });

  test("item input error set 1", () => {
    expect(() => {
      const failCons = new RuneData(wrongDataA);
    }).toThrow();

    expect(() => {
      const failCons = new RuneData(wrongDataB);
    }).toThrow();

    expect(() => {
      const failCons = new RuneData(wrongDataC);
    }).toThrow();

    expect(() => {
      const failCons = new RuneData(wrongDataD);
    }).toThrow();
  });

  test("item input error set 2", () => {
    expect(() => {
      const failCons = new RuneData(wrongDataE, sampleEntity);
    }).toThrow();

    expect(() => {
      const failCons = new RuneData(wrongDataF, sampleEntity);
    }).toThrow();

    expect(() => {
      const failCons = new RuneData(wrongDataG, sampleEntity);
    }).toThrow();

    expect(() => {
      const failCons = new RuneData(wrongDataH, sampleEntity);
    }).toThrow();
  });

  test("item input error set 3", () => {
    expect(() => {
      const failCons = new RuneData(wrongDataI, sampleEntity);
    }).toThrow();

    expect(() => {
      const failCons = new RuneData(wrongDataJ, sampleEntity);
    }).toThrow();

    expect(() => {
      const failCons = new RuneData(wrongDataK, sampleEntity);
    }).toThrow();

    expect(() => {
      const notFailCons2 = new RuneData(wrongDataL, sampleEntity);
    }).toThrow();

    expect(() => {
      const failCons = new RuneData(wrongDataM, sampleEntity);
    }).toThrow();

    expect(() => {
      const failCons = new RuneData(wrongDataN, sampleEntity);
    }).toThrow();
  });

});

describe("Data Test set 1", () => {
  let sampDesc, entYesDec, entNoDec

  beforeEach(() => {

    sampDesc = createDescription();
    entYesDec = sampDesc.getRune(1);
    entNoDec = new Rune(emptyEnt);
  })

  afterEach(() => {

  })

  test("Simple Validate Test", () => {
    const dataYesDesc = new RuneData(goodData, entYesDec);

    expect(entNoDec).toBeTruthy();

    expect(()=> {
      let dataNoDesc = new RuneData(goodData, entNoDec);
    }).toThrow()

    expect(dataYesDesc).toBeTruthy();

    expect(dataYesDesc.isValid()).toBe(true);

  });

  test("Simple Path", () => {
    const rootSdj = new RuneData(goodData, entYesDec);
    const parentSdj = new RuneData(goodData, entYesDec, rootSdj);
    const dataSdj = new RuneData(goodDataA, entYesDec, parentSdj);

    expect(rootSdj.path).toBe("/" + goodData.stave);
    expect(rootSdj.depth).toBe(0);
    expect(parentSdj.path).toBe("/" + goodData.stave + "/" + goodData.stave);
    expect(parentSdj.depth).toBe(1);
    expect(dataSdj.path).toBe("/" + rootSdj.stave + "/" + parentSdj.stave + "/" + dataSdj.stave);
    expect(dataSdj.depth).toBe(2);

    expect(dataSdj[STORAGE_SNAPSHOT]()).toMatchObject(goodDataA);
    expect(parentSdj[STORAGE_SNAPSHOT]()).toMatchObject(goodData);
    expect(rootSdj[STORAGE_SNAPSHOT]()).toMatchObject(goodData);
  });

  test("rejected invalid field writes preserve a valid standalone record", () => {
    const record = new RuneData(goodData, entYesDec), before = record[STORAGE_SNAPSHOT]();
    expect(record.isValid()).toBe(true);
    const result = record.setKey("title", 42);
    expect(result.ok).toBe(false);
    expect(record[STORAGE_SNAPSHOT]()).toEqual(before);
    expect(record.isValid()).toBe(true);
  });
});

describe("Data Test set 2", () => {
  let sampDesc, entYesDec, entNoDec

  beforeEach(() => {

    sampDesc = createDescription();
    entYesDec = sampDesc.getRune(1);
    entNoDec = new Rune(emptyEnt);
  })

  test("rejects malformed record identities, metadata and child collections", () => {

    let dataNoDesc = new RuneData(goodData, entYesDec);
    expect(dataNoDesc).toBeTruthy();


    expect(()=> {
      let changed = {...goodData};
      changed.rune = 2.4;
      let dataNoDesc = new RuneData(changed, entYesDec);
    }).toThrow();

    expect(()=> {
      let changed = {...goodData};
      changed.rune = -2;
      let dataNoDesc = new RuneData(changed, entYesDec);
    }).toThrow();

    expect(()=> {
      let changed = {...goodData};
      changed.stave = -2;
      let dataNoDesc = new RuneData(changed, entYesDec);
    }).toThrow();

    expect(()=> {
      let changed = {...goodData};
      changed.rune = -2;
      let dataNoDesc = new RuneData(changed, entYesDec);
    }).toThrow();

    expect(()=> {
      let changed = {...goodData};
      changed.stave = "";
      let dataNoDesc = new RuneData(changed, entYesDec);
    }).toThrow();

    expect(()=> {
      let changed = {...goodData};
      changed.stave = "%^%$^";
      let dataNoDesc = new RuneData(changed, entYesDec);
    }).toThrow();

    expect(()=> {
      let changed = {...goodData};
      changed.stave = "241";
      let dataNoDesc = new RuneData(changed, entYesDec);
    }).toThrow();


    expect(()=> {
      let changed = {...goodData};
      changed.stave = "2415638";
      let dataNoDesc = new RuneData(changed, entYesDec);
    }).toThrow();

    expect(()=> {
      let changed = {...goodData};
      changed.stave = "adas%$g**()/fasdg";
      let dataNoDesc = new RuneData(changed, entYesDec);
    }).toThrow();

  });

  test("direct structural mutation properties are encapsulated and protected from bypass", () => {
    const desc = createDescription(),
      record = new RuneData(goodData, desc.getRune(1));
    expect(record).not.toHaveProperty("$addChild");
    expect(record.$addChild).toBeUndefined();
    expect(record).not.toHaveProperty("$depth");
    record.$depth = -100;
    expect(record.depth).toBe(0);
    expect(record.index).toBe(0);
    expect(() => { record.index = 99; }).toThrow(TypeError);
    expect(record.parent).toBeNull();
    expect(() => { record.parent = record; }).toThrow(TypeError);
    expect(record).not.toHaveProperty("$sdIndex");
    expect(record).not.toHaveProperty("$parentRef");
    expect(record).not.toHaveProperty("$sdChildren");
    expect(record).not.toHaveProperty("$assertChildIndex");
  });
});
