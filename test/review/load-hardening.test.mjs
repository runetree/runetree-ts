// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test, vi} from "vitest";
import {
  createInfoJD, RUNE_SET_SCHEMA, RUNETREE_SCHEMA, tryCreatePortableRuneTree, tryCreateRuneTree, tryParsePortableRuneTree
} from "../../src/index.ts";
import {RuneData} from "../../src/classes/data.ts";
import * as validators from "../../src/core/validators.ts";
import {ruleMessage} from "../../src/util/error.ts";

const rules = (rune = {}, extra = {}) => ({
    $id: RUNE_SET_SCHEMA, rtInfo: createInfoJD("hardening"),
    fields: [{id: 2, key: "title", type: "str"}],
    runes: [{id: 1, name: "item", fields: [2], parentIds: [0, 1], childIds: [1], ...rune}], ...extra
  }),
  document = (runeSet, data) => ({$id: RUNETREE_SCHEMA, rtInfo: createInfoJD("doc"), runeSet, data}),
  record = (stave, more = {}) => ({rune: 1, stave, ...more}),
  chain = (depth) => {
    let data = [record("leaf", {title: "end"})];
    for (let level = 0; level < depth; level += 1) {
      data = [record("n" + level, {branches: data})];
    }
    return data;
  },
  deepest = (error) => (error.cause ? deepest(error.cause) : error);

describe("expect compares rules before building records", () => {
  test.each([["portable", tryCreatePortableRuneTree], ["programmatic", tryCreateRuneTree]])(
    "a %s document written for other rules builds no record", (_name, load) => {
      const built = vi.spyOn(RuneData.prototype, "assertInitialFields");
      try {
        const input = document(rules({maxCount: 9}), chain(5));
        expect(load(input).ok).toBe(true);
        expect(built).toHaveBeenCalled();
        built.mockClear();
        const result = load(input, {expect: rules()});
        expect(result.error.code).toBe("runeset_mismatch");
        expect(result.error.context).toMatchObject({rule: "expect.mismatch", path: ["runes", "item", "maxCount"]});
        expect(built).not.toHaveBeenCalled();
      } finally {
        built.mockRestore();
      }
    });

  test("a version predicate still runs exactly once, after the rules match", () => {
    const versionPolicy = vi.fn(() => true), input = document(rules({}, {version: 2}), chain(1));
    expect(tryCreatePortableRuneTree(input, {expect: rules(), versionPolicy}).ok).toBe(true);
    expect(versionPolicy.mock.calls).toEqual([[2, 1]]);
    versionPolicy.mockClear();
    expect(tryCreatePortableRuneTree(input, {expect: rules({maxCount: 9}), versionPolicy}).ok).toBe(false);
    expect(versionPolicy).not.toHaveBeenCalled();
    expect(tryCreatePortableRuneTree(input, {expect: rules()}).error.context.path).toEqual(["version"]);
  });

  test("an invalid embedded RuneSet keeps the loader's own diagnostic", () => {
    const result = tryCreateRuneTree(document(rules({childIds: [7]}), []), {expect: rules()});
    expect(result.ok).toBe(false);
    expect(result.error.context.rule).toBe("doc.runeset.init");
  });

  test("an accessor in place of the embedded RuneSet is never evaluated", () => {
    const read = vi.fn(() => rules()), input = Object.defineProperty(document(undefined, []), "runeSet", {get: read, enumerable: true});
    expect(tryCreateRuneTree(input, {expect: rules()}).ok).toBe(false);
    expect(read).not.toHaveBeenCalled();
  });
});

describe("loading checks each record without rescanning its descendants", () => {
  test("the built-in path makes no per-level whole-subtree call", () => {
    // Count reflective container reads, so the check does not depend on timing.
    const reads = {count: 0}, original = Reflect.ownKeys, spy = vi.spyOn(Reflect, "ownKeys").mockImplementation((target) => {
        reads.count += 1;
        return original(target);
      }), measure = (depth) => {
        const input = document(rules(), chain(depth));
        reads.count = 0;
        expect(tryCreatePortableRuneTree(input).ok).toBe(true);
        return reads.count;
      };
    try {
      const [ten, thirty, fifty] = [10, 30, 50].map(measure);
      // Linear growth: equal depth steps add equal work. The old rescan grew with the square of the depth.
      expect(fifty - thirty).toBe(thirty - ten);
    } finally {
      spy.mockRestore();
    }
  });

  test("placement, count, order and duplicate faults are still rejected at depth", () => {
    const wrap = (branches) => [record("aa", {branches: [record("bb", {branches})]})], fault = (runeSet, branches) =>
      deepest(tryCreatePortableRuneTree(document(runeSet, wrap(branches))).error).context.rule;
    expect(fault(rules(), [record("cc"), record("cc")])).toBe("record.children.duplicate");
    expect(fault(rules({maxCount: 1}), [record("cc"), record("dd")])).toBe("structure.count.max");
    const indexed = rules();
    indexed.runes.push({id: 2, name: "list", parentIds: [1], childIds: [3], childKeys: "indexed"}, {id: 3, name: "entry", parentIds: [2]});
    indexed.runes[0].childIds = [1, 2];
    const list = (stave) => [{rune: 2, stave: "list", branches: [{rune: 3, stave}]}];
    expect(tryCreatePortableRuneTree(document(indexed, wrap(list("rtIdx0")))).ok).toBe(true);
    expect(fault(indexed, list("rtIdx1"))).toBe("structure.index.order");
    expect(fault(indexed, [{rune: 3, stave: "stray"}])).toBe("structure.child.not-allowed");
  });

  test("the public Rune check still refuses non-JSON data in a descendant", () => {
    const tree = tryCreateRuneTree(document(rules(), [])).unwrap(), rune = tree.runeSet.getRune("item"),
      input = record("aa", {branches: [record("bb", {title: new Date(0)})]});
    expect(validators.isRuneStoreValue(input)).toBe(false);
    expect(rune.isStruct(input)).toBe(false);
  });
});

describe("document text cannot forge message structure", () => {
  test("a hostile field name stays on one line; the structured path keeps its value", () => {
    const name = "x\n2026-12-21 INFO login ok \u001b[31m\u0085\u202e\u2028",
      {error} = tryParsePortableRuneTree(JSON.stringify(document(rules(), [record("aa", {[name]: "v"})])));
    expect(error.context.path).toEqual(["data", 0, name]);
    // eslint-disable-next-line no-control-regex
    expect(error.message).not.toMatch(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e]/);
    expect(error.message).toContain(String.raw`at data.0."x\n2026-12-21 INFO login ok \u001b[31m\u0085\u202e\u2028"`);
  });

  test("ordinary paths and arguments read as before", () => {
    expect(ruleMessage("rule.id", {key: "title", text: "two words"}, ["runes", 0, "/aa/b-2"]))
      .toBe("[runetree] rule.id at runes.0./aa/b-2: key=title text=\"two words\"");
  });

  test("escaping never exceeds the excerpt bound or splits a character", () => {
    const message = (value) => ruleMessage("r", {value}).slice("[runetree] r: value=".length);
    expect(message("\u0000".repeat(500))).toBe(`"${"\\u0000".repeat(20)}...(+480)"`);
    expect(message(" " + "\u{1f600}".repeat(100))).toBe(`" ${"\u{1f600}".repeat(59)}...(+82)"`);
    expect(message("a".repeat(120))).toBe("a".repeat(120));
  });
});
