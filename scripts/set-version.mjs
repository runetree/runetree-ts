// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Sets the package identity to a new version: package.json "version" and VERSION in src/core/statics.ts, and the
// default of the release workflow's version input (.github/workflows/release.yml), so a manual npm release run
// starts from the version being released.
// With --changelog it also moves the Unreleased entries under a dated heading for the new version and updates
// the compare links. Nothing else changes: documentation that names the published version is updated after
// publication, and history (migration notes, evidence, older changelog sections) never changes.
//
//   node scripts/set-version.mjs <version> [--changelog [YYYY-MM-DD]] [--dry-run]
//   npm run version:set -- <version> [--changelog [YYYY-MM-DD]] [--dry-run]

import assert from "node:assert/strict";
import {existsSync, readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?$/,
  PACKAGE_VERSION = /^(\s*"version"\s*:\s*")([^"]*)(")/m,
  CORE_VERSION = /^(export const VERSION = ")([^"]*)(")/m,
  DATE = /^\d{4}-\d{2}-\d{2}$/,
  /** The `default:` line of the `version:` input in release.yml (any value; it can lag behind). */
  RELEASE_DEFAULT = /^(\s+version:\r?\n(?:\s+(?!default:)[A-Za-z_]+:.*\r?\n)*\s+default:\s*)([^\r\n]*)()/m,
  REPOSITORY = "https://github.com/runetree/runetree-ts";

/** Semantic-version precedence: negative, zero or positive. Build metadata is not allowed here. */
export function compareVersions(left, right) {
  const parse = (version) => {
    const match = SEMVER.exec(version);
    assert.ok(match, `Not a semantic version: ${version}`);
    return {core: match.slice(1, 4).map(Number), pre: match[4] === undefined ? [] : match[4].split(".")};
  };
  const a = parse(left), b = parse(right);
  for (let index = 0; index < 3; index += 1) {
    if (a.core[index] !== b.core[index]) {
      return a.core[index] - b.core[index];
    }
  }
  if (a.pre.length === 0 || b.pre.length === 0) {
    return b.pre.length - a.pre.length;   // a release ranks above its prereleases
  }
  for (let index = 0; index < Math.min(a.pre.length, b.pre.length); index += 1) {
    const x = a.pre[index], y = b.pre[index], xn = /^\d+$/.test(x), yn = /^\d+$/.test(y);
    if (x !== y) {
      if (xn && yn) {
        return Number(x) - Number(y);
      }
      return xn ? -1 : yn ? 1 : (x < y ? -1 : 1);
    }
  }
  return a.pre.length - b.pre.length;
}

/** Replaces the single match of `pattern` (group 2 is the value), keeping the surrounding text and line endings. */
function replaceValue(text, pattern, value, where) {
  const matches = text.match(new RegExp(pattern.source, pattern.flags + "g")) ?? [];
  assert.equal(matches.length, 1, `Expected exactly one version in ${where}, found ${matches.length}`);
  return text.replace(pattern, (_all, before, _old, after) => before + value + after);
}

/** Moves the Unreleased entries under `## [version] - date` and updates the compare links. */
export function releaseChangelog(text, from, to, date) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n", lines = text.split(eol);
  assert.ok(!lines.some((line) => line.startsWith(`## [${to}]`)), `CHANGELOG already has a section for ${to}`);
  const heading = lines.indexOf("## [Unreleased]");
  assert.ok(heading >= 0, "CHANGELOG has no '## [Unreleased]' heading");
  const next = lines.findIndex((line, index) => index > heading && line.startsWith("## ["));
  assert.ok(lines.slice(heading + 1, next < 0 ? undefined : next).some((line) => line.trim() !== ""),
    "CHANGELOG has no Unreleased entries to release");
  lines.splice(heading + 1, 0, "", `## [${to}] - ${date}`);

  const unreleasedLink = lines.findIndex((line) => line.startsWith("[Unreleased]: "));
  assert.ok(unreleasedLink >= 0, "CHANGELOG has no [Unreleased] compare link");
  assert.equal(lines[unreleasedLink], `[Unreleased]: ${REPOSITORY}/compare/v${from}...HEAD`,
    `The [Unreleased] link does not compare from v${from}`);
  lines.splice(unreleasedLink, 1, `[Unreleased]: ${REPOSITORY}/compare/v${to}...HEAD`,
    `[${to}]: ${REPOSITORY}/compare/v${from}...v${to}`);
  return lines.join(eol);
}

/**
 * Sets package.json "version" and VERSION to `version`, and optionally releases the changelog. Checks
 * everything before writing anything, so a refused call leaves every file as it was.
 */
export function setVersion({root, version, changelog = false, date, dryRun = false}) {
  const files = {
    manifest: path.join(root, "package.json"),
    statics: path.join(root, "src/core/statics.ts"),
    workflow: path.join(root, ".github/workflows/release.yml"),
    changelog: path.join(root, "CHANGELOG.md")
  };
  const manifestText = readFileSync(files.manifest, "utf8"), staticsText = readFileSync(files.statics, "utf8"),
    current = JSON.parse(manifestText).version, coreVersion = CORE_VERSION.exec(staticsText)?.[2];
  assert.ok(SEMVER.test(version), `Not a semantic version: ${version}`);
  assert.equal(coreVersion, current,
    `package.json (${current}) and src/core/statics.ts (${coreVersion}) disagree; fix them before bumping`);
  assert.ok(compareVersions(version, current) > 0, `${version} is not newer than the current ${current}`);
  const releaseDate = date ?? new Date().toISOString().slice(0, 10);
  assert.ok(DATE.test(releaseDate), `Not a YYYY-MM-DD date: ${releaseDate}`);

  const writes = [
    [files.manifest, replaceValue(manifestText, PACKAGE_VERSION, version, "package.json")],
    [files.statics, replaceValue(staticsText, CORE_VERSION, version, "src/core/statics.ts")]
  ];
  let workflowDefault;
  if (existsSync(files.workflow)) {
    const workflowText = readFileSync(files.workflow, "utf8");
    workflowDefault = RELEASE_DEFAULT.exec(workflowText)?.[2];
    writes.push([files.workflow, replaceValue(workflowText, RELEASE_DEFAULT, version, ".github/workflows/release.yml")]);
  }
  if (changelog) {
    writes.push([files.changelog, releaseChangelog(readFileSync(files.changelog, "utf8"), current, version, releaseDate)]);
  }
  assert.equal(JSON.parse(writes[0][1]).version, version);
  if (!dryRun) {
    for (const [file, text] of writes) {
      writeFileSync(file, text);
    }
  }
  return {from: current, to: version, files: writes.map(([file]) => path.relative(root, file)), dryRun,
    ...(workflowDefault !== undefined ? {releaseWorkflowDefault: {from: workflowDefault, to: version}} : {}),
    ...(changelog ? {changelogDate: releaseDate} : {})};
}

function parseArgs(args) {
  const options = {changelog: false, dryRun: false};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--changelog") {
      options.changelog = true;
      if (args[index + 1] && !args[index + 1].startsWith("--")) {
        options.date = args[index += 1];
      }
    } else if (arg === "--dry-run") {
      options.dryRun = true;
    } else {
      assert.ok(!arg.startsWith("--") && options.version === undefined,
        "Usage: node scripts/set-version.mjs <version> [--changelog [YYYY-MM-DD]] [--dry-run]");
      options.version = arg;
    }
  }
  assert.ok(options.version, "Usage: node scripts/set-version.mjs <version> [--changelog [YYYY-MM-DD]] [--dry-run]");
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const root = fileURLToPath(new URL("../", import.meta.url)),
    result = setVersion({root, ...parseArgs(process.argv.slice(2))});
  console.log(JSON.stringify(result, null, 2));
  console.log(result.dryRun ? "Dry run: nothing written."
    : "Next: npx vitest run test/release-identity.test.mjs, then build and qualify the new archive. "
      + "Documentation naming the published version changes only after publication.");
}
