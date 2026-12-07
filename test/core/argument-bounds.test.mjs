// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// G6 (pre-0.9.7 security review): operation arguments and diagnostics are bounded.
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterAll, beforeAll, expect, test, vi} from "vitest";
import {
  DATA_PATH_MAX, ERROR_EXCERPT_MAX, ERROR_MESSAGE_MAX, RuneTreeErrorCode, PROCESSING_LIMIT_CEILINGS, RUNETREE_SCHEMA,
  RuneTree, RuneTreeError, createInfoJD, excerpt
} from "../../src/internal.ts";

beforeAll(() => vi.useRealTimers());
afterAll(() => vi.useFakeTimers());

// One self-nesting entity; `depth` records chained root > k001 > k002 ...
function chain(depth, keyLength = 4) {
  const key = (i) => ("k" + String(i).padStart(3, "0")).padEnd(keyLength, "x");
  const root = {rune: 1, stave: key(0), value: "a"};
  let node = root;
  for (let i = 1; i < depth; i++) {
    const child = {rune: 1, stave: key(i), value: "a"};
    node.branches = [child];
    node = child;
  }
  return {
    $id: RUNETREE_SCHEMA[0], rtInfo: createInfoJD("bounds.rtj"),
    runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", rtInfo: createInfoJD("bounds"), fields: [{id: 2, key: "value", type: "str"}],
      runes: [{id: 1, name: "entry", fields: [2], parentIds: [0, 1], childIds: [1]}]},
    data: [root], keys: Array.from({length: depth}, (_, i) => key(i))
  };
}
function load(depth, keyLength) {
  const {keys, ...file} = chain(depth, keyLength);
  return {doc: new RuneTree(file, {limits: {maxDepth: Math.max(depth, 1)}}), keys};
}
const elapsed = (fn) => {
  const start = performance.now();
  const value = fn();
  return {value, ms: performance.now() - start};
};

test("the path cap admits the deepest legitimate path", () => {
  expect(DATA_PATH_MAX).toBeGreaterThanOrEqual(PROCESSING_LIMIT_CEILINGS.maxDepth * 65);
  const {doc, keys} = load(PROCESSING_LIMIT_CEILINGS.maxDepth, 64);
  const path = "/" + keys.join("/");
  expect(path.length).toBeLessThanOrEqual(DATA_PATH_MAX);
  expect(doc.getBranch(path).ok).toBe(true);
  expect(doc.getBranch("/" + keys.join(".")).value.stave).toBe(keys.at(-1));
});

test("path lookup requires a leading separator and nonempty key segments", () => {
  const {doc, keys} = load(3);
  const [a, b, c] = keys;
  for (const path of [`/${a}/${b}/${c}`, `.${a}.${b}.${c}`, `/${a}/${b}.${c}`]) {
    expect(doc.getBranch(path).value?.stave, path).toBe(c);
  }
  expect(doc.getBranch("/" + a).value.stave).toBe(a);
  for (const path of [`/${a}//${b}`, `/${a}/${b}/`, `/${a}/zzzz`, "zzzz", "//", "", a, `///${a}/${b}/${c}`, `./${a}/${b}/${c}`]) {
    const result = doc.getBranch(path);
    expect(result.ok, path).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.OPERATION_ILLEGAL);
  }
  expect(doc.getBranch(`/${a}/zzzz`).error.message).toContain(`path.key.missing: parent=${a} key=zzzz`);
});

test("oversized paths are refused before parsing, in bounded time", () => {
  const {doc, keys} = load(2);
  const over = "/".repeat(DATA_PATH_MAX) + keys[0];
  const capped = doc.getBranch(over);
  expect(capped.ok).toBe(false);
  expect(capped.error.code).toBe(RuneTreeErrorCode.PROCESSING_LIMIT);
  expect(capped.error.message.length).toBeLessThan(200);
  // Previously quadratic: 400,000 leading separators took about 11 s.
  const {value, ms} = elapsed(() => doc.getBranch("/".repeat(400_000) + keys[0]));
  expect(value.error.code).toBe(RuneTreeErrorCode.PROCESSING_LIMIT);
  expect(ms).toBeLessThan(250);
  const atCap = "/".repeat(DATA_PATH_MAX - keys[0].length) + keys[0];
  expect(doc.getBranch(atCap).error.code).toBe(RuneTreeErrorCode.OPERATION_ILLEGAL);
});

test("structural edits apply the same path cap", () => {
  const {doc, keys} = load(2);
  const before = doc[STORAGE_SNAPSHOT]();
  const long = "/".repeat(400_000) + keys.join("/");
  for (const result of [doc.reorderBranch(long, 0), doc.moveBranch(long, "/" + keys[0]), doc.renameBranch(long, "abcd"), doc.deleteBranch(long)]) {
    expect(result.ok).toBe(false);
    expect(result.error.message.length).toBeLessThan(ERROR_MESSAGE_MAX + 20);
  }
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test("document names are length-checked before pattern work and echoed only as excerpts", () => {
  const {doc} = load(1);
  const before = doc[STORAGE_SNAPSHOT]();
  const {keys: unusedKeys, ...file} = chain(1);
  const small = new RuneTree(file, {limits: {maxStringCodeUnits: 128}});
  expect(unusedKeys).toHaveLength(1);
  const tooLong = small.setNameLang("x".repeat(129) + ".rtj");
  expect(tooLong.ok).toBe(false);
  expect(tooLong.error.code).toBe(RuneTreeErrorCode.PROCESSING_LIMIT);

  const invalid = "\ud800".repeat(1_000_000);
  const result = doc.setNameLang(invalid);
  expect(result.ok).toBe(false);
  expect(result.error.code).toBe(RuneTreeErrorCode.INT_VALIDATOR);
  expect(result.error.message.length).toBeLessThan(ERROR_EXCERPT_MAX + 80);
  expect(result.error.context.path[0].length).toBeLessThanOrEqual(ERROR_EXCERPT_MAX + 16);
  expect(doc.setNameLang("").ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});

test("missing-child errors quote bounded excerpts", () => {
  const {doc, keys} = load(1);
  const longKey = "q".repeat(100_000);
  for (const result of [doc.getBranch("/" + longKey), doc.deleteBranch("/" + longKey), doc.data[0].getBranch(longKey), doc.data[0].deleteBranch(longKey)]) {
    expect(result.ok).toBe(false);
    expect(result.error.message.length).toBeLessThan(ERROR_EXCERPT_MAX * 3);
  }
  expect(doc.data[0].getBranch("zzzz").error.message).toContain("record.child.missing at ");
  expect(doc.data[0].getBranch("zzzz").error.context.args).toEqual({key: "zzzz"});
  expect(keys).toHaveLength(1);
});

test("excerpt and RuneTreeError bound diagnostics without splitting surrogate pairs", () => {
  expect(excerpt("short")).toBe("short");
  expect(excerpt("a".repeat(ERROR_EXCERPT_MAX))).toBe("a".repeat(ERROR_EXCERPT_MAX));
  expect(excerpt("a".repeat(ERROR_EXCERPT_MAX + 5))).toBe("a".repeat(ERROR_EXCERPT_MAX) + "...(+5)");
  const emoji = "a".repeat(ERROR_EXCERPT_MAX - 1) + "\u{1F600}" + "b";
  const cut = excerpt(emoji);
  expect(cut).toBe("a".repeat(ERROR_EXCERPT_MAX - 1) + "...(+3)");
  expect(excerpt(42)).toBe("42");
  expect(excerpt(Symbol("s"))).toBe("Symbol(s)");
  expect(excerpt({toString() { throw new Error("no"); }})).toBe("[unprintable]");

  const error = new RuneTreeError(RuneTreeErrorCode.OPERATION_FAILED, "m".repeat(50_000), {context: {path: ["p".repeat(5_000), 7]}});
  expect(error.message.length).toBeLessThan(ERROR_MESSAGE_MAX + 32);
  expect(error.context.path[0].length).toBeLessThanOrEqual(ERROR_EXCERPT_MAX + 16);
  expect(error.context.path[1]).toBe(7);
  expect(Object.isFrozen(error.context.path)).toBe(true);
});
