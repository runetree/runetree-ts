// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, describe, expect, test, vi} from "vitest";
import {createStubInfoJD, normDataJD, normEntityJD, copyInfoJD, normFieldJD, copyFieldsJD, normKeyProps, isBlankInfo, createInfoJD} from "../../src/util/immutables.ts";
import {UUID} from "../../src/util/std-funcs.ts";

beforeEach(() => {
  vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("metadata factories", () => {
  test.each([false, true])("createInfoJD creates timestamped metadata, compact=%s", (compact) => {
    const info = createInfoJD("sample", compact);
    expect(info).toMatchObject({name: "sample", created: Date.now(), modified: Date.now()});
    expect(compact ? UUID.isDataId(info.uniqId) : UUID.isId(info.uniqId)).toBe(true);
    expect(info.uniqId).not.toBe(UUID.GetEmpty(compact));
  });

  test("default metadata names are empty and blank sentinels are explicit", () => {
    expect(createInfoJD().name).toBe("");
    expect(createStubInfoJD()).toEqual({name: "", uniqId: UUID.GetEmpty(), created: Date.now(), modified: Date.now()});
    expect(createStubInfoJD("sample", true).uniqId).toBe(UUID.GetEmpty(true));
    expect(isBlankInfo(createStubInfoJD("sample"))).toBe(true);
    expect(isBlankInfo(createInfoJD("sample"))).toBe(false);
    expect(isBlankInfo({})).toBe(false);
  });

  test("isBlankInfo recognizes compressed blank metadata when requested", () => {
    expect(isBlankInfo(createStubInfoJD("sample", true), true)).toBe(true);
  });

  test("copyInfoJD copies metadata and excludes extra properties", () => {
    const input = {...createInfoJD("sample"), extra: "discard"}, result = copyInfoJD(input);
    expect(result).toEqual({name: input.name, uniqId: input.uniqId, created: input.created, modified: input.modified});
    result.name = "changed";
    expect(input.name).toBe("sample");
  });
});

describe("definition copies", () => {
  test("normItemJD preserves detached constraints, including falsy choices", () => {
    const input = {id: 2, key: "title", type: "str",
      constraint: {enum: [false, 0, ""], const: false, minLength: 0}},
      result = normFieldJD(input);
    expect(result).toEqual(input);
    result.constraint.enum.push("changed");
    result.constraint.const = true;
    expect(input.constraint).toEqual({enum: [false, 0, ""], const: false, minLength: 0});
    expect(normFieldJD({id: 2, key: "title", type: "str", constraint: {}}).constraint).toEqual({});
    expect(normFieldJD({id: 2, key: "title", type: "str"})).not.toHaveProperty("constraint");
  });
  test("normKeyProps preserves falsy primitives and removes non-primitive values", () => {
    expect(normKeyProps({text: "", number: 0, flag: false, nil: null, list: [], object: {}, missing: undefined}))
      .toEqual({text: "", number: 0, flag: false});
  });

  test("normEntityJD deduplicates relationships and copies properties independently", () => {
    const input = {id: 1, name: "entity", extendIds: [2, 2], parentIds: [0, 0], childIds: [3, 3],
      fields: [2, 2], props: {flag: false}, minCount: 1, maxCount: 1},
      result = normEntityJD(input);
    expect(result).toEqual({...input, extendIds: [2], parentIds: [0], childIds: [3], fields: [2]});
    result.childIds.push(4);
    result.props.flag = true;
    expect(input.childIds).toEqual([3, 3]);
    expect(input.props.flag).toBe(false);
    expect(normEntityJD({id: 1, name: "entity", childIds: []}))
      .toEqual({id: 1, name: "entity"});
  });

  test("normEntityJD preserves the entity's dataInfo setting", () => {
    expect(normEntityJD({id: 1, name: "entity", dataInfo: true})).toHaveProperty("dataInfo", true);
  });

  test("normItemJD copies supported fields and optional limiter", () => {
    const input = {id: 2, key: "title", type: "str", required: true, extra: 1};
    expect(normFieldJD(input)).toEqual({id: 2, key: "title", type: "str", required: true});
    expect(normFieldJD({id: 2, key: "title", type: "str"})).not.toHaveProperty("limiter");
  });
});

describe("data copies", () => {
  test("copyFieldsJD strips structural metadata and deep-copies field values", () => {
    const input = {rune: 1, stave: "root", rtInfo: createInfoJD("root"), branches: [],
      field: {list: [1]}, absent: undefined}, result = copyFieldsJD(input);
    expect(result).toEqual({rune: 1, stave: "root", field: {list: [1]}});
    result.field.list.push(2);
    expect(input.field.list).toEqual([1]);
  });

  test.each([false, 0, ""])("copyFieldsJD preserves the field value %j", (value) => {
    expect(copyFieldsJD({rune: 1, stave: "root", field: value})).toHaveProperty("field", value);
  });

  test("normDataJD recursively copies children, metadata, and ordinary fields", () => {
    const input = {rune: 1, stave: "root", rtInfo: createInfoJD("root"),
      branches: [{rune: 2, stave: "child", field: {list: [1]}}]}, result = normDataJD(input);
    expect(result).toEqual(input);
    result.branches[0].field.list.push(2);
    result.rtInfo.name = "changed";
    expect(input.branches[0].field.list).toEqual([1]);
    expect(input.rtInfo.name).toBe("root");
    expect(normDataJD({rune: 1, stave: "root"})).toEqual({rune: 1, stave: "root"});
  });
});
