// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import * as publicApi from "../src/index.ts";
import * as extendApi from "../src/extend.ts";

// The runtime export lists are a semver commitment. Change them deliberately and record
// the change in RELEASE.md.
test("public entry exports exactly the application API", () => {
  expect(Object.keys(publicApi).sort()).toEqual([
    "DEFAULT_PROCESSING_LIMITS", "DEFAULT_RAW_MAX_BYTES", "RAW_MAX_BYTES_CEILING", "PROCESSING_LIMIT_CEILINGS", "RUNESET_LIMITS", "RuneTreeErrorCode",
    "RUNETREE_SCHEMA", "RUNE_SET_SCHEMA", "RuneData", "RuneSet", "RuneTree", "RuneTreeDraft", "RuneTreeError",
    "RuneFieldType", "VERSION",
    "compileFieldConstraints", "createInfoJD", "defineRuneSet", "isInfo", "isLanguage", "isStave", "makeIndexedStave", "normalizeFieldType", "resultError", "resultOk",
    "exportSchemaDocument", "tryCreatePortableRuneTree", "tryCreateRuneSet", "tryCreateRuneTree",
    "tryExtractSchemaDocument", "tryInstantiateDataDocument", "tryLoadSchemaDocument",
    "tryParsePortableRuneTree", "tryParseSchemaDocument", "tryValidatePortableRuneTree", "typedRuneSet"
  ].sort());
});

test("extend entry exports exactly the extension API", () => {
  expect(Object.keys(extendApi).sort()).toEqual([
    "RuneMutation", "ROOT_RUNE_NAME", "Rune", "RuneField", "RuneTreeDraft", "INDEXED_STAVE_PREFIX",
    "assertRuneSetJD", "compareRuneSets", "isNativeData", "isNativeDefinition",
    "resolveRuneSetRules"
  ].sort());
});

test("entries share RuneTree class identities", () => {
  const field = new extendApi.RuneField({id: 2, key: "title", type: "str"});
  const set = new publicApi.RuneSet({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
    rtInfo: publicApi.createInfoJD("shared_classes"),
    fields: [field.toRTJ()],
    runes: [{id: 1, name: "entry", fields: [2]}]
  });
  expect(set.getField(2)).toBeInstanceOf(extendApi.RuneField);
  expect(set.getRune(1)).toBeInstanceOf(extendApi.Rune);
});
