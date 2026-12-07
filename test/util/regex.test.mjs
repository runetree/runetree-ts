// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from "vitest";
import {getRegEx} from "../../src/util/regex.ts";

describe("named regular expressions", () => {
  test.each([
    ["key", "root", "1root"],
    ["rtjFileName", "sample.json", "folder/sample.json"],
    ["uuid", "34e5acc7-7d68-4285-807b-50c7b826c84e", "Rz7hxGIPT5mDtEawLcS3rQ"],
    ["uuidData", "Rz7hxGIPT5mDtEawLcS3rQ", "34e5acc7-7d68-4285-807b-50c7b826c84e"],
    ["lang", "en-US", "en_US"]
  ])("%s accepts valid input, rejects invalid input, and creates independent matchers", (name, valid, invalid) => {
    const first = getRegEx(name), second = getRegEx(name);
    expect(first).toBeInstanceOf(RegExp);
    expect(first).not.toBe(second);
    expect(first.test(valid)).toBe(true);
    expect(second.test(valid)).toBe(true);
    expect(getRegEx(name).test(invalid)).toBe(false);
    expect(getRegEx(name).test("")).toBe(false);
  });

  test.each(["rtj", "json", "txt"])("accepts the supported file extension %s", (extension) => {
    expect(getRegEx("rtjFileName").test(`sample.${extension}`)).toBe(true);
  });

  test("rejects unknown matcher names", () => {
    expect(() => getRegEx("missing")).toThrow(/internal\.regex\.missing/);
  });

  test("enforces length boundaries on keys and language codes", () => {
    expect(getRegEx("key").test("a")).toBe(false);
    expect(getRegEx("key").test("a1")).toBe(true);
    expect(getRegEx("key").test("a".repeat(64))).toBe(true);
    expect(getRegEx("key").test("a".repeat(65))).toBe(false);
    expect(getRegEx("lang").test("ENG")).toBe(true);
    expect(getRegEx("lang").test("e")).toBe(false);
    expect(getRegEx("lang").test("engl")).toBe(true); // BCP 47 allows 4-letter (reserved) language subtags.
    expect(getRegEx("lang").test("a".repeat(8))).toBe(true);
    expect(getRegEx("lang").test("a".repeat(9))).toBe(false);
  });

  test.each([
    ["key", "root\ninvalid key"],
    ["rtjFileName", "sample.json\ninvalid"], ["uuid", "34e5acc7-7d68-4285-807b-50c7b826c84e\ninvalid"],
    ["uuidData", "Rz7hxGIPT5mDtEawLcS3rQ\ninvalid"], ["lang", "en\ninvalid"]
  ])("%s rejects an otherwise valid line embedded in multiline input", (name, input) => {
    expect(getRegEx(name).test(input)).toBe(false);
  });
});
