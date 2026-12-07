// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {readFileSync, readdirSync, existsSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {expect, test} from "vitest";
import ts from "typescript";
import {RuneSet, StoredRuneSet} from "../../src/classes/rune-set.ts";
import {Rune} from "../../src/classes/rune.ts";
import {RuneField} from "../../src/classes/rune-field.ts";
import {RuneData} from "../../src/classes/data.ts";
import {assertInstance} from "../../src/core/instance-checks.ts";
import {assertClassInst, assertJD} from "../../src/core/class-checks.ts";
import {isRuneSetInstance, initializeRuneSetIdentity} from "../../src/runeset/rune-set-identity.ts";
import {constructFreshNode} from "../../src/tree/node-factory.ts";
import {RuneClass} from "../../src/core/statics.ts";
import fixture from "../json/rtj/test-file-a.json";

test.each([RuneSet, StoredRuneSet])("RuneSet subclasses retain exact instanceof identity and attachment (%s)", Base => {
  class ExtendedSet extends Base {}
  const set = new ExtendedSet(structuredClone(fixture.runeSet));
  expect(isRuneSetInstance(set)).toBe(true);
  expect(() => assertInstance(set, RuneSet, true)).not.toThrow();
  expect(() => assertClassInst(set, RuneClass.RUNESET, true)).not.toThrow();
  const rune = new Rune(structuredClone(fixture.runeSet.runes[0]), set);
  const field = new RuneField(structuredClone(fixture.runeSet.fields[0]), set);
  expect(rune.runeSet).toBe(set);
  expect(field.runeSet).toBe(set);
  expect(isRuneSetInstance({...set})).toBe(false);
  expect(() => new RuneField(structuredClone(fixture.runeSet.fields[0]), {})).toThrow();
  expect(() => initializeRuneSetIdentity(class Replacement extends RuneSet {})).toThrow(/internal\.identity\.initialized/);
  expect(isRuneSetInstance(set)).toBe(true);
});

test("factory instanceof checks still reject prototype forgeries lacking construction provenance", () => {
  const set = new RuneSet(structuredClone(fixture.runeSet));
  const rune = set.getRune(1), data = {rune: 1, stave: "forged", title: "Forged"};
  const forged = Object.create(RuneData.prototype);
  expect(forged).toBeInstanceOf(RuneData);
  expect(() => constructFreshNode(RuneData, () => forged, data, rune)).toThrow(/tree\.factory\.fresh/);
  expect(() => assertInstance({}, RuneData, true)).toThrow();
  expect(() => assertInstance(forged, RuneData, false)).toThrow();
});

test("legacy static validation dispatcher keeps every kind and invalid-kind rejection", () => {
  expect(assertJD(structuredClone(fixture.runeSet), RuneClass.RUNESET)).toBe(true);
  expect(assertJD(structuredClone(fixture.runeSet.runes[0]), RuneClass.RUNE)).toBe(true);
  expect(assertJD(structuredClone(fixture.runeSet.fields[0]), RuneClass.FIELD)).toBe(true);
  expect(assertJD(structuredClone(fixture.data[0]), RuneClass.DATA)).toBe(true);
  expect(() => assertJD({}, "unknown")).toThrow(/definition\.class\.unknown/);
});

test("the complete emitted source import graph has no runtime cycles", () => {
  const root = fileURLToPath(new URL("../../src/", import.meta.url)), edges = new Map();
  function files(directory) {
    return readdirSync(directory, {withFileTypes: true}).flatMap(entry => {
      const file = path.join(directory, entry.name);
      return entry.isDirectory() ? files(file) : file.endsWith(".ts") ? [file] : [];
    });
  }
  for (const file of files(root)) {
    const output = ts.transpileModule(readFileSync(file, "utf8"), {fileName: file, compilerOptions: {
      module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, verbatimModuleSyntax: true
    }}).outputText;
    const source = ts.createSourceFile(file + ".js", output, ts.ScriptTarget.Latest, true);
    const imports = source.statements.filter(node => ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
      .filter(node => node.moduleSpecifier && node.moduleSpecifier.text.startsWith("."))
      .map(node => path.resolve(path.dirname(file), node.moduleSpecifier.text.replace(/\.js$/, ".ts")))
      .filter(existsSync);
    edges.set(file, imports);
  }
  const visited = new Set(), pending = [];
  function walk(file) {
    if (pending.includes(file)) throw new Error("Runtime cycle: " + [...pending, file].map(f => path.relative(root, f)).join(" -> "));
    if (visited.has(file)) return;
    pending.push(file);
    for (const dependency of edges.get(file) ?? []) walk(dependency);
    pending.pop();
    visited.add(file);
  }
  for (const file of edges.keys()) walk(file);
  expect(visited.size).toBeGreaterThan(0);
}, 30_000); // Walks and parses every source file; slower under coverage instrumentation.
