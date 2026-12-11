// Synthetic option and source controls only. No RTJ fixtures or artifact implementations are loaded.
// The former stage-time rewrite and example-grouping helpers were removed in consolidation Phase 4: the harness
// now runs unchanged against both the source tree and an archive through the "runetree-under-test" alias.
import {expect, test} from "vitest";
import {readFileSync} from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {parseOptions, AUDITS, ADOPTED_FILES, freezeEvidence} from "../../scripts/qualify-bounded.mjs";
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

test("freeze evidence options go together and need a real date", () => {
  const argv = ["--artifact", "archive.tgz", "--sha256", "a".repeat(64), "--fixtures-sha256", "b".repeat(64), "--out", "new-output"];
  expect(parseOptions([...argv, "--freeze-evidence", "evidence", "--frozen-on", "2026-12-12"])["--frozen-on"]).toBe("2026-12-12");
  for (const extra of [["--freeze-evidence", "evidence"], ["--frozen-on", "2026-12-12"], ["--freeze-evidence", "evidence", "--frozen-on", "2026-02-30"],
    ["--freeze-evidence", "evidence", "--frozen-on", "12/12/2026"]]) expect(() => parseOptions([...argv, ...extra])).toThrow();
  expect(ADOPTED_FILES).toEqual(["rtj/v1/runetree-schema.json", "rtj/v1/rune-set-schema.json", "spec/rtj/v1/candidate.md", "spec/rtj/v1/conformance.md"]);
});

test("freeze evidence counts only neutral checks, matches target-suffixed titles and stays self-consistent", () => {
  const sha = text => createHash("sha256").update(text).digest("hex");
  const row = (title, status = "passed") => ({title, status});
  const cases = [{id: "a.one"}, {id: "a.two"}], examples = [{path: "examples/x.rtj"}];
  const passing = [row("baseline :: a.one"), row("baseline :: a.two"), row("examples/x.rtj :: load validation"),
    row('examples/x.rtj :: load, navigate and export/reload :: {"path":"document"}'), row("mutation :: something"), row("eligibility evidence: x")];
  const input = {cases, examples, fixturesId: "fx", alphaRevision: "rtj-v1-alpha", adoptedHashes: {"rtj/v1/runetree-schema.json": "c".repeat(64)},
    artifact: {name: "runetree", version: "0", path: "archive.tgz", sha256: "d".repeat(64)}, environment: "test-env", frozenOn: "2026-12-12"};
  const ok = freezeEvidence({...input, tests: {testResults: [{assertionResults: passing}]}});
  expect(ok.run).toMatchObject({expected: 4, completed: 4, passed: 4, caseFailures: 0, exampleFailures: 0, auditFailures: 0, unexecuted: 0, fixtures: "fx"});
  expect(JSON.parse(ok.checks)).toEqual({fixtures: "fx", checks: ["case:a.one", "case:a.two", "example:examples/x.rtj :: load validation", "example:examples/x.rtj :: load, navigate and export/reload"]});
  expect(ok.run.checksSha256).toBe(sha(ok.checks)); expect(ok.run.reportSha256).toBe(sha(ok.report));
  const report = JSON.parse(ok.report), request = JSON.parse(ok.request);
  expect(report.run).not.toHaveProperty("reportPath"); expect(report.results.every(result => result.status === "passed")).toBe(true);
  expect(request.adoptedCandidate).toEqual({revision: "rtj-v1-alpha", files: input.adoptedHashes});
  expect(request.assessment.run).toEqual(ok.run); expect(request.assessment.limitations.length).toBeGreaterThan(0);
  const missing = freezeEvidence({...input, tests: {testResults: [{assertionResults: passing.filter(r => !r.title.startsWith("baseline :: a.two"))}]}});
  expect(missing.run).toMatchObject({completed: 3, unexecuted: 1});
  const audit = freezeEvidence({...input, tests: {testResults: [{assertionResults: [...passing.slice(0, 4), row("mutation :: something", "failed")]}]}});
  expect(audit.run.auditFailures).toBe(1);
  const failedCase = freezeEvidence({...input, tests: {testResults: [{assertionResults: [row("baseline :: a.one", "failed"), ...passing.slice(1)]}]}});
  expect(failedCase.run).toMatchObject({caseFailures: 1, failed: 1, passed: 3});
});
