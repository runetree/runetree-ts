// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Audit closure probes: passing probes CONFIRM that security sweep issues are closed.
import {INTERNAL_PARENT_REF, INTERNAL_ADD_CHILD, INTERNAL_DEPTH, INTERNAL_CHILD_INDEX, STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {expect, test, vi} from "vitest";
import {
  RuneTree, RuneData, RuneSet, RUNETREE_SCHEMA, createInfoJD, tryCreateRuneTree,
  tryCreatePortableRuneTree, tryParsePortableRuneTree, DEFAULT_PROCESSING_LIMITS,
  RuneTreeError, RuneTreeErrorCode, DATA_PATH_MAX
} from "../../src/internal.ts";
import {resolveStoredRuneSetRules as resolveRuneSetRules} from "../../src/runeset/resolved-rules.ts";
import {isStave} from "../../src/core/field-types.ts";
import {getRegEx} from "../../src/util/regex.ts";

function file(type = "str", value = "a") {
  return {
    $id: RUNETREE_SCHEMA,
    rtInfo: createInfoJD("security.rtj"),
    runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
      rtInfo: createInfoJD("security"),
      fields: [{id: 2, key: "value", type}],
      runes: [{id: 1, name: "entry", fields: [2], parentIds: [0, 1], childIds: [1]}]
    },
    data: [{rune: 1, stave: "root", value}]
  };
}

test("G1: direct structural helpers are encapsulated and not callable externally", () => {
  const doc = new RuneTree(file(), {limits: {maxRecords: 1, maxDepth: 1}}), root = doc.data[0];
  expect(root).not.toHaveProperty("$addChild");
  expect(root).not.toHaveProperty("$parentRef");
  expect(root).not.toHaveProperty("$depth");
  expect(root).not.toHaveProperty("$sdIndex");
  expect(root).not.toHaveProperty("$sdChildren");
  expect(root).not.toHaveProperty("$assertChildIndex");

  // Use the actual capabilities: missing/renamed symbols must fail rather than skip probes.
  const before = doc[STORAGE_SNAPSHOT](), symbols = Object.getOwnPropertySymbols(Object.getPrototypeOf(root));
  for (const symbol of [INTERNAL_PARENT_REF, INTERNAL_ADD_CHILD, INTERNAL_DEPTH, INTERNAL_CHILD_INDEX]) {
    expect(symbols).toContain(symbol);
  }
  const candidate = new RuneData({rune: 1, stave: "rogue", value: "b"}, root.runeDefinition);
  expect(() => { root[INTERNAL_PARENT_REF] = root; }).toThrow(/authority\.grant\.missing/);
  expect(() => root[INTERNAL_ADD_CHILD](candidate)).toThrow(/authority\.grant\.missing/);
  expect(() => { root[INTERNAL_DEPTH] = 5; }).toThrow(/authority\.grant\.missing/);
  expect(() => { root[INTERNAL_CHILD_INDEX] = 5; }).toThrow(/authority\.grant\.missing/);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test("G2: standalone constructor rejects collection exceeding processing limits", () => {
  const input = file("ary-num", Array(DEFAULT_PROCESSING_LIMITS.maxCollectionEntries + 1).fill(0));
  expect(tryCreateRuneTree(input).ok).toBe(false);
  const desc = new RuneSet(input.runeSet);
  expect(() => new RuneData(input.data[0], desc.getRune(1))).toThrow();
});

test("G3: rule resolution and Description reject field getters before execution", () => {
  const input = file().runeSet, items = input.fields, getter = vi.fn(() => items);
  Object.defineProperty(input, "fields", {enumerable: true, get: getter});
  expect(() => new RuneSet(input)).toThrow();
  expect(getter).not.toHaveBeenCalled();
  expect(() => resolveRuneSetRules(input)).toThrow();
  expect(getter).not.toHaveBeenCalled();
});

test("G4: standalone RuneSet is read-only after construction and detaches array getters", () => {
  const desc = new RuneSet(file().runeSet), originalLen = desc.runes.length, graph = desc.runes;
  graph.length = 0;
  expect(desc.runes.length).toBe(originalLen);
  expect(() => { desc.runes = []; }).toThrow(TypeError);
  expect(() => { desc.fields = []; }).toThrow(TypeError);
  expect(() => { desc.name = "bad/name"; }).toThrow(TypeError);
  expect(() => { desc.lang = "fr"; }).toThrow(TypeError);
  expect(desc.name).not.toBe("bad/name");
});

test("G5: document addChild reads identity accessors only after record preflight", () => {
  const doc = new RuneTree(file()), getter = vi.fn(() => 1), child = {stave: "child", value: "b"};
  Object.defineProperty(child, "rune", {enumerable: true, get: getter});
  const before = doc[STORAGE_SNAPSHOT]();
  expect(doc.addBranch("/", child).ok).toBe(false);
  expect(getter).not.toHaveBeenCalled();
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test("G2: direct record constructor rejects field getters before execution", () => {
  const doc = new RuneTree(file()), getter = vi.fn(() => "a"), input = {rune: 1, stave: "child"};
  Object.defineProperty(input, "value", {enumerable: true, get: getter});
  expect(() => new RuneData(input, doc.data[0].runeDefinition)).toThrow();
  expect(getter).not.toHaveBeenCalled();
});

test("C1: metadata edit exceeding policy is refused atomically", () => {
  const doc = new RuneTree(file(), {limits: {maxStringCodeUnits: 128}}), before = doc[STORAGE_SNAPSHOT]();
  expect(doc.setNameLang("x".repeat(129) + ".rtj").ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test("C2: portable and ordinary ingestion reject prototype-sensitive keys and cycles", () => {
  for (const load of [tryCreateRuneTree, tryCreatePortableRuneTree]) {
    const input = file();
    Object.defineProperty(input.data[0], "__proto__", {enumerable: true, value: {polluted: true}});
    expect(load(input).ok).toBe(false);
    const cyclic = file();
    cyclic.data[0].branches = [cyclic.data[0]];
    expect(load(cyclic).ok).toBe(false);
  }
  expect({}.polluted).toBeUndefined();
});

test("C3: batch getter reentrancy is executable input; oversized outer edit still refuses", () => {
  const doc = new RuneTree(file(), {limits: {maxStringCodeUnits: 128}}), node = doc.data[0];
  const patch = {
    get value() {
      expect(node.setKey("value", "side effect").ok).toBe(true);
      return "x".repeat(129);
    }
  };
  expect(node.updateKeys(patch).ok).toBe(false);
  expect(node.getKey("value").value).toBe("side effect");
});

test("G6: lookup paths are capped before parsing and errors quote bounded excerpts", () => {
  const doc = new RuneTree(file(), {limits: {maxStringCodeUnits: 128}});
  expect(doc.getBranch("/root").ok).toBe(true);
  const capped = doc.getBranch("/" + "a".repeat(DATA_PATH_MAX));
  expect(capped.ok).toBe(false);
  expect(capped.error.code).toBe("processing_limit");
  const invalid = "\ud800".repeat(4096), result = new RuneTree(file()).setNameLang(invalid);
  expect(result.ok).toBe(false);
  expect(result.error.message).not.toContain(invalid);
  expect(result.error.message.length).toBeLessThan(250);
});

test("RuneTree.assertJD throws RuneTreeError with RuneTreeErrorCode.INVALID_JD when rtInfo is missing", () => {
  let caughtError = null;
  try {
    RuneTree.assertJD({ $id: RUNETREE_SCHEMA});
  } catch (err) {
    caughtError = err;
  }
  expect(caughtError).toBeInstanceOf(RuneTreeError);
  expect(caughtError.code).toBe(RuneTreeErrorCode.INVALID_JD);
  expect(caughtError.context.rule).toBe("doc.info.missing");
});

test("tryParsePortableRuneTree fast pre-check rejects oversized raw text", () => {
  const maxBytes = 100;
  const oversized = "a".repeat(maxBytes + 1);
  const result = tryParsePortableRuneTree(oversized, {maxBytes});
  expect(result.ok).toBe(false);
  expect(result.error.code).toBe("processing_limit");
  expect(result.error.message).toContain("limit.bytes");
});

test("anchored validation regexes are stateless across repeated test evaluations", () => {
  const sdKeyRegex = getRegEx("key");
  const validKey = "valid_key_name";
  expect(sdKeyRegex.test(validKey)).toBe(true);
  expect(sdKeyRegex.test(validKey)).toBe(true);
  expect(isStave(validKey)).toBe(true);
  expect(isStave(validKey)).toBe(true);
});

