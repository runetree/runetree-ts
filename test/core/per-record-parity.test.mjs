// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Per-record checks (IRune validateData / validateStruct) reject what record construction rejects for the
// record's own metadata and its direct children's staves, with the same rule IDs.

import {describe, expect, test} from "vitest";
import {createInfoJD, RUNE_SET_SCHEMA, RUNETREE_SCHEMA, RuneTreeErrorCode, tryCreateRuneSet, tryCreateRuneTree} from "../../src/internal.ts";

const definition = {
  $id: RUNE_SET_SCHEMA, rtInfo: createInfoJD("parityRunes"),
  fields: [{id: 2, key: "label", type: "str", required: true}],
  runes: [
    {id: 1, name: "item", parentIds: [2, 4], fields: [2]},
    {id: 2, name: "order", fields: [2], childIds: [1]},
    {id: 3, name: "meta", fields: [2], dataInfo: true},
    {id: 4, name: "queue", fields: [2], childIds: [1], childKeys: "indexed"}
  ]
};
const runeSet = () => tryCreateRuneSet(structuredClone(definition)).unwrap();
const newTree = () => tryCreateRuneTree({$id: RUNETREE_SCHEMA, rtInfo: createInfoJD("parityTree"), runeSet: structuredClone(definition)}).unwrap();

/** Innermost rule ID of an error chain (plain Error causes carry it in their message). */
const innermostRule = (error) => {
  let rule, at = error;
  while (at) {
    rule = at.context?.rule ?? /^\[runetree\] ([a-z0-9.-]+)/.exec(at.message)?.[1] ?? rule;
    at = at.cause;
  }
  return rule;
};

const insertRule = (record) => {
  const tree = newTree(), result = tree.addBranch("/", record);
  return result.ok ? undefined : innermostRule(result.error);
};

describe("child stave uniqueness", () => {
  const order = (branches) => ({rune: 2, stave: "order1", label: "x", ...(branches ? {branches} : {})});
  const item = (stave) => ({rune: 1, stave, label: "x"});

  test("validateStruct rejects duplicate sibling staves like construction does", () => {
    const record = order([item("one1"), item("two2"), item("one1")]), rune = runeSet().getRune("order");
    const result = rune.validateStruct(record);
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.INVALID_JD);
    expect(result.error.context.rule).toBe("record.children.duplicate");
    expect(result.error.context.args).toEqual({stave: "order1"});
    expect(insertRule(record)).toBe("record.children.duplicate");
    expect(rune.isStruct(record)).toBe(false);
    expect(() => rune.assertStruct(record)).toThrow(/record\.children\.duplicate/);
  });

  test("unique siblings, a single child and no children still pass", () => {
    const rune = runeSet().getRune("order");
    for (const branches of [[item("one1"), item("two2")], [item("one1")], [], undefined]) {
      expect(rune.validateStruct(order(branches)).ok).toBe(true);
    }
  });

  test("indexed children keep reporting index order for a repeated key", () => {
    const rune = runeSet().getRune("queue"),
      result = rune.validateStruct({rune: 4, stave: "queue1", label: "x", branches: [item("rtIdx0"), item("rtIdx0")]});
    expect(result.ok).toBe(false);
    expect(["record.children.duplicate", "structure.index.order"]).toContain(result.error.context.rule);
  });
});

describe("record metadata", () => {
  const meta = (extra) => ({rune: 3, stave: "meta1", label: "x", ...extra});

  test.each([
    ["absent", {}, undefined],
    ["compact, matching name", {rtInfo: createInfoJD("meta1", true)}, undefined],
    ["full (not compact) Info", {rtInfo: createInfoJD("meta1")}, "record.info.invalid"],
    ["name differs from the stave", {rtInfo: createInfoJD("other1", true)}, "record.info.stave-mismatch"],
    ["name is not a valid key", {rtInfo: {...createInfoJD("meta1", true), name: "1bad"}}, "record.info.name"],
    ["not an object", {rtInfo: "meta1"}, "record.info.invalid"]
  ])("validateData and construction agree: %s", (_label, extra, rule) => {
    const record = meta(extra), result = runeSet().getRune("meta").validateData(record);
    expect(result.ok ? undefined : innermostRule(result.error)).toBe(rule);
    expect(insertRule(record)).toBe(rule);
  });

  test("metadata on a Rune without dataInfo follows construction: valid passes, invalid fails", () => {
    const rune = runeSet().getRune("order");
    expect(rune.validateData({rune: 2, stave: "order1", label: "x", rtInfo: createInfoJD("order1", true)}).ok).toBe(true);
    expect(insertRule({rune: 2, stave: "order1", label: "x", rtInfo: createInfoJD("order1", true)})).toBeUndefined();
    const bad = {rune: 2, stave: "order1", label: "x", rtInfo: createInfoJD("other1", true)};
    expect(innermostRule(rune.validateData(bad).error)).toBe("record.info.stave-mismatch");
    expect(insertRule(bad)).toBe("record.info.stave-mismatch");
  });

  test("metadata is checked before fields, as in construction", () => {
    const record = {rune: 3, stave: "meta1", rtInfo: createInfoJD("other1", true)};
    expect(innermostRule(runeSet().getRune("meta").validateData(record).error)).toBe("record.info.stave-mismatch");
    expect(insertRule(record)).toBe("record.info.stave-mismatch");
  });
});

describe("record identity", () => {
  const insertChildRule = (child) => {
    const tree = newTree();
    tree.addBranch("/", {rune: "order", stave: "order1", label: "x"}).unwrap();
    const result = tree.addBranch("/order1", child);
    return result.ok ? undefined : innermostRule(result.error);
  };

  test.each(["a", "1bad", "rtIdx", "$id", "rtRootBase", "__proto__", "x".repeat(65)])(
    "validateData rejects the record stave %j like construction does", (stave) => {
      const record = {rune: 1, stave, label: "x"}, result = runeSet().getRune("item").validateData(record);
      expect(result.ok).toBe(false);
      expect(innermostRule(result.error)).toBe("definition.key.format");
      expect(insertChildRule(record)).toBe("definition.key.format");
    });

  test.each(["stave", "ok_key", "rtIdx0"])("validateData accepts the record stave %j", (stave) => {
    expect(runeSet().getRune("item").validateData({rune: 1, stave, label: "x"}).ok).toBe(true);
  });

  test("a child with an invalid stave fails when the walk reaches it, as in IRuneData.isValid()", () => {
    const rs = runeSet(), order = {rune: 2, stave: "order1", label: "x", branches: [{rune: 1, stave: "1bad", label: "x"}]};
    expect(rs.getRune("order").validateStruct(order).ok).toBe(true);
    expect(innermostRule(rs.getRune("item").validateData(order.branches[0]).error)).toBe("definition.key.format");
  });
});

test("records of a valid tree keep validating per node", () => {
  const tree = newTree();
  tree.addBranch("/", {rune: "order", stave: "order1", label: "x"}).unwrap();
  tree.addBranch("/order1", {rune: "item", stave: "one1", label: "a"}).unwrap();
  tree.addBranch("/order1", {rune: "item", stave: "two2", label: "b"}).unwrap();
  tree.addBranch("/", {rune: "meta", stave: "meta1", label: "m"}).unwrap();
  for (const root of tree.data) {
    const record = root.toRTJ(true);
    expect(root.runeDefinition.validateData(record).ok).toBe(true);
    expect(root.runeDefinition.validateStruct(record).ok).toBe(true);
    expect(root.isValid()).toBe(true);
  }
});
