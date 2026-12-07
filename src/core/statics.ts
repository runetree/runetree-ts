// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze} from "./aliases.js";
import type {RuneFieldJD, RuneJD} from "./interfaces.js";


// Core RuneSet boundaries, distinct from built-in value collection limits.
const runeIdSlots = 64,
  fieldIdSlots = 128;

export const RUNESET_LIMITS = freeze(<const>{
  runeIdSlots,
  fieldIdSlots,
  // The built-in rune and stave fields reserve IDs 0 and 1.
  maxFields: fieldIdSlots - 2,
  // The generated root Rune reserves ID 0.
  maxRunes: runeIdSlots - 1,
  maxBases: 8,
  maxInheritanceDepth: 8,
  maxProps: 32,
  maxPropStringLength: 256,
  maxEnumValues: 64,
  maxEnumStringLength: 64,
  maxConstStringLength: 256,
});

// Longest data-path argument accepted by path lookups: 128 levels (the maxDepth ceiling) of
// 65-character staves plus one separator each. Checked before any parsing.
export const DATA_PATH_MAX = 128 * 65;
export const RuneClass = <const>{
  DATA: "RuneData",
  RUNE: "Rune",
  RUNESET: "RuneSet",
  FIELD: "RuneField",
  RUNETREE: "RuneTree"
};

export declare type RuneClass = typeof RuneClass[keyof typeof RuneClass];

export const RuneFieldType = <const>{
  KEY: "stave", // no conflicts with key/id on DataJD
  ID: "rune", // no conflicts with key/id on DataJD
  NUMBER: "numb",
  BOOLEAN: "bool",
  STRING: "str",
  BOOLEAN_ARRAY: "ary-bool",
  NUMBER_ARRAY: "ary-num",
  DATE: "date",
  UUID: "uuid",
  UUID_V7: "uuid-v7",
  VEC2: "vec2",
  TIMESTAMP_MS: "timestamp-ms",
  INT32: "int32",
  SAFE_INT_ARRAY: "ary-safe-int",
  SAFE_INT_RECORD: "obj-safe-int",
  BASE64URL: "base64url",
  HEX: "hex",
  VEC3: "vec3",
  VEC4: "vec4",
  UINT32: "uint32",
  SAFE_INT: "safe-int",
  ENUM_INT: "enum-int",
  STRING_ARRAY: "ary-str",
  STRING_RECORD: "obj-str",
  BOOLEAN_RECORD: "obj-bool",
  NUMBER_RECORD: "obj-num"
};

export declare type RuneFieldType = typeof RuneFieldType[keyof typeof RuneFieldType];


export type ChildKeys = "named" | "indexed";

// Fixed Static Const Values
export const VERSION = "0.9.4-alpha.1",
  DEF_DESC = "def_desc",
  DEF_JSON = "runetree.rtj",
  RUNE_SET_SCHEMA = "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
  RUNETREE_SCHEMA: string[] = ["https://schemas.runetree.dev/rtj/v1/runetree-schema.json"],
  ROOT_RUNE_NAME = "rtRootBase",
  INDEXED_STAVE_PREFIX = "rtIdx",
  RESTRICT_WORDS = ["$id", INDEXED_STAVE_PREFIX, ROOT_RUNE_NAME],
  DATAJD_WORDS = ["stave", "rune", "branches", "rtInfo"],
  SYS_RESERVED = [...RESTRICT_WORDS, ...DATAJD_WORDS],
  GRAPH_ZERO: RuneJD = {
    id: 0,
    name: ROOT_RUNE_NAME,
    extendIds: [],
    parentIds: [-1],
    childIds: [],
    fields:[],
    minCount: 1,
    maxCount: 1,
    childKeys: "named"
  },
  BASE_FIELDS: RuneFieldJD[] = [
    {
      id: 0,
      key: "rune",
      required: true,
      type: "rune"
    },
    {
      id: 1,
      key: "stave",
      required: true,
      type: "stave"
    }
  ],
  MIN_NAME_CHAR = 4,
  TIMESTAMP_MS_MAX = 8640000000000000,
  // Names that are prototype-sensitive in JavaScript runtimes; reserved for every RuneTree key and stored member name.
  PROTOTYPE_NAMES: readonly string[] = ["__proto__", "constructor", "prototype"];
