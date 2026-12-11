// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {tryParsePortableRuneTree, tryValidatePortableRuneTree, tryParseSchemaDocument} from "../../src/index.ts";
import fixture from "./minimal-document.fixture.json";

const readers = [tryParsePortableRuneTree, tryValidatePortableRuneTree, tryParseSchemaDocument];
const schemaText = () => JSON.stringify({...structuredClone(fixture), data: []});
function expectError(text, code, rule) {
  for (const read of readers) {
    for (const input of [text, new TextEncoder().encode(text)]) {
      const result = read(input);
      expect(result.ok).toBe(false);
      expect(result.error.code).toBe(code);
      expect(result.error.context.rule).toBe(rule);
    }
  }
}

test.each([
  '{"aa":1,"aa":2}',
  '{"aa":1,"\\u0061a":2}',
  '{"nested":{"aa":1,"aa":2}}'
])("duplicate members retain their public diagnostic: %s", text => {
  expectError(text, "duplicate_key", "json.duplicate-member");
});

test.each(["\uFEFF\uFEFF", " \uFEFF", "\n\t\uFEFF", "\uFEFF \r\n\uFEFF"])(
  "repeated or misplaced leading BOM %j has an encoding diagnostic", prefix => {
    expectError(prefix + schemaText(), "invalid_jd", "json.utf8");
  }
);

test.each(["{", '{"aa":1,}', '{"aa":1 "bb":2}'])("invalid grammar remains a syntax error: %s", text => {
  expectError(text, "json_conversion", "json.syntax");
});

test("malformed UTF-8 retains its encoding diagnostic", () => {
  for (const read of readers) {
    const result = read(new Uint8Array([0xc3, 0x28]));
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe("invalid_jd");
    expect(result.error.context.rule).toBe("json.utf8");
  }
});

test.each(["", "\uFEFF"])("zero or one leading BOM %j and BOMs in strings remain valid", prefix => {
  const doc = {...structuredClone(fixture), data: []};
  doc.rtInfo.name = "label\uFEFFkept";
  const text = prefix + JSON.stringify(doc);
  for (const read of readers) {
    for (const input of [text, new TextEncoder().encode(text)]) expect(read(input).ok).toBe(true);
  }
  const loaded = tryParsePortableRuneTree(text).unwrap();
  expect(loaded.toRTJ().rtInfo.name).toBe(doc.rtInfo.name);
});
