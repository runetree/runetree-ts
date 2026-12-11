// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import {describe, expect, it} from "vitest";
import {readFileSync} from "node:fs";
import {errorsDoc, manifest} from "../../scripts/generate-error-rules.mjs";
import {RuneTreeErrorCode} from "../../src/util/error.ts";

const committed = JSON.parse(readFileSync(new URL("../../src/errors/error-rules.json", import.meta.url), "utf8"));

describe("error-rules.json manifest", () => {
  it("matches the rules raised in the source", () => {
    expect(committed).toEqual(manifest());
  });

  it("matches the generated docs/reference/errors.md", () => {
    const doc = readFileSync(new URL("../../docs/reference/errors.md", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    expect(doc).toBe(errorsDoc(committed.rules));
  });

  it("gives every rule a readable ID and a known code or plain error class", () => {
    const codes = new Set(Object.values(RuneTreeErrorCode));
    for (const [rule, entry] of Object.entries(committed.rules)) {
      expect(rule).toMatch(/^[a-z][a-z0-9-]*(?:\.[a-z0-9-]+)+$/);
      if (entry.class) expect(["Error", "TypeError"]).toContain(entry.class);
      else expect(codes.has(entry.code), rule).toBe(true);
      expect(new Set(entry.args).size).toBe(entry.args.length);
    }
  });

  it("is exported as a package subpath", () => {
    const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
    expect(pkg.exports["./error-rules.json"]).toBe("./dist/errors/error-rules.json");
  });
});

describe("error vocabulary", () => {
  const retired = /\b(?:descript(?:ion)?|item|entity|graph|graphzero|jix)\b/i;

  it("keeps retired terms out of rule IDs and argument names", () => {
    for (const [rule, entry] of Object.entries(committed.rules)) {
      expect(rule.split(/[.-]/).filter((part) => retired.test(part)), rule).toEqual([]);
      expect(entry.args.filter((name) => retired.test(name)), rule).toEqual([]);
    }
  });
});
