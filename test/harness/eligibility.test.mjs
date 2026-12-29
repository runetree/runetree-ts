// SPDX-FileCopyrightText: 2026 Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {createInfoJD, RUNE_SET_SCHEMA, RUNETREE_SCHEMA} from "../../src/index.ts";
import {actions, load} from "../qualification/actions.mjs";
import {auditEligibility} from "../qualification/examples/eligibility.mjs";

function input({maxCount = 1, children = false, fields = true} = {}) {
  return {
    $id: RUNETREE_SCHEMA, rtInfo: createInfoJD("eligibility.rtj"),
    runeSet: {
      $id: RUNE_SET_SCHEMA, rtInfo: createInfoJD("eligibility_set"),
      fields: fields ? [{id: 2, key: "flags", type: "obj-bool", constraint: {minProperties: 1}}] : [],
      runes: [
        {id: 1, name: "folder", maxCount, childIds: [2]},
        {id: 2, name: "entry", parentIds: [1], ...(fields ? {fields: [2]} : {}), maxCount: 1}
      ]
    },
    data: [{rune: 1, stave: "root", ...(children ? {branches: [{rune: 2, stave: "leaf"}]} : {})}]
  };
}

test.each([false, true])("independent audits prove full root capacity and absent field-edit targets (fields=%s)", fields => {
  auditEligibility(load(input({fields})), "synthetic");
});

test("independent audits cover empty documents without accepting unknown actions", () => {
  const source = input();
  source.data = [];
  const doc = load(source);
  auditEligibility(doc, "empty");
  expect(() => auditEligibility(doc, "unknown", [{name: "unknown", selectAll: () => []}]))
    .toThrow(/independent applicability audit/);
});

test.each(["clone root subtree and remove it", "clone child subtree and remove it", "field edit: document"])(
  "independent audit catches a selector hiding applicable targets: %s", name => {
    const doc = load(input({maxCount: 0, children: true}));
    if (name === "clone child subtree and remove it") {
      const source = input({children: true});
      source.runeSet.runes[1].maxCount = 2;
      expect(() => auditEligibility(load(source), "hidden", [{name, selectAll: () => []}])).toThrow();
    } else {
      expect(() => auditEligibility(doc, "hidden", [{name, selectAll: () => []}])).toThrow();
    }
  }
);

test.each(["set", "merge", "replace", "document"])(
  "absent optional boolean dictionaries get valid edits and reload through %s", mode => {
    const doc = load(input({children: true}));
    const action = actions.find(action => action.name === `field edit: ${mode}`);
    expect(action.selectionGaps(doc)).toEqual([]);
    const selected = action.selectAll(doc);
    expect(selected).toHaveLength(1);
    expect(selected[0].item.key).toBe("flags");
    expect(selected[0].value).toEqual({entry: true});
    action.run(doc, selected[0]);
    auditEligibility(doc, "edited");
  }
);

test("unresolved candidates remain audit failures", () => {
  const source = input({children: true});
  source.runeSet.fields[0] = {id: 2, key: "flags", type: "str", constraint: {minLength: 6, maxLength: 6}};
  source.data[0].branches[0].flags = "123456";
  expect(() => auditEligibility(load(source), "unresolved")).toThrow();
});
