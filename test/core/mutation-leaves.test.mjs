// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {readFileSync} from "node:fs";
import {expect, test} from "vitest";
import ts from "typescript";
import {attachLazySnapshot} from "../../src/tree/mutation-snapshot.ts";
import {attachLazySnapshot as legacySnapshot} from "../../src/tree/mutations.ts";
import {nodeRestorers, restorationOwners} from "../../src/tree/restoration-state.ts";
import * as legacyRestoration from "../../src/tree/restoration.ts";

function runtimeImports(file) {
  const text = readFileSync(new URL(`../../src/${file}`, import.meta.url), "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  return source.statements.filter(ts.isImportDeclaration)
    .filter(node => !node.importClause?.isTypeOnly)
    .map(node => node.moduleSpecifier.text);
}

test("leaf bookkeeping modules have no runtime imports", () => {
  expect(runtimeImports("tree/restoration-state.ts")).toEqual([]);
  expect(runtimeImports("tree/mutation-snapshot.ts")).toEqual([]);
});

test("budget and observation bookkeeping do not import orchestration backedges", () => {
  expect(runtimeImports("io/processing-limits.ts")).not.toContain("../tree/restoration.js");
  expect(runtimeImports("tree/storage-commit.ts")).not.toContain("./restoration.js");
  expect(runtimeImports("tree/observation.ts")).not.toContain("./mutations.js");
});

test("existing internal imports retain the same helper and registry identities", () => {
  expect(legacySnapshot).toBe(attachLazySnapshot);
  expect(legacyRestoration.restorationOwners).toBe(restorationOwners);
  expect(legacyRestoration.nodeRestorers).toBe(nodeRestorers);
});

test("lazy snapshots compute once, recursively freeze values and do not evaluate accessors", () => {
  let computations = 0, accessorReads = 0;
  const snapshot = {rune: 1, stave: "record", value: {nested: [1, 2]}};
  Object.defineProperty(snapshot, "unread", {get() { accessorReads++; return {}; }});
  const plan = attachLazySnapshot({}, "after", () => { computations++; return snapshot; });
  expect(computations).toBe(0);
  expect(plan.after).toBe(snapshot);
  expect(plan.after).toBe(snapshot);
  expect(computations).toBe(1);
  expect(accessorReads).toBe(0);
  expect(Object.isFrozen(snapshot)).toBe(true);
  expect(Object.isFrozen(snapshot.value.nested)).toBe(true);
  expect(() => snapshot.value.nested.push(3)).toThrow(TypeError);
});
