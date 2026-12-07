import {finalizeRuneSetDefinitions} from "../../src/runeset/rune-set-normalization.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, expect, test, vi} from "vitest";
import {RuneTree} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

const definition = graph => {
  const value = {...structuredClone(fixture.runeSet), runes: graph};
  return value;
};
const graph = () => Array.from({length: 10}, (_, index) => ({id: index + 1, name: `entity_${index + 1}`}));

test("inheritance resolves higher-ID bases before derived entities without mutating definitions", () => {
  const entities = graph();
  entities[0].extendIds = [2];
  entities[1].extendIds = [10];
  entities[9].props = {editable: true};
  const input = definition(entities), before = structuredClone(input);
  const resolved = finalizeRuneSetDefinitions(structuredClone(input)).runes;
  expect(resolved[0].props).toEqual({editable: true});
  expect(resolved[1].props).toEqual({editable: true});
  expect(input).toEqual(before);
});

test.each([[[2, 10]], [[10, 2]]])("numeric base precedence and local overrides ignore written order %j", ids => {
  const entities = graph();
  entities[0].extendIds = ids;
  entities[1].props = {priority: "low", editable: true};
  entities[9].props = {priority: "high", editable: true};
  entities[0].props = {editable: false};
  const resolved = finalizeRuneSetDefinitions(definition(entities)).runes;
  expect(resolved[0].props).toEqual({priority: "high", editable: false});
});

test.each(["cycle", "missing"])("resolution rejects %s dependencies", kind => {
  const entities = graph();
  entities[0].extendIds = [kind === "missing" ? 11 : 2];
  if (kind === "cycle") entities[1].extendIds = [1];
  expect(() => finalizeRuneSetDefinitions(definition(entities)).runes).toThrow();
});
