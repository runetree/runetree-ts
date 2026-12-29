// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Regression tests for the November 2026 security review: hostile input must be refused before the
// library spends work proportional to it, caller objects must be detached after preflight, and
// subscriber failures must stay visible on hosts without reportError.

import {afterEach, describe, expect, test, vi} from "vitest";
import {RuneSet, RuneTree, RUNETREE_SCHEMA, RuneTreeErrorCode, createInfoJD, tryCreatePortableRuneTree, tryCreateRuneTree,
  tryParsePortableRuneTree} from "../../src/index.ts";
import {measureProcessing, preflightJsonText, resolveProcessingLimits} from "../../src/io/processing-limits.ts";

function file(value = "a", roots = 1) {
  return { $id: RUNETREE_SCHEMA, rtInfo: createInfoJD("hostile.rtj"),
    runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", rtInfo: createInfoJD("hostile"), fields: [{id: 2, key: "value", type: "str"}],
      runes: [{id: 1, name: "entry", fields: [2], parentIds: [0, 1], childIds: [1]}]},
    data: Array.from({length: roots}, (_, index) => ({rune: 1, stave: "root" + index, value}))};
}
const causeCodes = (error) => {
  const codes = [];
  for (let current = error; current; current = current.cause) {
    codes.push(current.code);
  }
  return codes;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("raw JSON text is bounded before JSON.parse", () => {
  test("deep nesting is refused without parsing", () => {
    const parse = vi.spyOn(JSON, "parse"), result = tryParsePortableRuneTree("[".repeat(5000) + "]".repeat(5000));
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.PROCESSING_LIMIT);
    expect(result.error.message).toMatch(/limit\.depth/);
    expect(parse).not.toHaveBeenCalled();
  });

  test("value counts beyond the document and RuneSet budgets are refused without parsing", () => {
    const parse = vi.spyOn(JSON, "parse"),
      result = tryParsePortableRuneTree("[" + "0,".repeat(100_020) + "0]", {limits: {maxValueNodes: 10}});
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.PROCESSING_LIMIT);
    expect(parse).not.toHaveBeenCalled();
  });

  test("brackets, commas, quotes and backslashes inside strings are not structure", () => {
    const text = JSON.stringify(file("[{,\"\\]}".repeat(3000)));
    expect(() => preflightJsonText(text, resolveProcessingLimits({maxDepth: 1, maxValueNodes: 100}))).not.toThrow();
    expect(tryParsePortableRuneTree(text).ok).toBe(true);
  });

  test("never refuses a document the measured traversal accepts", () => {
    const document = file("x", 50), text = JSON.stringify(document, null, 2),
      {nodes, depth} = measureProcessing(document, resolveProcessingLimits(), "document");
    expect(() => preflightJsonText(text, resolveProcessingLimits({maxValueNodes: nodes, maxDepth: depth}))).not.toThrow();
    // Text and object loading agree at and around the budget boundaries.
    for (const limits of [{maxValueNodes: nodes - 1}, {maxValueNodes: nodes}, {maxValueNodes: nodes + 100},
      {maxDepth: depth - 1}, {maxDepth: depth}]) {
      expect(tryParsePortableRuneTree(text, {limits}).ok).toBe(tryCreatePortableRuneTree(JSON.parse(text), {limits}).ok);
    }
  });
});

describe("traversal checks array length before enumerating keys", () => {
  test("an oversized array is refused without Reflect.ownKeys on it", () => {
    const big = new Array(5000).fill(0), ownKeys = vi.spyOn(Reflect, "ownKeys");
    expect(() => measureProcessing(big, resolveProcessingLimits({maxValueNodes: 10}), "value")).toThrow(/limit\.values/);
    expect(() => measureProcessing(big, resolveProcessingLimits({maxCollectionEntries: 10}), "value")).toThrow(/collection/);
    expect(ownKeys.mock.calls.some(([target]) => target === big)).toBe(false);
  });

  test("an oversized data array passed to the constructor is refused the same way", () => {
    const document = file(), ownKeys = vi.spyOn(Reflect, "ownKeys");
    document.data = new Array(20_000).fill(document.data[0]);
    expect(tryCreateRuneTree(document,{limits:{maxRecords:10000}}).ok).toBe(false);
    expect(ownKeys.mock.calls.some(([target]) => target === document.data)).toBe(false);
  });
});

describe("constructors detach caller input after preflight", () => {
  test("Proxy documents, records and RuneSets are refused", () => {
    const top = new Proxy(file(), {}), nested = file();
    nested.data[0] = new Proxy(nested.data[0], {});
    for (const input of [top, nested]) {
      const result = tryCreateRuneTree(input);
      expect(result.ok).toBe(false);
      expect(causeCodes(result.error)).toContain(RuneTreeErrorCode.DATA_STRUCTURE);
    }
    expect(() => new RuneSet(new Proxy(file().runeSet, {}))).toThrow();
  });

  test("a Proxy that changes values after being measured cannot inject them", () => {
    let reads = 0;
    const record = {rune: 1, stave: "root0", value: "a"},
      hostile = new Proxy(record, {getOwnPropertyDescriptor(target, key) {
        reads += 1;
        const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
        return key === "value" && reads > 3 ? {...descriptor, value: {__proto__: null, polluted: true}} : descriptor;
      }}),
      document = file();
    document.data = [hostile];
    expect(tryCreateRuneTree(document).ok).toBe(false);
  });

  test("ordinary input still builds, and later caller edits do not reach the tree", () => {
    const input = file("before"), tree = new RuneTree(input);
    input.data[0].value = "after";
    expect(tree.data[0].getKey("value").value).toBe("before");
    expect(new RuneSet(file().runeSet).rtInfo.name).toBe("hostile");
  });
});

describe("setKey validates the same value it stores", () => {
  const numbers = () => {
    const input = file();
    input.runeSet.fields = [{id: 2, key: "value", type: "ary-num"}];
    input.data[0].value = [1];
    return new RuneTree(input);
  };

  test("a Proxy that changes between reads cannot store an invalid value", () => {
    // Give the wrong type on each read in turn, so the result does not depend on how many copies setKey makes.
    for (let badRead = 1; badRead <= 8; badRead += 1) {
      const tree = numbers(), node = tree.data[0];
      let reads = 0;
      const hostile = new Proxy([5, 6], {get(target, key, receiver) {
          if (key !== "0") {
            return Reflect.get(target, key, receiver);
          }
          reads += 1;
          return reads === badRead ? "invalid" : 5;
        }}),
        result = node.setKey("value", hostile);
      expect(reads).toBeGreaterThan(0);
      expect(node.getKey("value").value).toEqual(result.ok ? [5, 6] : [1]);
      expect(node.isValid()).toBe(true);
      expect(tryParsePortableRuneTree(JSON.stringify(tree.toRTJ())).ok).toBe(true);
    }
  });

  test("a well-behaved Proxy is still accepted and detached", () => {
    const tree = numbers(), node = tree.data[0], target = [7, 8];
    expect(node.setKey("value", new Proxy(target, {})).ok).toBe(true);
    target[0] = 9;
    expect(node.getKey("value").value).toEqual([7, 8]);
  });
});

describe("subscriber failures stay visible", () => {
  test("hosts without reportError log to console.error and still commit", () => {
    const original = globalThis.reportError, logged = vi.spyOn(console, "error").mockImplementation(() => {});
    delete globalThis.reportError;
    try {
      const tree = new RuneTree(file()), failure = new Error("listener failed");
      tree.subscribe(() => {
        throw failure;
      });
      expect(tree.setNameLang("renamed.rtj").ok).toBe(true);
      expect(tree.rtInfo.name).toBe("renamed.rtj");
      expect(logged).toHaveBeenCalledWith(expect.stringMatching(/subscriber/), failure);
    } finally {
      if (original) {
        globalThis.reportError = original;
      }
    }
  });

  test("reportError and an explicit handler take precedence over the console", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {}), reported = vi.fn(), handled = vi.fn(),
      original = globalThis.reportError;
    globalThis.reportError = reported;
    try {
      const tree = new RuneTree(file());
      tree.subscribe(() => {
        throw new Error("one");
      });
      tree.setNameLang("first.rtj");
      expect(reported).toHaveBeenCalledTimes(1);
      tree.setObservationErrorHandler(handled);
      tree.setNameLang("second.rtj");
      expect(handled).toHaveBeenCalledTimes(1);
      expect(reported).toHaveBeenCalledTimes(1);
      expect(logged).not.toHaveBeenCalled();
    } finally {
      if (original) {
        globalThis.reportError = original;
      } else {
        delete globalThis.reportError;
      }
    }
  });
});
