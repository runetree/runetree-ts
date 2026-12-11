// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterAll, expect, test} from "vitest";
import {createHash} from "node:crypto";
import {mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {compileConstraints} from "../../src/core/constraints.ts";
import {tryLoadSchemaDocument, tryParsePortableRuneTree} from "../../src/index.ts";
import fixture from "./minimal-document.fixture.json";
import {bitsOf, fromBits, referenceDigits, referenceMultipleOf, roundedBinary64,
  roundedInteger} from "../fixtures/multipleof-binary64-oracle.mjs";

const summary = {operands: 0, formatterComparisons: 0, pairs: 0, accepted: 0, rejected: 0,
  stages: {}, halfwayProducts: 0, mismatches: []};
const evaluators = new Map();
const hex = n => bitsOf(n).toString(16).padStart(16, "0");
function compare(value, divisor) {
  const reference = referenceMultipleOf(value, divisor);
  if (!evaluators.has(divisor)) evaluators.set(divisor, compileConstraints({multipleOf: divisor}));
  const actual = evaluators.get(divisor)(value) === undefined;
  summary.pairs++;
  summary[actual ? "accepted" : "rejected"]++;
  summary.stages[reference.stage] = (summary.stages[reference.stage] ?? 0) + 1;
  if (reference.halfway) summary.halfwayProducts++;
  if (actual !== reference.accepted) summary.mismatches.push({value: hex(value), divisor: hex(divisor), actual, expected: reference.accepted});
  return reference;
}
function checkOperands(values) {
  const start = summary.mismatches.length;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    summary.operands++;
    if (!Number.isInteger(value) && Math.abs(value) >= 1e-6) {
      // A property of ECMAScript formatting, checked against exact rounding intervals.
      // The oracle neither formats nor parses decimal numbers to determine minimality.
      const text = String(Math.abs(value));
      expect(text).not.toContain("e");
      expect(text.length - text.indexOf(".") - 1).toBe(referenceDigits(value));
      summary.formatterComparisons++;
    }
    for (const divisor of [1, 0.1, 1e-7, Number.MIN_VALUE, Number.MAX_SAFE_INTEGER]) compare(value, divisor);
    if (value !== 0) compare(value, Math.abs(value));
  }
  expect(summary.mismatches.slice(start)).toEqual([]);
}

afterAll(() => {
  const root = new URL("../../", import.meta.url), report = {...summary,
    runtime: {node: process.version, v8: process.versions.v8, platform: process.platform, arch: process.arch},
    sourceSha256: createHash("sha256").update(readFileSync(new URL("src/core/constraints.ts", root))).digest("hex"),
    oracle: "Exact binary64 rounding intervals and rational products using BigInt; not toFixed/String digit inference or exact-decimal divisibility",
    limitations: "Deterministic bounded synthetic checks; not all binary64 operand pairs, other runtimes/languages, package qualification or corpus execution"};
  mkdirSync(new URL("tmp/", root), {recursive: true});
  writeFileSync(new URL("tmp/a11-multipleof-equivalence-report.json", root), JSON.stringify(report, null, 2) + "\n");
});

test("independent oracle reproduces ties-even binary64 and ties-positive-infinity integer rounding", () => {
  expect(roundedBinary64(1n, 10n)).toBe(0.1);
  expect(roundedBinary64((1n << 53n) + 1n, 1n << 53n)).toBe(1);
  expect(roundedBinary64((1n << 53n) + 3n, 1n << 53n)).toBe(1 + 2 ** -51);
  expect(roundedBinary64(1n, 1n << 1075n)).toBe(0);
  expect(roundedBinary64(3n, 1n << 1075n)).toBe(2 * Number.MIN_VALUE);
  expect(roundedBinary64(1n << 1024n, 1n)).toBe(Infinity);
  for (const [value, result] of [[1.5, 2n], [-1.5, -1n], [2.5, 3n], [-2.5, -2n], [-0.5, 0n], [0.5, 1n]]) {
    expect(roundedInteger(value)).toBe(result);
  }
  for (const [value, count] of [[0.1, 1], [0.3, 1], [1e-6, 6], [1e-7, 0], [5e-324, 0], [1.0000000000000002, 16]]) {
    expect(referenceDigits(value)).toBe(count);
  }
});

test.each([
  [0.3, 0.1, true], [0.31, 0.1, false], [5e-324, 1, true], [1e-7, 1, true],
  [1e-7, 1e-7, false], [1e21, 1, false], [-0.3, 0.1, true], [-0.31, 0.1, false],
  [0, 0.1, true], [-0, 1, true], [0, 1e-7, false], [0.3, 0.15, true],
  [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, true], [2 ** 53, 1, false],
  [1, Number.MAX_VALUE, false], [Number.MAX_VALUE, 0.1, false],
  [Infinity, 1, false], [NaN, 0.1, false]
])("production and oracle retain adopted pair %s / %s => %s", (value, divisor, accepted) => {
  expect(compare(value, divisor).accepted).toBe(accepted);
  expect(evaluators.get(divisor)(value) === undefined).toBe(accepted);
});

test("threshold, subnormal, integer, safe-integer and decimal neighbors match the exact oracle", () => {
  const centers = [1e-6, 1e-7, 0.1, 0.15, 0.3, 0.5, 1, 1.5, 2, 2 ** 52,
    Number.MAX_SAFE_INTEGER, 2 ** 53, 1e21, Number.MIN_VALUE, 2 ** -1022, Number.MAX_VALUE];
  const values = [0, -0];
  for (const value of centers) {
    for (const offset of [-2n, -1n, 0n, 1n, 2n]) {
      const bits = bitsOf(value) + offset;
      if (bits < 0n) continue;
      const n = fromBits(bits);
      values.push(n, -n);
    }
  }
  checkOperands(values);
});

test.each(Array.from({length: 16}, (_, i) => i))("all exponent strata, partition %s, match the adopted procedure", partition => {
  const values = [], fractions = [0n, 1n, 1n << 51n, (1n << 52n) - 1n];
  for (let exponent = 1 + partition * 128; exponent < Math.min(1 + (partition + 1) * 128, 2047); exponent++) {
    for (const fraction of fractions) {
      const n = fromBits((BigInt(exponent) << 52n) | fraction);
      values.push(n, -n);
    }
  }
  checkOperands(values);
});

test("deterministic long decimals and random mantissas match without decimal-formatter oracle dependence", () => {
  const values = [];
  let state = 0x7f4a7c159e3779b9n;
  for (let index = 0; index < 2048; index++) {
    state ^= state << 13n; state ^= state >> 7n; state ^= state << 17n;
    state = BigInt.asUintN(64, state);
    const number = fromBits(state);
    if (Number.isFinite(number)) values.push(number);
    const decimal = Number(state % 9007199254740991n) / 1e16;
    values.push(decimal, -decimal);
  }
  for (const coefficient of [1, 3, 7, 101, 123456789, 9007199254740991]) {
    for (let exponent = -12; exponent <= 5; exponent++) {
      const n = coefficient * 10 ** exponent;
      values.push(n, -n);
    }
  }
  checkOperands(values);
});

test.each([[0.3, 0.1], [0.31, 0.1], [5e-324, 1], [1e-7, 1e-7], [1, Number.MAX_VALUE], [1, Number.MIN_VALUE]])(
  "portable declaration/loading and live add agree with the oracle for %s / %s", (value, divisor) => {
    const accepted = referenceMultipleOf(value, divisor).accepted;
    const doc = structuredClone(fixture);
    doc.runeSet.fields[0] = {id: 2, key: "title", type: "numb", required: true, constraint: {multipleOf: divisor}};
    doc.data = [];
    expect(tryLoadSchemaDocument(doc).ok).toBe(true); // Positive finite declaration, independent of pair verdict.
    const tree = tryParsePortableRuneTree(JSON.stringify(doc)).unwrap(), before = tree.toRTJ();
    expect(tree.addBranch("/", {rune: 1, stave: "entry", title: value}).ok).toBe(accepted);
    if (!accepted) expect(tree.toRTJ()).toEqual(before);
    doc.data = [{rune: 1, stave: "entry", title: value}];
    expect(tryParsePortableRuneTree(JSON.stringify(doc)).ok).toBe(accepted);
  }
);

test.each([0, -1, NaN, Infinity, -Infinity])("invalid divisor %s remains an invalid declaration", divisor => {
  expect(referenceMultipleOf(1, divisor).accepted).toBe(false);
  expect(() => compileConstraints({multipleOf: divisor})).toThrow();
});

test.each([
  [["0.3", "0.3000", "3e-1"], ["0.1", "0.1000", "1e-1"], true],
  [["0.31", "0.3100", "31e-2"], ["0.1", "0.1000", "1e-1"], false],
  [["1e-7", "0.0000001", "0.0000001000"], ["1", "1.0", "1e0"], true],
  [["5e-324", "4.9406564584124654e-324"], ["1", "1e0"], true]
])("raw exponent spelling and trailing zeros preserve verdict %j / %j => %s", (values, divisors, accepted) => {
  const doc = structuredClone(fixture);
  doc.runeSet.fields[0] = {id: 2, key: "title", type: "numb", constraint: {multipleOf: 1}};
  doc.data[0].title = 0;
  for (const value of values) {
    for (const divisor of divisors) {
      const text = JSON.stringify(doc).replace('"multipleOf":1', '"multipleOf":' + divisor)
        .replace('"title":0', '"title":' + value);
      expect(referenceMultipleOf(Number(value), Number(divisor)).accepted).toBe(accepted);
      expect(tryParsePortableRuneTree(text).ok).toBe(accepted);
    }
  }
});

test("measurement includes both verdicts and all adopted evaluation branches", () => {
  expect(summary.accepted).toBeGreaterThan(0);
  expect(summary.rejected).toBeGreaterThan(0);
  for (const stage of ["safe-integer", "scaled-remainder", "zero-divisor", "unsafe-scaled", "overflow", "invalid"]) {
    expect(summary.stages[stage], stage).toBeGreaterThan(0);
  }
  expect(summary.halfwayProducts).toBeGreaterThan(0);
  expect(summary.mismatches).toEqual([]);
});
