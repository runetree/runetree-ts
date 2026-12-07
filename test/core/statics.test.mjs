// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {expect, test} from "vitest";
import * as constants from "../../src/core/statics.ts";
import {assertCoreSD} from "../../src/core/restrict.ts";
import {RuneDefaultTypes} from "../../src/core/field-types.ts";
import {RuneFieldType, RuneField, Rune} from "../../src/internal.ts";


test("base items and the graph root use distinct reserved identifiers", () => {
  expect(constants.BASE_FIELDS.map(item => item.id)).toEqual([0, 1]);
  expect(constants.BASE_FIELDS.map(item => item.key)).toEqual(["rune", "stave"]);
  for (const item of constants.BASE_FIELDS) {
    expect(assertCoreSD(item, "RuneField")).toBe(true);
    expect(item.required).toBe(true);
  }
  expect(constants.GRAPH_ZERO.id).toBe(0);
  expect(constants.GRAPH_ZERO.name).toBe(constants.ROOT_RUNE_NAME);
  expect(constants.SYS_RESERVED).toEqual([...constants.RESTRICT_WORDS, ...constants.DATAJD_WORDS]);
});

test("every public type has exactly one built-in validator", () => {
  expect(RuneDefaultTypes.map(entry => entry.item).sort()).toEqual(Object.values(constants.RuneFieldType).sort());
});

test("public constants expose the consolidated type and limiter codes", () => {
  expect(RuneFieldType).toEqual({
    KEY: "stave", ID: "rune", NUMBER: "numb", BOOLEAN: "bool", STRING: "str",
    BOOLEAN_ARRAY: "ary-bool", NUMBER_ARRAY: "ary-num", STRING_ARRAY: "ary-str",
    DATE:"date", UUID:"uuid", UUID_V7:"uuid-v7", VEC2:"vec2", TIMESTAMP_MS:"timestamp-ms", INT32:"int32", SAFE_INT_ARRAY:"ary-safe-int", SAFE_INT_RECORD:"obj-safe-int", BASE64URL:"base64url", HEX:"hex",
    VEC3: "vec3", VEC4: "vec4", UINT32: "uint32", SAFE_INT: "safe-int", ENUM_INT: "enum-int",
    STRING_RECORD: "obj-str", BOOLEAN_RECORD: "obj-bool", NUMBER_RECORD: "obj-num"
  });
  expect(RuneFieldType).not.toHaveProperty('INDEX');
  expect(Object.values(RuneFieldType)).not.toContain('sd-index');
  expect(constants).not.toHaveProperty('FORMAT_VERSION');
  expect(constants).not.toHaveProperty('RuneRule');
});

test("runtime definitions preserve presence and cardinality during serialization", () => {
  const itemInput = {id: 2, key: "title", type: RuneFieldType.STRING, required: true};
  const entityInput = {id: 1, name: "sample", fields: [2], minCount: 1};
  for (const [runtime, input] of [[new RuneField(itemInput), itemInput], [new Rune(entityInput), entityInput]]) {
    expect(runtime.id).toBe(input.id);
    const saved = runtime[STORAGE_SNAPSHOT]();
    expect(saved).toEqual(input);
    expect(saved).not.toHaveProperty("constraint");
    expect(JSON.parse(JSON.stringify(runtime))).toEqual(runtime.toRTJ());
  }
});
