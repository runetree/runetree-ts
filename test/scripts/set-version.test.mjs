// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import {afterEach, expect, test} from "vitest";
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {compareVersions, setVersion} from "../../scripts/set-version.mjs";

const REPO = "https://github.com/runetree/runetree-ts";
const roots = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, {recursive: true, force: true});
  }
});

function fixture({version = "0.9.5-beta.2", core = version, eol = "\n", unreleased = ["- **API:** something changed."]} = {}) {
  const root = mkdtempSync(path.join(tmpdir(), "set-version-"));
  roots.push(root);
  mkdirSync(path.join(root, "src/core"), {recursive: true});
  const write = (file, lines) => writeFileSync(path.join(root, file), lines.join(eol));
  write("package.json", ["{", '  "name": "runetree",', `  "version": "${version}",`, '  "dependencies": {"x": "1.0.0"}', "}", ""]);
  write("src/core/statics.ts", ["export const ROOT = 1,", "  other = 2;", `export const VERSION = "${core}",`, "  LAST = 3;", ""]);
  write("CHANGELOG.md", ["# Changelog", "", "## [Unreleased]", "", ...unreleased, "",
    `## [${version}] - 2026-12-10`, "", "- Earlier.", "",
    `[Unreleased]: ${REPO}/compare/v${version}...HEAD`, `[${version}]: ${REPO}/compare/v0.9.4-alpha.1...v${version}`, ""]);
  return root;
}
const read = (root, file) => readFileSync(path.join(root, file), "utf8");

test("sets package.json and VERSION and touches nothing else by default", () => {
  const root = fixture(), changelog = read(root, "CHANGELOG.md");
  expect(setVersion({root, version: "0.9.5-beta.3"})).toEqual(
    {from: "0.9.5-beta.2", to: "0.9.5-beta.3", files: ["package.json", path.join("src", "core", "statics.ts")], dryRun: false});
  expect(JSON.parse(read(root, "package.json")).version).toBe("0.9.5-beta.3");
  expect(read(root, "package.json")).toContain('"dependencies": {"x": "1.0.0"}');
  expect(read(root, "src/core/statics.ts")).toContain('export const VERSION = "0.9.5-beta.3",\n  LAST = 3;');
  expect(read(root, "CHANGELOG.md")).toBe(changelog);
});

test("--changelog moves Unreleased entries under the dated version and updates the compare links", () => {
  const root = fixture();
  setVersion({root, version: "0.9.5-beta.3", changelog: true, date: "2026-12-12"});
  const text = read(root, "CHANGELOG.md");
  expect(text).toContain("## [Unreleased]\n\n## [0.9.5-beta.3] - 2026-12-12\n\n- **API:** something changed.\n\n## [0.9.5-beta.2]");
  expect(text).toContain(`[Unreleased]: ${REPO}/compare/v0.9.5-beta.3...HEAD\n`
    + `[0.9.5-beta.3]: ${REPO}/compare/v0.9.5-beta.2...v0.9.5-beta.3\n[0.9.5-beta.2]:`);
});

test("keeps CRLF line endings", () => {
  const root = fixture({eol: "\r\n"});
  setVersion({root, version: "0.9.5-beta.3", changelog: true, date: "2026-12-12"});
  for (const file of ["package.json", "src/core/statics.ts", "CHANGELOG.md"]) {
    expect(read(root, file).replace(/\r\n/g, "")).not.toContain("\n");
  }
});

test("--dry-run reports without writing", () => {
  const root = fixture(), before = read(root, "package.json");
  expect(setVersion({root, version: "0.9.5-beta.3", changelog: true, date: "2026-12-12", dryRun: true}).dryRun).toBe(true);
  expect(read(root, "package.json")).toBe(before);
});

test.each([
  ["an older version", {}, {version: "0.9.5-beta.1"}, /not newer/],
  ["the same version", {}, {version: "0.9.5-beta.2"}, /not newer/],
  ["a non-semantic version", {}, {version: "0.9.5beta3"}, /Not a semantic version/],
  ["package.json and VERSION that disagree", {core: "0.9.5-beta.1"}, {version: "0.9.5-beta.3"}, /disagree/],
  ["a bad date", {}, {version: "0.9.5-beta.3", changelog: true, date: "12/12/2026"}, /YYYY-MM-DD/],
  ["an empty Unreleased section", {unreleased: []}, {version: "0.9.5-beta.3", changelog: true, date: "2026-12-12"}, /no Unreleased entries/]
])("refuses %s and writes nothing", (_label, setup, options, message) => {
  const root = fixture(setup), before = ["package.json", "src/core/statics.ts", "CHANGELOG.md"].map((file) => read(root, file));
  expect(() => setVersion({root, ...options})).toThrow(message);
  expect(["package.json", "src/core/statics.ts", "CHANGELOG.md"].map((file) => read(root, file))).toEqual(before);
});

test("refuses a version that already has a changelog section", () => {
  const root = fixture();
  writeFileSync(path.join(root, "CHANGELOG.md"), read(root, "CHANGELOG.md").replace("## [Unreleased]\n", "## [Unreleased]\n\n## [0.9.5-beta.3] - 2026-12-11\n"));
  expect(() => setVersion({root, version: "0.9.5-beta.3", changelog: true, date: "2026-12-12"})).toThrow(/already has a section/);
});

test.each([
  ["0.9.5-beta.3", "0.9.5-beta.2", 1], ["0.9.5-beta.10", "0.9.5-beta.9", 1], ["0.9.5", "0.9.5-beta.9", 1],
  ["0.9.5-beta.1", "0.9.4-alpha.1", 1], ["0.9.5-alpha.1", "0.9.5-beta.1", -1], ["1.0.0-rc.1", "1.0.0-rc.1", 0],
  ["0.9.5-beta.2.1", "0.9.5-beta.2", 1], ["0.9.5-1", "0.9.5-beta", -1]
])("compareVersions(%s, %s) has sign %i", (left, right, sign) => {
  expect(Math.sign(compareVersions(left, right))).toBe(sign);
});
