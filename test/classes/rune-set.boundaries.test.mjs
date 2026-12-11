import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {assertJD} from "../../src/core/class-checks.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, describe, expect, test, vi} from "vitest";
import {RuneClass, RuneTreeErrorCode, RuneSet} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

afterEach(() => {
  vi.restoreAllMocks();

});
const createDescription = () => new RuneSet(structuredClone(fixture.runeSet));

describe("RuneSet public operations", () => {
  test("normalizes valid languages at construction and rejects runtime mutation", () => {
    const input = structuredClone(fixture.runeSet);
    input.lang = "FR";
    const description = new RuneSet(input);
    expect(description.lang).toBe("fr");
    expect(description[STORAGE_SNAPSHOT]().lang).toBe("fr");
    expect(() => { description.lang = "en"; }).toThrow(TypeError);
    expect(() => { description.name = "renamed_description"; }).toThrow(TypeError);
    const bad = structuredClone(fixture.runeSet);
    bad.lang = "en_US";
    expect(() => new RuneSet(bad)).toThrow(expect.objectContaining({code: RuneTreeErrorCode.INVALID_JD}));
  });

  test("resolves verified graph IDs while excluding system and missing references", () => {
    const description = createDescription();
    expect(description.getRune(1)).toBe(description.getRune("folder"));
    for (const id of [0, -1, 999]) expect(description.getRune(id)).toBeUndefined();
    expect(description.getRuneRefs([0, 1, 999])).toEqual([description.getRune(1)]);
    expect(description.getFieldRefs(["missing", "title"])).toEqual([description.getField(2)]);
  });

  test("delegates strict and boolean verification", () => {
    const description = createDescription();
    expect(description.isJD(fixture.runeSet.fields[0], RuneClass.FIELD)).toBe(true);
    expect(description.isJD({rune: -1, stave: "wrong"}, RuneClass.FIELD)).toBe(false);
    expect(() => description.assertJD({rune: -1, stave: "wrong"}, RuneClass.FIELD)).toThrow();
  });

  test("collects items through a three-level inheritance chain", () => {
    const input = structuredClone(fixture.runeSet);
    input.fields.push({id: 4, key: "active", type: "bool"});
    input.runes = [
      {id: 1, name: "base_entity", fields: [2]},
      {id: 2, name: "middle_entity", fields: [3], extendIds: [1]},
      {id: 3, name: "leaf_entity", fields: [4], extendIds: [2]}
    ];
    const description = new RuneSet(input);
    expect(description.getFieldsByRune(3).map(item => item.id)).toEqual([0, 1, 2, 3, 4]);
    expect(description.getRune(3).fieldRefs.title).toBe(description.getField(2));
    expect(description.getRune(3).fieldRefs.active).toBe(description.getField(4));
  });

  test("returns independent fallback properties for foreign entity definitions", () => {
    const description = createDescription();
    const foreign = {id: 999, name: "foreign_entity", props: {color: "blue"}};
    const exported = description.resolveRuneProps(foreign);
    expect(exported).toEqual(foreign.props);
    exported.color = "red";
    expect(foreign.props.color).toBe("blue");
    expect(description.resolveRuneProps(description.getRune(1))).toEqual({});
  });

  test("exports only local overrides of inherited entity properties", () => {
    const input = structuredClone(fixture.runeSet);
    input.runes = [
      {id: 1, name: "base_entity", fields: [2], props: {color: "blue", active: true}},
      {id: 2, name: "child_entity", extendIds: [1], props: {color: "red"}}
    ];
    const description = new RuneSet(input);
    expect(description.getRune(2).props).toEqual({color: "red", active: true});
    expect(description.resolveRuneProps(description.getRune(2))).toEqual({color: "red"});
    expect(description.getRune(2)[STORAGE_SNAPSHOT]().props).toEqual({color: "red"});
  });

  test("compares runtime and serialized descriptions in either argument position", () => {
    const description = createDescription(), exported = description[STORAGE_SNAPSHOT]();
    expect(RuneSet.isEqual(exported, description)).toBe(true);
    expect(RuneSet.isEqual(description, description)).toBe(true);
    exported.rtInfo.name = "different_description";
    expect(RuneSet.isEqual(exported, description)).toBe(false);
  });
});

describe("RuneSet validation boundaries", () => {




  test.each([
    ["invalid name", input => { input.rtInfo.name = "invalid name"; }, /runeset\.name\.key/],
    ["duplicate items", input => { input.fields.push({...input.fields[0]}); }, /runeset\.fields\.unique/],
    ["malformed graph", input => { input.runes = {}; }, /runeset\.runes\.array/],
    ["duplicate graph", input => { input.runes.push({...input.runes[0]}); }, /runeset\.runes\.unique/],
    ["invalid language", input => { input.lang = "en_US"; }, /runeset\.lang/]
  ])("rejects %s before construction", (_name, change, message) => {
    const input = structuredClone(fixture.runeSet);
    change(input);
    expect(() => RuneSet.assertJD(input)).toThrow(message);
  });

  test("normalizes a missing graph to an empty array", () => {
    const input = structuredClone(fixture.runeSet);
    delete input.runes;
    RuneSet.assertJD(input);
    expect(input.runes).toEqual([]);
  });


});
