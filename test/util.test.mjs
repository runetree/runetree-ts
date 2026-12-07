// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {getRegEx, createInfoJD, UUID, cloneJsonExact} from "../src/internal.ts";
import {describe, expect, test} from "vitest";


describe("Util Tests", () => {
  test("generator tests", () => {
    const newInfo = createInfoJD("temp");
    expect(newInfo).toMatchObject({
      name: "temp",
      uniqId: newInfo.uniqId,
      created: newInfo.created,
      modified: newInfo.modified
    })
    expect(createInfoJD("value")).toBeTruthy();
  });


  test('Valid UUIDs', () => {
    const uuidComp = UUID.GetCompact(),
      uuid = UUID.GetNew();

    expect(UUID.isDataId(UUID.GetEmpty(true))).toBe(true);
    expect(UUID.isId(UUID.GetEmpty())).toBe(true);

    expect(UUID.isDataId(uuidComp)).toBe(true);
    expect(UUID.isId(uuid)).toBe(true);

  });

  test("regEx Filename", () => {
    expect(getRegEx("rtjFileName").test(".hidden")).toBeFalsy();
    expect(getRegEx("rtjFileName").test(".*")).toBeFalsy();
    expect(getRegEx("rtjFileName").test("///")).toBeFalsy();
    expect(getRegEx("rtjFileName").test("[{}c.hid")).toBeFalsy();
    expect(getRegEx("rtjFileName").test("*/*")).toBeFalsy();
    expect(getRegEx("rtjFileName").test("543.*")).toBeFalsy();
    expect(getRegEx("rtjFileName").test("fgds./")).toBeFalsy();
    expect(getRegEx("rtjFileName").test("something.?")).toBeFalsy();

    expect(getRegEx("rtjFileName").test("something.json")).toBeTruthy();
    expect(getRegEx("rtjFileName").test("filesome.rtj")).toBeTruthy();
    expect(getRegEx("rtjFileName").test("sometest.txt")).toBeTruthy();
    // Windows compatibility: reserved device base names and dot/space edge bases are rejected.
    expect(getRegEx("rtjFileName").test("con.json")).toBeFalsy();
    expect(getRegEx("rtjFileName").test("Con.backup.json")).toBeFalsy();
    expect(getRegEx("rtjFileName").test("COM1.rtj")).toBeFalsy();
    expect(getRegEx("rtjFileName").test("lpt9.rtj")).toBeFalsy();
    expect(getRegEx("rtjFileName").test("..json")).toBeFalsy();
    expect(getRegEx("rtjFileName").test("name .json")).toBeFalsy();
    expect(getRegEx("rtjFileName").test(" name.json")).toBeFalsy();
    expect(getRegEx("rtjFileName").test("trailing..json")).toBeFalsy();
    expect(getRegEx("rtjFileName").test("console.json")).toBeTruthy();
    expect(getRegEx("rtjFileName").test("com.json")).toBeTruthy();
    expect(getRegEx("rtjFileName").test("contest.rtj")).toBeTruthy();

    expect(getRegEx("rtjFileName").test("some.name.ts")).toBeFalsy();
    expect(getRegEx("rtjFileName").test("something.a")).toBeFalsy();
    expect(getRegEx("rtjFileName").test("Comet.fdo")).toBeFalsy();
    expect(getRegEx("rtjFileName").test("1234123sodsfameth.asd")).toBeFalsy();
  })



  test("regEx Lang", () => {

    expect(getRegEx("lang").test(undefined)).toBeFalsy();
    expect(getRegEx("lang").test([])).toBeFalsy();
    expect(getRegEx("lang").test(32)).toBeFalsy();
    expect(getRegEx("lang").test({})).toBeFalsy();
    expect(getRegEx("lang").test("something.?")).toBeFalsy()
    expect(getRegEx("lang").test("asdfasdfa")).toBeFalsy(); // Language subtags have at most 8 letters.
    expect(getRegEx("lang").test("en_US")).toBeFalsy();
    expect(getRegEx("lang").test("i-klingon")).toBeFalsy(); // Grandfathered tags are not accepted.
    expect(getRegEx("lang").test("$$")).toBeFalsy()
    expect(getRegEx("lang").test("3_")).toBeFalsy();
    expect(getRegEx("lang").test("3-")).toBeFalsy();
    expect(getRegEx("lang").test("")).toBeFalsy()

    expect(getRegEx("lang").test("fr")).toBeTruthy();
    expect(getRegEx("lang").test("en")).toBeTruthy();
    expect(getRegEx("lang").test("eng")).toBeTruthy();
    expect(getRegEx("lang").test("es")).toBeTruthy();
    expect(getRegEx("lang").test("RT")).toBeTruthy();
    expect(getRegEx("lang").test("SOM")).toBeTruthy();
    expect(getRegEx("lang").test("ed")).toBeTruthy();
    expect(getRegEx("lang").test("dCs")).toBeTruthy();
    for (const tag of ["en-US", "zh-Hant-TW", "es-419", "de-CH-1901", "sr-Latn-RS", "x-private", "en-a-bbb-x-a-ccc"]) {
      expect(getRegEx("lang").test(tag)).toBeTruthy();
    }


  })

  test("cloneJD", () => {
    const test = "test";

    expect(cloneJsonExact("lang")).toStrictEqual("lang");
    expect(cloneJsonExact(false)).toStrictEqual(false);
    expect(cloneJsonExact(1)).toStrictEqual(1);
    expect(cloneJsonExact({})).toStrictEqual({});
    expect(cloneJsonExact([])).toStrictEqual([]);
    expect(cloneJsonExact(null)).toStrictEqual(null);
    expect(() => {
      cloneJsonExact(undefined);
    }).toThrow();

    class BobClass {
      value = "blue"
    }

    var tempObj = {
      valueA: new BobClass(),
      aSet: new Set(),
      bDate: new Date(0),
      cMap: new Map()
    }

    expect(cloneJsonExact({1: false})).toStrictEqual({1: false});
    expect(cloneJsonExact({false: true})).toStrictEqual({false: true});
    expect(cloneJsonExact({false: null})).toStrictEqual({false: null}); // Note this case

    expect(() => {
      const value = cloneJsonExact({false: undefined});
    }).toThrow();

    expect(() => {
      const value = cloneJsonExact(tempObj);
    }).toThrow();

    expect(() => {
      const value = cloneJsonExact([() => {}]);
    }).toThrow();

    expect(() => {
      const value = cloneJsonExact([new Map()]);
    }).toThrow();

    expect(() => {
      const value = cloneJsonExact([new Set()]);
    }).toThrow();

    expect(() => {
      const value = cloneJsonExact([new Date()]);
    }).toThrow();

    expect(() => {
      const value = cloneJsonExact([new Uint8Array()]);
    }).toThrow();

    expect(cloneJsonExact([{}, {}, {}])).toStrictEqual([{}, {}, {}]);

  });
});
