// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {preparePrivateFieldMutation} from "../../src/tree/field-candidate.ts";
import {commitStorageMutation} from "../../src/tree/storage-commit.ts";
import {resultOk} from "../../src/util/error.ts";

const details = (extra = {}) => ({operation: "setNameLang", path: "/", changesData: true, metadata: [], ...extra});

test("private field plans omit before/after snapshots that were never supplied", () => {
  const plan = preparePrivateFieldMutation({}, details(), () => true, () => resultOk("applied"));
  expect(Object.hasOwn(plan, "before")).toBe(false);
  expect(Object.hasOwn(plan, "after")).toBe(false);
  expect(Object.isFrozen(plan)).toBe(true);
  expect(commitStorageMutation(plan)).toEqual(resultOk("applied"));
});

test("private field plans copy supplied record roots so the caller can keep mutating its own objects", () => {
  const before = {name: "before", lang: "en"}, after = {name: "after", lang: "fr"},
    plan = preparePrivateFieldMutation({}, details({before, after}), () => true, () => resultOk(true));
  expect(plan.before).toEqual(before);
  expect(plan.after).toEqual(after);
  expect(plan.before).not.toBe(before);
  expect(plan.after).not.toBe(after);
  after.name = "changed later";
  expect(plan.after.name).toBe("after");
});
