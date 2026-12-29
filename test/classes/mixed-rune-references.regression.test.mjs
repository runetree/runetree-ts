// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test, vi} from "vitest";
import {RuneData, RuneSet, RuneTree, RUNE_SET_SCHEMA, createInfoJD, tryParsePortableRuneTree} from "../../src/index.ts";

function rules(childKeys = "named") {
  return {
    $id: RUNE_SET_SCHEMA,
    rtInfo: createInfoJD("mixed_references"),
    fields: [{id: 2, key: "title", type: "str", required: true}],
    runes: [
      {id: 1, name: "folder", childIds: [2], childKeys},
      {id: 2, name: "section", parentIds: [1], childIds: [3]},
      {id: 3, name: "group", parentIds: [2], childIds: [4]},
      {id: 4, name: "entry", parentIds: [3], fields: [2]}
    ]
  };
}

function tree(childKeys) {
  const document = new RuneTree(rules(childKeys));
  document.addBranch("/", {rune: 1, stave: "home"}).unwrap();
  return document;
}

function branch([section, group, entry] = [2, 3, "entry"], stave = "section") {
  return {rune: section, stave, branches: [
    {rune: group, stave: "group", branches: [{rune: entry, stave: "leaf", title: "A leaf"}]}
  ]};
}

const references = [
  [2, "group", 4],
  [2, 3, "entry"],
  ["section", 3, "entry"],
  ["section", "group", "entry"],
  [2, 3, 4]
];

test.each(["named", "indexed"])("node adds match tree adds for mixed references under %s parents", childKeys => {
  for (const refs of references) {
    const viaNode = tree(childKeys), viaTree = new RuneTree(viaNode.toRTJ()),
      input = branch(refs, childKeys === "indexed" ? "rtIdxN" : "section"), before = structuredClone(input),
      parent = viaNode.getBranch("/home").unwrap(), added = parent.addBranch(input).unwrap();
    viaTree.addBranch("/home", input).unwrap();

    expect(added.toRTJ(true)).toEqual(branch([2, 3, 4], childKeys === "indexed" ? "rtIdx0" : "section"));
    expect(viaNode.toRTJ()).toEqual(viaTree.toRTJ());
    expect(added.parent).toBe(parent);
    expect(added.getBranch("group").unwrap().getBranch("leaf").unwrap().path).toBe(`${added.path}/group/leaf`);
    expect(input).toEqual(before);
    expect(tryParsePortableRuneTree(JSON.stringify(viaNode.toRTJ())).unwrap().toRTJ()).toEqual(viaNode.toRTJ());
  }
});

test.each(["detached", "standalone"])("%s nodes normalize mixed references through their own RuneSet", kind => {
  const document = tree(), before = document.toRTJ(),
    parent = kind === "detached" ? document.deleteBranch("/home").unwrap()
      : new RuneData({rune: 1, stave: "home"}, new RuneSet(rules()).getRune(1)),
    afterRemoval = document.toRTJ(), input = branch(), original = structuredClone(input),
    added = parent.addBranch(input).unwrap();

  expect(added.toRTJ(true)).toEqual(branch([2, 3, 4]));
  expect(added.parent).toBe(parent);
  expect(input).toEqual(original);
  expect(document.toRTJ()).toEqual(kind === "detached" ? afterRemoval : before);
});

test.each([{refs: [2, "missing", 4]}, {refs: [2, 3, "missing"]}])("unknown descendant Rune names reject atomically ($refs)", ({refs}) => {
  const document = tree(), parent = document.getBranch("/home").unwrap(), before = document.toRTJ(),
    listener = vi.fn(), input = branch(refs), original = structuredClone(input);
  document.subscribe(listener);

  const result = parent.addBranch(input);
  expect(result.ok).toBe(false);
  expect(result.error.code).toBe("missing_reference");
  expect(result.error.context.rule).toBe("rune.unknown");
  expect(document.toRTJ()).toEqual(before);
  expect(input).toEqual(original);
  expect(listener).not.toHaveBeenCalled();
});
