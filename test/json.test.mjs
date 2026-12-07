// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../src/core/internal.ts";
import {isInfo, createInfoJD, RuneTree, RuneTreeError} from "../src/internal.ts";
import {afterEach, beforeEach, describe, expect, test} from "vitest";
import sdjEmptyGoodJson from "./json/rtj-empty-good.json";
import emptyJson from "./json/empty.json";
import wrong0 from "./json/wrong/wrong-0.json";
import wrong1 from "./json/wrong/wrong-1.json";
import wrong2 from "./json/wrong/wrong-2.json";
import sdjAlmost from "./json/rtj-almost-0.json";

import testA from "./json/rtj/test-file-a.json";
import badTestA from "./json/rtj/test-bad-a.json";
import entityTestA from "./json/entity-test-a.json";
function blankDescriptionJD(name) {
  return { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", rtInfo: createInfoJD(name), runes: [], fields: [], version: 1, lang: "en"};
}

function blankJsonJD(name, runeSetName) {
  return { ...sdjEmptyGoodJson, rtInfo: createInfoJD(name), runeSet: blankDescriptionJD(runeSetName), data: []};
}

describe("RuneTree Init and Setup", () => {

  test("creates an empty RuneTree from a blank document", () => {
    const input = blankJsonJD("empty.rtj", "empty");
    expect(isInfo(input.rtInfo)).toBe(true);

    const tree = new RuneTree(input);
    expect(tree[STORAGE_SNAPSHOT]()).toMatchObject({
      rtInfo: {name: "empty.rtj"},
      data: [],
    });
  });

  test('emptyGoodJson === exportJsonJD ', () => {

    let sdjClass = new RuneTree(sdjEmptyGoodJson);
    expect(sdjEmptyGoodJson.$id).toBe(sdjClass[STORAGE_SNAPSHOT]().$id);
    // The document always exports its language; an input without one loads as "en".
    expect({...sdjEmptyGoodJson, lang: sdjEmptyGoodJson.lang ?? "en"}).toMatchObject(sdjClass[STORAGE_SNAPSHOT]());
  });

  test("blocks attempts to use bad json files", () => {
    let goodDesc = blankDescriptionJD("descName"),
      goodsdInfo = createInfoJD("jsonName"),
      goodJson = blankJsonJD("filename.json", "descName");

    expect(goodDesc.rtInfo.name).toBe(goodJson.runeSet.rtInfo.name);
    expect(goodsdInfo.name).toBe("jsonName");
    expect(goodJson.rtInfo.name).toBe("filename.json");

    expect(() => {
      let sdjClass = new RuneTree({});
    }).toThrow();
    expect(() => {
      let sdjClass = new RuneTree({ $id:"anythingelse", runeSet: goodDesc, rtInfo: goodsdInfo, data: []});
    }).toThrow();
    expect(() => {
      let sdjClass = new RuneTree({ $id:"https://schemas.runetree.dev/rtj/v1/runetree-schema.json", runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", }, rtInfo: goodsdInfo, data: []});
    }).toThrow();
    expect(() => {
      let sdjClass = new RuneTree({ $id:"https://schemas.runetree.dev/rtj/v1/runetree-schema.json", rtInfo: goodsdInfo, data: []});
    }).toThrow();
    expect(() => {
      let sdjClass = new RuneTree({ $id:"https://schemas.runetree.dev/rtj/v1/runetree-schema.json", runeSet: goodDesc, rtInfo: {}, data: []});
    }).not.toThrow();
    expect(() => {
      let sdjClass = new RuneTree({ $id:"https://schemas.runetree.dev/rtj/v1/runetree-schema.json", runeSet: goodDesc, data: []});
    }).not.toThrow();
    expect(() => {
      let sdjClassA = new RuneTree({ $id:"https://schemas.runetree.dev/rtj/v1/runetree-schema.json", runeSet: goodDesc, rtInfo: goodsdInfo, data: {}});
    }).toThrow();
    expect(() => {
      let sdjClassB = new RuneTree({ $id:"https://schemas.runetree.dev/rtj/v1/runetree-schema.json", runeSet: goodDesc, rtInfo: goodsdInfo, data: false});
    }).toThrow();
    expect(() => {
      let sdjClassD = new RuneTree({ $id:"https://schemas.runetree.dev/rtj/v1/runetree-schema.json", runeSet: goodDesc, rtInfo: goodsdInfo, data: -21});
    }).toThrow();
    expect(() => {
      let sdjClassE = new RuneTree({ $id:"https://schemas.runetree.dev/rtj/v1/runetree-schema.json", runeSet: goodDesc, rtInfo: goodsdInfo});
    }).not.toThrow(); // Programmatic construction may omit data; a display label needs no extension.
    expect(() => {
      let sdjClassC = new RuneTree({ $id:"https://schemas.runetree.dev/rtj/v1/runetree-schema.json", runeSet: goodDesc, rtInfo: goodsdInfo, data: null});
    }).toThrow();
  });

  test("Good files with unacceptable data", () => {
    let goodDesc = blankDescriptionJD("descName"),
        goodsdInfo = createInfoJD("jsonfile.json");

    class ClassObj {

    }

    expect(() => {
      let sdjClassA = new RuneTree({ $id:"https://schemas.runetree.dev/rtj/v1/runetree-schema.json", runeSet: goodDesc, rtInfo: goodsdInfo, data: {key: 1}});
    }).toThrow();

    expect(() => {
      let sdjClassB = new RuneTree({ $id:"https://schemas.runetree.dev/rtj/v1/runetree-schema.json", runeSet: goodDesc, rtInfo: goodsdInfo, data: {keya: 1, keyb: 3}});
    }).toThrow();

    expect(() => {
      let sdjClassC = new RuneTree({ $id:"https://schemas.runetree.dev/rtj/v1/runetree-schema.json", runeSet: goodDesc, rtInfo: goodsdInfo, data: () => {}});
    }).toThrow();

    expect(() => {
      let sdjClassD = new RuneTree({ $id:"https://schemas.runetree.dev/rtj/v1/runetree-schema.json", runeSet: goodDesc, rtInfo: goodsdInfo, data: new ClassObj() });
    }).toThrow();
  });

});

describe("import json testing", () => {
  test.each([
    ["empty", emptyJson],
    ["wrong-0", wrong0],
    ["wrong-1", wrong1],
    ["wrong-2", wrong2],
    ["almost valid", sdjAlmost],
    ["invalid record", badTestA],
  ])("rejects the %s fixture", (_name, input) => {
    expect(() => new RuneTree(input)).toThrow(RuneTreeError);
  });

  test("good empty and standard files", () => {
    const sdjClass = new RuneTree(sdjEmptyGoodJson);
    expect(sdjClass).toBeTruthy();

    const sdjClassA = new RuneTree(testA);
    expect(sdjClassA).toBeTruthy();

    const genOut = sdjClassA[STORAGE_SNAPSHOT]();
    const reGen = new RuneTree(genOut);

    expect(reGen[STORAGE_SNAPSHOT]()).toMatchObject(genOut);
  });

  test("Simple SdIndexed Table", () => {
    const sdjClass = new RuneTree(entityTestA);
    expect(sdjClass).toBeTruthy();
    expect(sdjClass.getBranch("/firstTable").value.getBranchStaves()).toEqual(["rtIdx0", "rtIdx1", "rtIdx2"]);

    const genOut = sdjClass[STORAGE_SNAPSHOT]();
    const reGen = new RuneTree(genOut);

    expect(reGen[STORAGE_SNAPSHOT]()).toMatchObject(genOut);
  });

});
