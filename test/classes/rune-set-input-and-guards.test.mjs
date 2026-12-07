// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from "vitest";
import {RuneSet, finalizeRuneSet, normalizeRuneSetInput} from "../../src/classes/rune-set.ts";
import {ownedRuneSetInput} from "../../src/runeset/rune-set-access.ts";
import {RUNE_SET_SCHEMA} from "../../src/core/statics.ts";
import {createInfoJD} from "../../src/util/immutables.ts";

const definition = () => ({
  $id: RUNE_SET_SCHEMA,
  rtInfo: createInfoJD("guard_set"),
  fields: [
    {id: 2, key: "title", type: "str"},
    {id: 3, key: "body", type: "str"},
  ],
  runes: [
    {id: 1, name: "entry", fields: [2], parentIds: [0]},
    {id: 2, name: "note", fields: [3], parentIds: [0], extendIds: [1]},
  ],
});

describe("normalizeRuneSetInput", () => {
  test("returns non-objects and objects without RuneSet sections unchanged", () => {
    const plain = {other: true};
    expect(normalizeRuneSetInput(null)).toBe(null);
    expect(normalizeRuneSetInput("text")).toBe("text");
    expect(normalizeRuneSetInput(plain)).toBe(plain);
  });

  test("stamps the schema id on metadata-only input without touching absent sections", () => {
    const rtInfo = createInfoJD("meta_only"), normalized = normalizeRuneSetInput({rtInfo});
    expect(normalized).toEqual({rtInfo, $id: RUNE_SET_SCHEMA});
    expect(Object.hasOwn(normalized, "fields")).toBe(false);
  });

  test("treats a non-array fields section as empty and still slots runes", () => {
    const normalized = normalizeRuneSetInput({fields: "not-a-list", runes: [{name: "solo"}]});
    expect(normalized.fields).toEqual([]);
    expect(normalized.runes.map((rune) => [rune.id, rune.name])).toEqual([[1, "solo"]]);
  });

  test("promotes a field name to its key and leaves unnamed fields out of symbolic lookup", () => {
    const normalized = normalizeRuneSetInput({
      fields: [{name: "title", type: "str"}, {type: "str"}],
      runes: [{name: "entry", fields: ["title", "unnamed"]}],
    });
    expect(normalized.fields[0].key).toBe("title");
    expect(Object.hasOwn(normalized.fields[0], "name")).toBe(false);
    expect(normalized.fields[0].id).toBe(2);
    expect(normalized.fields[1].id).toBe(3);
    expect(normalized.runes[0].fields).toEqual([2, "unnamed"]);
  });

  test("slots unnumbered runes in code-unit name order around fixed ids, using key when name is absent and keeping ties stable", () => {
    const normalized = normalizeRuneSetInput({
      fields: [],
      runes: [{name: "beta"}, {key: "alpha"}, {}, {}, {id: 2, name: "fixed"}],
    });
    const byName = normalized.runes.map((rune) => [rune.name ?? rune.key ?? "", rune.id]);
    expect(byName).toEqual([["beta", 5], ["alpha", 4], ["", 1], ["", 3], ["fixed", 2]]);
  });

  test("resolves known symbolic relations and keeps unknown names for later validation", () => {
    const normalized = normalizeRuneSetInput({
      fields: [],
      runes: [
        {id: 1, name: "entry", parents: ["root", "ghost"], branches: ["entry", "phantom", 2]},
        {id: 2, name: "child", extends: ["entry", "nobody", 7]},
      ],
    });
    const [entry, child] = normalized.runes;
    expect(entry.parentIds).toEqual([0, "ghost"]);
    expect(entry.childIds).toEqual([1, "phantom", 2]);
    expect(child.extendIds).toEqual([1, "nobody", 7]);
    expect(Object.hasOwn(entry, "parents")).toBe(false);
    expect(Object.hasOwn(entry, "branches")).toBe(false);
    expect(Object.hasOwn(child, "extends")).toBe(false);
  });
});

describe("editable RuneSet setters", () => {
  const rune = (id, name) => ({id, name, parentIds: [], childIds: [], extendIds: [], fields: []});

  test("runes setter rejects non-arrays, empty graphs, malformed entries, duplicates and a missing root", () => {
    const runeSet = new RuneSet(definition());
    expect(() => { runeSet.runes = "entry"; }).toThrow(/runeset\.runes\.not-array/);
    expect(() => { runeSet.runes = []; }).toThrow(/runeset\.runes\.empty/);
    expect(() => { runeSet.runes = [null]; }).toThrow(/runeset\.runes\.element/);
    expect(() => { runeSet.runes = [rune(0, "rtRootBase"), {id: "1", name: "bad"}]; }).toThrow(/runeset\.runes\.element/);
    expect(() => { runeSet.runes = [rune(0, "rtRootBase"), rune(0, "again")]; }).toThrow(/runeset\.runes\.duplicate-id/);
    expect(() => { runeSet.runes = [rune(0, "rtRootBase"), rune(1, "rtRootBase")]; }).toThrow(/runeset\.runes\.duplicate-name/);
    expect(() => { runeSet.runes = [rune(1, "entry")]; }).toThrow(/runeset\.runes\.root-missing/);
    expect(runeSet.runes.map((entry) => entry.name)).toEqual(["rtRootBase", "entry", "note"]);
  });

  test("fields setter rejects non-arrays, empty lists, malformed entries and duplicate ids or keys", () => {
    const runeSet = new RuneSet(definition());
    expect(() => { runeSet.fields = {}; }).toThrow(/runeset\.fields\.not-array/);
    expect(() => { runeSet.fields = []; }).toThrow(/runeset\.fields\.empty/);
    expect(() => { runeSet.fields = [undefined]; }).toThrow(/runeset\.fields\.element/);
    expect(() => { runeSet.fields = [{id: 2, key: 5}]; }).toThrow(/runeset\.fields\.element/);
    expect(() => { runeSet.fields = [{id: 2, key: "a"}, {id: 2, key: "b"}]; }).toThrow(/runeset\.fields\.duplicate-id/);
    expect(() => { runeSet.fields = [{id: 2, key: "a"}, {id: 3, key: "a"}]; }).toThrow(/runeset\.fields\.duplicate-key/);
    expect(runeSet.fields.map((field) => field.key).slice(-2)).toEqual(["title", "body"]);
  });
});

describe("RuneSet comparison and export", () => {
  test("isEqual accepts instances and definitions on either side", () => {
    const source = definition(), instance = new RuneSet(structuredClone(source)), changed = structuredClone(source);
    changed.fields[1].key = "text";
    expect(RuneSet.isEqual(instance, structuredClone(source))).toBe(true);
    expect(RuneSet.isEqual(structuredClone(source), instance)).toBe(true);
    expect(RuneSet.isEqual(structuredClone(source), structuredClone(source))).toBe(true);
    expect(RuneSet.isEqual(instance, changed)).toBe(false);
  });

  test("portable export keeps a non-default language and omits the default one", () => {
    expect(new RuneSet({...definition(), lang: "fr"}).toRTJ().lang).toBe("fr");
    expect(Object.hasOwn(new RuneSet(definition()).toRTJ(), "lang")).toBe(false);
  });
});

describe("owned definitions", () => {
  test("index lookups by name and cache effective fields once frozen", () => {
    const source = definition(),
      reference = finalizeRuneSet(new RuneSet(structuredClone(source))),
      owned = finalizeRuneSet(new RuneSet(structuredClone(source), ownedRuneSetInput));
    expect(Object.isFrozen(owned)).toBe(true);
    expect(owned.getRune("note")).toBe(owned.getRune(2));
    expect(owned.getRune("missing")).toBeUndefined();
    expect(owned.getField("title")).toBe(owned.getField(2));
    expect(owned.getField("missing")).toBeUndefined();

    const first = owned.getFieldsByRune("note"), second = owned.getFieldsByRune("note");
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(first.map((field) => field.key)).toEqual(reference.getFieldsByRune("note").map((field) => field.key));
    expect(owned.toRTJ()).toEqual(reference.toRTJ());
  });
});

describe("late construction guards", () => {
  // Earlier validation does not catch these; #buildRunesAndFields is the only check.
  const causeOf = (input) => {
    try {
      new RuneSet(input);
    } catch (error) {
      expect(error.message).toBe("[runetree] runeset.build");
      return error.cause;
    }
    throw new Error("accepted");
  };

  test("rejects a gap in field IDs and names the field", () => {
    const input = definition();
    input.fields[1].id = 4;
    input.runes[1].fields = [4];
    const cause = causeOf(input);
    expect(cause.code).toBe("invalid_jd");
    expect(cause.context.rule).toBe("runeset.fields.id-gap");
    expect(cause.context.args).toEqual({key: "body", id: 4, expected: 3});
    expect(cause.context.path).toEqual(["fields", "body", "id"]);
  });

  test.each([["field", "rtIdx"], ["field", "stave"], ["rune", "branches"]])("rejects a reserved %s name %s", (kind, name) => {
    const input = definition();
    if (kind === "field") {
      input.fields[0].key = name;
    } else {
      input.runes[0].name = name;
    }
    const cause = causeOf(input);
    expect(cause.code).toBe("invalid_jd");
    expect(cause.context.rule).toBe("runeset.name.reserved");
    expect(cause.context.args).toEqual({kind: kind === "field" ? "Field" : "Rune", key: name});
    expect(cause.context.path).toEqual([kind === "field" ? "fields" : "runes", name]);
  });
});
