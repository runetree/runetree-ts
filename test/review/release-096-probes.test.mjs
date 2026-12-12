// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test, vi} from "vitest";
import {createInfoJD, RuneTree, RUNE_SET_SCHEMA, RUNETREE_SCHEMA,
  tryLoadSchemaDocument, tryInstantiateDataDocument, tryCreatePortableRuneTree} from "../../src/index.ts";

function envelope() {
  return {$id: RUNETREE_SCHEMA, rtInfo: createInfoJD("review.rtj"),
    runeSet: {$id: RUNE_SET_SCHEMA, rtInfo: createInfoJD("review_schema"),
      fields: [{id: 2, key: "title", type: "str"}],
      runes: [{id: 1, name: "entry", fields: [2]}]}, data: []};
}

describe("0.9.6 release boundary regressions", () => {
  test("schema instantiation rejects accessors without evaluating them", () => {
    const document = envelope(), schema = tryLoadSchemaDocument(document).unwrap();
    let reads = 0;
    const data = [{rune: 1, stave: "entry", get title() { reads++; return "value"; }}];
    const direct = tryCreatePortableRuneTree({...document, data});
    expect(direct.ok).toBe(false);
    expect(reads).toBe(0);
    const result = tryInstantiateDataDocument(schema, data);
    expect(result.ok).toBe(false);
    expect(reads).toBe(0);
  });

  test("schema instantiation rejects symbol properties instead of dropping them", () => {
    const document = envelope(), schema = tryLoadSchemaDocument(document).unwrap();
    const data = [{rune: 1, stave: "entry", title: "value", [Symbol("extra")]: "lost"}];
    expect(tryCreatePortableRuneTree({...document, data}).ok).toBe(false);
    expect(tryInstantiateDataDocument(schema, data).ok).toBe(false);
  });

  test("schema instantiation refuses an over-budget candidate before any copy", () => {
    const schema = tryLoadSchemaDocument(envelope()).unwrap();
    const data = [{rune: 1, stave: "first"}, {rune: 1, stave: "second"}];
    const clone = vi.spyOn(globalThis, "structuredClone");
    try {
      const result = tryInstantiateDataDocument(schema, data, {limits: {maxRecords: 1}});
      expect(result.ok).toBe(false);
      expect(clone).not.toHaveBeenCalled();
    } finally { clone.mockRestore(); }
  });

  test("manage handles rejected async callbacks and rolls back their synchronous edits", async () => {
    vi.useRealTimers();
    const tree = new RuneTree(envelope());
    const before = tree.toRTJ();
    const result = tree.manage(async draft => {
      draft.addBranch("/", {rune: 1, stave: "entry"});
      await Promise.resolve();
      throw new Error("callback failed");
    });
    expect(result.ok).toBe(false);
    expect(result.error.context.rule).toBe("tree.manage.async");
    expect(tree.toRTJ()).toEqual(before);
    // Allow Node's unhandled-rejection turn to run; Vitest fails if the callback escapes.
    await new Promise(resolve => setImmediate(resolve));
  });

  test.each(["exact", "enforce"])("a shallow-frozen expect object uses current nested rules in %s mode", expectMode => {
    const document = envelope();
    document.data = [{rune: 1, stave: "entry"}];
    const expected = Object.freeze(structuredClone(document.runeSet));
    expect(tryCreatePortableRuneTree(document, {expect: expected, expectMode}).ok).toBe(true);
    expected.fields[0].required = true;
    expect(tryCreatePortableRuneTree(document, {expect: structuredClone(expected), expectMode}).ok).toBe(false);
    expect(tryCreatePortableRuneTree(document, {expect: expected, expectMode}).ok).toBe(false);
  });
});
