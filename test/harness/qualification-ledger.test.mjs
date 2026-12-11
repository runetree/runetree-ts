// Synthetic option and source controls only. No RTJ fixtures or artifact implementations are loaded.
// The former stage-time rewrite and example-grouping helpers were removed in consolidation Phase 4: the harness
// now runs unchanged against both the source tree and an archive through the "runetree-under-test" alias.
import {expect, test} from "vitest";
import {readFileSync} from "node:fs";
import path from "node:path";
import {parseOptions, AUDITS} from "../../scripts/qualify-bounded.mjs";
import {REQUIRED_ACTIONS, QUALIFICATION_FILES, defaultRtjRoot, defaultFixturesManifest} from "../../scripts/qualify-matrix.mjs";

test("the bounded run requires an exact archive and fixture hash and rejects ambiguous options", () => {
  const argv = ["--artifact", "archive.tgz", "--sha256", "a".repeat(64), "--fixtures-sha256", "b".repeat(64), "--out", "new-output"];
  const options = parseOptions(argv);
  expect(options["--out"]).toBe("new-output");
  expect(options["--rtj-root"]).toBe(path.resolve(defaultRtjRoot()));
  expect(options["--fixtures-manifest"]).toBe(path.resolve(defaultFixturesManifest(options["--rtj-root"])));
  expect(options["--fixtures-manifest"].replaceAll("\\", "/")).toMatch(/public-schemas\/conformance\/fixtures\/rtj\/v1\/manifest\.json$/);
  expect(parseOptions([...argv, "--rtj-root", "elsewhere"])["--rtj-root"]).toBe(path.resolve("elsewhere"));
  for (const bad of [[], argv.slice(0, -2), [...argv, "--publish", "yes"], [...argv, "--out", "other"], ["--out"],
    argv.map(value => value === "--fixtures-sha256" ? "--corpus-sha256" : value), [...argv, "--conformance-root", "x"]])
    expect(() => parseOptions(bad)).toThrow();
  expect(AUDITS).toEqual(["eligibility-audit", "feature-examples", "registration"].map(name => `qualification/examples/${name}.test.mjs`));
});

test("the shared harness uses only public operations through the runetree-under-test alias", () => {
  const source = readFileSync(new URL("../qualification/actions.mjs", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  expect(source).not.toContain("../../src/");
  expect(source).toContain('from "runetree-under-test"');
  expect(source).toContain('doc.addBranch("/", jd)');
  expect(source).toContain("doc.updateBranch(node.path,");
  expect(source).toContain("profiles.set(doc, limits)");
  const literals = [...source.matchAll(/name: "([^"]+)"/g)].map(match => match[1]);
  expect([...REQUIRED_ACTIONS].sort()).toEqual(["load validation", ...literals,
    ...["set", "merge", "replace", "document"].map(mode => `field edit: ${mode}`)].sort());
  for (const name of ["registration.mjs", "adapter.mjs", "examples/fixtures.mjs"]) {
    const text = readFileSync(new URL(`../qualification/${name}`, import.meta.url), "utf8");
    expect(text, name).not.toMatch(/from\s*["'][^"']*(?:\.\.\/\.\.\/src\/|conformance-rtj|runners\/)/);
  }
  expect(readFileSync(new URL("../qualification/adapter.mjs", import.meta.url), "utf8")).not.toContain("'addData'");
  expect(QUALIFICATION_FILES).toEqual(["actions.mjs", "registration.mjs", "adapter.mjs", "json", "examples"]);
});
