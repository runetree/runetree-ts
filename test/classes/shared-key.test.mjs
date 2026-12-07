// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {expect, test} from "vitest";
import {RuneTree, Rune, RuneField} from "../../src/internal.ts";
import {isFieldKey, isStave, RuneDefaultTypes} from "../../src/core/field-types.ts";
import fixture from "../json/rtj/test-file-a.json";


test.each(["ab", "a1", "_1", "$a", "__", "abc", "a-b", "a".repeat(64)])(
  "item key %s supports field edits and document round trips", key => {
    const input = structuredClone(fixture);
    input.runeSet.fields.find(item => item.key === "title").key = key;
    for (const entity of input.runeSet.runes) entity.dataInfo = true;
    const renameField = node => {
      if (Object.hasOwn(node, "title")) { node[key] = node.title; delete node.title; }
      node.branches?.forEach(renameField);
    };
    input.data.forEach(renameField);
    expect(new RuneField({id: 2, key: key, type: "str"}).key).toBe(key);
    const doc = new RuneTree(input);
    const root = doc.getBranch("/home").value;
    expect(root.setKey(key, "Edited").ok).toBe(true);
    expect(root[STORAGE_SNAPSHOT]()[key]).toBe("Edited");
    const output = doc[STORAGE_SNAPSHOT]();

    expect(new RuneTree(output)[STORAGE_SNAPSHOT]()).toEqual(output);
  }
);

test.each(["", "a", "1a", "-a", "a-", "a b", "a/b", "a".repeat(65)])(
  "rejects invalid item key %s", key => {
    expect(isFieldKey(key)).toBe(false);
    expect(() => new RuneField({id: 2, key: key, type: "str"})).toThrow();
  }
);

test.each(["ab", "a1", "abc", "a".repeat(64)])("key %s also works as a Rune name and stave", key => {
  expect(isStave(key)).toBe(true);
  expect(RuneDefaultTypes.find(type => type.item === "stave").isValue(key)).toBe(true);
  expect(new Rune({...fixture.runeSet.runes[0], name: key}).name).toBe(key);
  const input = structuredClone(fixture);
  input.data[0].stave = key;
  const tree = new RuneTree(input);
  expect(tree.getBranch(`/${key}`).value.stave).toBe(key);
  expect(new RuneTree(tree.toRTJ()).getBranch(`/${key}`).value.stave).toBe(key);
});

test.each(["root", "_a1_", "a-b1", "a".repeat(64)])("accepts existing stave syntax for %s", key => {
  expect(isStave(key)).toBe(true);
});
