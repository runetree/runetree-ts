// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, describe, expect, test} from "vitest";
import {RuneTree} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

describe("Rune data and relationship validation", () => {
  let description;

  beforeEach(() => {

    description = new RuneTree(structuredClone(fixture)).runeSet;
  });


  test("validates required fields in boolean and throwing modes", () => {
    const entity = description.getRune("folder"),
      valid = {rune: 1, stave: "folder1", title: "Folder"},
      invalid = {rune: 1, stave: "folder1"};
    expect(entity.isData(valid)).toBe(true);
    expect(entity.isData(invalid)).toBe(false);
    expect(() => entity.assertData(invalid)).toThrow(/title/);
  });

  test("requires articles to have a permitted page parent", () => {
    const article = description.getRune("article"),
      record = {rune: 3, stave: "article1", title: "Article"},
      page = {rune: 2, stave: "page1", title: "Page"},
      folder = {rune: 1, stave: "folder1", title: "Folder"};
    expect(article.isStruct(record, page)).toBe(true);
    expect(article.isStruct(record, undefined)).toBe(false);
    expect(article.isStruct(record, folder)).toBe(false);
    expect(() => article.assertStruct(record, folder)).toThrow();
  });

  test("exports independent relationship arrays and excludes system item IDs", () => {
    const entity = description.getRune("folder"),
      exported = entity[STORAGE_SNAPSHOT]();
    expect(exported).toEqual(fixture.runeSet.runes[0]);
    exported.childIds.push(999);
    exported.fields.push(999);
    expect(entity.childIds).not.toContain(999);
    expect(entity.fields).not.toContain(999);
    expect(JSON.parse(JSON.stringify(entity))).toEqual(entity.toRTJ());
  });
});
