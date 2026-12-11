import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {assertJD} from "../../src/core/class-checks.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, describe, expect, test, vi} from "vitest";
import {RuneTreeErrorCode, ROOT_RUNE_NAME, RuneSet, Rune} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

afterEach(() => {
  vi.restoreAllMocks();

});
const definition = () => ({id: 1, name: "standalone", fields: [2]});
const createDescription = () => new RuneSet(structuredClone(fixture.runeSet));

describe("Rune standalone and binding behavior", () => {
  test("unbound entities expose empty references and cannot validate runtime data", () => {
    const entity = new Rune(definition());
    expect(entity.parentIds).toEqual([0]);
    expect(entity.fieldRefs).toEqual({});
    expect(entity.branchRefs).toEqual({});
    expect(entity.isData({rune: 1, stave: "home", title: "Home"})).toBe(false);
    expect(() => entity.assertStruct({rune: 1, stave: "home"}, undefined)).toThrow();
    expect(() => entity.runeSet).toThrow(expect.objectContaining({code: RuneTreeErrorCode.MISSING_REFERENCE}));
    expect("$refreshRefs" in entity).toBe(false);
    expect("$incrementalStructure" in entity).toBe(false);
    expect(entity.fieldRefs).toEqual({});
  });

  test("binding populates child and item references and refuses reassignment", () => {
    const description = createDescription();
    const entity = new Rune(structuredClone(fixture.runeSet.runes[0]));
    entity.runeSet = description;
    expect(entity.runeSet).toBe(description);
    expect(entity.branchRefs[2]).toBe(description.getRune(2));
    expect(entity.fieldRefs.title).toBe(description.getField(2));
    expect(() => { entity.runeSet = description; })
      .toThrow(expect.objectContaining({code: RuneTreeErrorCode.OPERATION_ILLEGAL}));
  });

  test.each([undefined, {unrelated: {}}, {}])("rejects an unusable description binding %j", description => {
    const entity = new Rune(definition());
    expect(() => { entity.runeSet = description; }).toThrow();
    expect(() => entity.runeSet).toThrow(expect.objectContaining({code: RuneTreeErrorCode.MISSING_REFERENCE}));
  });

  test("reports missing child references when binding a standalone definition", () => {
    const entity = new Rune({...definition(), childIds: [63]});
    expect(() => { entity.runeSet = createDescription(); }).toThrow(
      expect.objectContaining({code: RuneTreeErrorCode.MISSING_REFERENCE, context: expect.objectContaining({operation: "$refreshRefs"})})
    );
  });

  test("serializes optional fields and isolates exported arrays and properties", () => {
    const input = {...definition(), parentIds: [2], extendIds: [3], childIds: [4],
      props: {color: "blue", active: true, count: 2}, dataInfo: true, maxCount: 1};
    const entity = new Rune(input), exported = entity[STORAGE_SNAPSHOT]();
    expect(exported).toEqual(input);
    expect(entity.dataInfo).toBe(true);
    exported.extendIds.push(999);
    exported.props.color = "red";
    expect(entity.extendIds).toEqual([3]);
    expect(entity.props.color).toBe("blue");
    expect(JSON.parse(JSON.stringify(entity))).toEqual(entity.toRTJ());
  });

  test("omits default parents, system items, and disabled metadata in serialized definitions", () => {
    const entity = new Rune({id: 1, name: "standalone", fields: [], dataInfo: false});
    expect(entity.fields).toEqual([0, 1]);
    expect(entity.dataInfo).toBe(false);
    expect(entity[STORAGE_SNAPSHOT]()).toEqual({id: 1, name: "standalone"});
  });

  test("omits empty property overrides on bound entities", () => {
    const description = createDescription();
    const entity = new Rune({...definition(), props: {}});
    entity.runeSet = description;
    expect(entity[STORAGE_SNAPSHOT]()).not.toHaveProperty("props");
  });

  test("wraps cloning data loss with constructor context", () => {
    expect(() => new Rune({...definition(), dataInfo: undefined})).toThrow(
      expect.objectContaining({code: RuneTreeErrorCode.INVALID_JD,
        cause: expect.objectContaining({code: RuneTreeErrorCode.JSON_DATA_LOSS})})
    );
  });

  test("reserves graph zero for construction with a description", () => {
    const input = {id: 0, name: ROOT_RUNE_NAME, minCount: 1};
    expect(() => new Rune(input)).toThrow(expect.objectContaining({
      code: RuneTreeErrorCode.INVALID_JD, cause: expect.objectContaining({code: RuneTreeErrorCode.MISSING_REFERENCE})
    }));
    expect(new Rune(input, createDescription()).id).toBe(0);
  });
});

describe("Rune definition validation", () => {
  test.each([
    ["negative ID", {id: -1}, /definition\.id\.range/],
    ["reserved zero ID", {id: 0}, /rune\.id\.range/],
    ["nonobject properties", {props: "invalid"}, /rune\.props\.object/],
    ["reserved property key", {props: {branches: true}}, /rune\.prop\.key/],
    ["invalid property key", {props: {"bad key": true}}, /rune\.prop\.key/],
    ["nonprimitive property value", {props: {color: {value: "blue"}}}, /rune\.prop\.value/],
    ["missing indexed child type", {childKeys: "indexed"}, /rune\.indexed\.children/],
    ["nonboolean dataInfo", {dataInfo: "yes"}, /rune\.data-info\.type/],
    ["noninteger relationship", {parentIds: [1.5]}, /rune\.refs\.range: name=parentIds/],
    ["graph zero child", {childIds: [0]}, /rune\.child\.root/],
    ["graph zero extension", {extendIds: [0]}, /rune\.extend\.root/],
    ["self extension", {extendIds: [1]}, /rune\.extend\.self/]
  ])("rejects %s", (_name, patch, message) => {
    expect(() => Rune.assertJD({...definition(), ...patch})).toThrow(message);
  });

  test.each([{}, {fields: []}])("accepts and round-trips a shell definition %j", patch => {
    const input = {id: 1, name: "standalone", ...patch};
    expect(() => Rune.assertJD(input)).not.toThrow();
    const entity = new Rune(input), exported = entity[STORAGE_SNAPSHOT]();
    expect(entity.fields).toEqual([0, 1]);
    expect(exported).toEqual({id: 1, name: "standalone"});
    expect(new Rune(exported)[STORAGE_SNAPSHOT]()).toEqual(exported);
  });

  test("accepts a single indexed child type and boolean false properties", () => {
    const input = {...definition(), childKeys: "indexed", childIds: [2], props: {active: false}, dataInfo: false};
    expect(() => Rune.assertJD(input)).not.toThrow();
    expect(new Rune(input).childKeys).toBe("indexed");
  });
});
