// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, describe, expect, test, vi} from "vitest";
import {UUID, cloneJson, freezeRuneSet, getFromCoreArray, findIndexByKey} from "../../src/util/std-funcs.ts";
import {RuneTree} from "../../src/internal.ts";
import testA from "../json/rtj/test-file-a.json";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("core record lookups", () => {
  const records = [{id: 8, name: "first"}, {id: 8, name: "second"}, {id: 3, name: "third"}];

  test("findIndexByKey returns the array position, independent of entity ID", () => {
    expect(findIndexByKey("first", records)).toBe(0);
    expect(findIndexByKey("second", records)).toBe(1);
    expect(findIndexByKey("missing", records)).toBeUndefined();
    expect(findIndexByKey("first", [])).toBeUndefined();
  });

  test("getFromCoreArray handles index zero, names, missing keys, and sparse arrays", () => {
    expect(getFromCoreArray(0, records)).toBe(records[0]);
    expect(getFromCoreArray("first", records)).toBe(records[0]);
    expect(getFromCoreArray("second", records)).toBe(records[1]);
    expect(getFromCoreArray("missing", records)).toBeUndefined();
    expect(getFromCoreArray(-1, records)).toBeUndefined();
    expect(getFromCoreArray(99, records)).toBeUndefined();
    expect(getFromCoreArray(0, [])).toBeUndefined();
    expect(getFromCoreArray("third", [undefined, records[2]])).toBe(records[2]);
  });
});

describe("UUID", () => {
  test("generates UUIDv4 and its compact encoding using native Web Crypto", () => {
    const random = vi.spyOn(globalThis.crypto, "randomUUID").mockReturnValue("919108f7-52d1-4320-9bac-f847db4148a8");
    expect(UUID.GetNew()).toBe("919108f7-52d1-4320-9bac-f847db4148a8");
    expect(UUID.GetCompact()).toBe("kZEI91LRQyCbrPhH20FIqA");
    expect(random).toHaveBeenCalledTimes(2);
  });

  test("fallback sets version and variant bits even with zero random bytes", () => {
    vi.stubGlobal("crypto", {getRandomValues: buffer => buffer.fill(0)});
    try {
      expect(UUID.GetNew()).toBe("00000000-0000-4000-8000-000000000000");
      expect(UUID.GetCompact()).toBe("AAAAAAAAQACAAAAAAAAAAA");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("compact encoding retains every bit and matches independent Base64url encoding", () => {
    for (let index = 0; index < 32; index += 1) {
      const full = UUID.GetNew(), compact = UUID.toCompact(full);
      expect(full).toHaveLength(36);
      expect(compact).toHaveLength(22);
      expect(compact).toBe(Buffer.from(full.replaceAll("-", ""), "hex").toString("base64url"));
      expect(UUID.fromCompact(compact)).toBe(full);
    }
    expect(UUID.toCompact("919108F7-52D1-4320-9BAC-F847DB4148A8")).toBe("kZEI91LRQyCbrPhH20FIqA");
    expect(UUID.fromCompact(UUID.GetEmpty(true))).toBe(UUID.GetEmpty());
    expect(UUID.toCompact(UUID.GetEmpty())).toBe(UUID.GetEmpty(true));
  });

  test("rejects other UUID versions, wrong variants, legacy formats, and noncanonical compact values", () => {
    for (const invalid of [
      "919108f7-52d1-3320-9bac-f847db4148a8", "919108f7-52d1-4320-7bac-f847db4148a8",
      "3rh28R-Qlbx4-i6Xy-gqB03MA", "919108f7-52d1-4320-9bac-f847db4148a8\n"
    ]) {
      expect(UUID.isId(invalid)).toBe(false);
      expect(() => UUID.toCompact(invalid)).toThrow();
    }
    const wrongVersion = Buffer.from("919108f752d133209bacf847db4148a8", "hex").toString("base64url");
    for (const invalid of [wrongVersion, "aaaaa-bbbb", "kZEI91LRQyCbrPhH20FIqB", "kZEI91LRQyCbrPhH20FIqA==", "kZEI91LRQyCbrPhH20FIqA\n"]) {
      expect(UUID.isDataId(invalid)).toBe(false);
      expect(() => UUID.fromCompact(invalid)).toThrow();
    }
  });

  test("validates each identifier format and its blank sentinel", () => {
    expect(UUID.isId(UUID.GetNew())).toBe(true);
    expect(UUID.isDataId(UUID.GetCompact())).toBe(true);
    expect(UUID.isId(UUID.GetEmpty())).toBe(true);
    expect(UUID.isDataId(UUID.GetEmpty(true))).toBe(true);
    expect(UUID.isId(UUID.GetEmpty(true))).toBe(false);
    expect(UUID.isDataId(UUID.GetEmpty())).toBe(false);
    for (const value of ["", "not-an-id", 0, null, undefined]) {
      expect(UUID.isId(value)).toBe(false);
      expect(UUID.isDataId(value)).toBe(false);
    }
  });
});

describe("freezing", () => {
  test("freezeRuneSet protects just the description for performance", () => {
    const attachment = {}, entity = {fields: [2], parentIds: [0], childIds: [2], extendIds: [3], props: {flag: true}},
      description = {rtInfo: {name: "sample"}, fields: [entity], lang: "en", attachment};
    freezeRuneSet(description);
    expect(Object.isFrozen(description)).toBe(true)
    expect(() => {
      delete description.attachment;
    }).toThrow(TypeError);
    expect(() => {
      delete description.fields;
    }).toThrow(TypeError);
    expect(() => {
      delete description.fields;
    }).toThrow(TypeError);
    expect(() => {
      delete description.rtInfo;
    }).toThrow(TypeError);
    expect(() => {
      description.fields = [];
    }).toThrow(TypeError);
    expect(() => {
      description.fields = [];
    }).toThrow(TypeError);
/*    expect(() => {
      description.items = [];
    }).toThrow(TypeError);*/

    const initial = new RuneTree(testA),
        intDesc = initial.runeSet;

    const numItems = intDesc.fields.length;
    intDesc.fields.push({});
    expect(intDesc.fields.length).toEqual(numItems);
    const numEnts2 = intDesc.fields.length;
    intDesc.fields.shift();
    expect(intDesc.fields.length).toEqual(numEnts2);
    const numEnts3= intDesc.fields.length;
    intDesc.fields.splice(0,2);
    expect(intDesc.fields.length).toEqual(numEnts3);
    const numEnts4= intDesc.fields.length;
    intDesc.fields.shift();
    expect(intDesc.fields.length).toEqual(numEnts4);
    // Internal items elements remain unchanged from external operations
    const numItems1 = intDesc.fields.length;
    intDesc.fields.push({});
    expect(intDesc.fields.length).toEqual(numItems1);
    const numItems2 = intDesc.fields.length;
    intDesc.fields.shift();
    expect(intDesc.fields.length).toEqual(numItems2);
    const numItems3= intDesc.fields.length;
    intDesc.fields.splice(0,2);
    expect(intDesc.fields.length).toEqual(numItems3);
    const numItems4= intDesc.fields.length;
    intDesc.fields.shift();
    expect(intDesc.fields.length).toEqual(numItems4);

    expect(Object.isFrozen(attachment)).toBe(false);
  });
});
