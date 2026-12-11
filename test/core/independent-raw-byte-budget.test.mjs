// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {tryParsePortableRuneTree, tryValidatePortableRuneTree, tryParseSchemaDocument} from "../../src/index.ts";
import fixture from "./minimal-document.fixture.json";

const readers = [tryParsePortableRuneTree, tryValidatePortableRuneTree, tryParseSchemaDocument];
function input() {
  const doc = {...structuredClone(fixture), data: []};
  doc.rtInfo.name = "label\u0000\u0001é😀";
  doc.runeSet.runes[0].props = Object.fromEntries(Array.from({length: 10}, (_, i) => ["prop" + i, "é".repeat(256)]));
  return JSON.stringify(doc);
}

test.each(readers)("%s keeps the RuneSet and raw input budgets separate from document strings", read => {
  const text = input(), limits = {maxTotalStringCodeUnits: 200}, bytes = new TextEncoder().encode(text);
  expect(bytes.length).toBeGreaterThan(limits.maxTotalStringCodeUnits * 4);
  for (const raw of [text, bytes]) {
    const implicit = read(raw, {limits}), explicit = read(raw, {limits, maxBytes: bytes.length});
    expect(implicit.ok).toBe(true);
    expect(explicit.ok).toBe(true);
    const capped = read(raw, {limits, maxBytes: bytes.length - 1});
    expect(capped).toMatchObject({ok: false, error: {code: "processing_limit", context: {rule: "limit.bytes"}}});
  }
});

test.each(readers)("%s still enforces decoded string limits with the independent raw default", read => {
  const text = input();
  for (const raw of [text, new TextEncoder().encode(text)]) {
    const result = read(raw, {limits: {maxTotalStringCodeUnits: 1}});
    expect(result).toMatchObject({ok: false, error: {code: "processing_limit", context: {rule: "limit.totals"}}});
  }
});

test("the data loader still enforces stored field strings independently of raw bytes", () => {
  const doc = structuredClone(fixture);
  doc.data[0].title = "x".repeat(101);
  const text = JSON.stringify(doc);
  const accepted = tryParsePortableRuneTree(text, {limits: {maxTotalStringCodeUnits: 1000}});
  expect(accepted.ok).toBe(true);
  const rejected = tryParsePortableRuneTree(text, {limits: {maxStringCodeUnits: 100}});
  expect(rejected).toMatchObject({ok: false, error: {code: "processing_limit", context: {rule: "limit.string"}}});
});
