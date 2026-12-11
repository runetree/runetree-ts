// Explicit bounded qualification run against one exact archive and the pinned RTJ fixtures. The exhaustive matrix
// is qualify-matrix.mjs. Reads the fixtures and the neutral conformance suite from a public-schemas checkout
// (default ../public-schemas); the TypeScript harness is copied into a private stage unchanged, never rewritten.
import assert from "node:assert/strict";
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {runCapped, validateArchiveListings, contractFiles, defaultRtjRoot, defaultFixturesManifest, QUALIFICATION_FILES} from "./qualify-matrix.mjs";
import {digest} from "./qualify-matrix-core.mjs";
import {runWithDeadline} from "./qualify-deadline.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const OPTIONS = ["--rtj-root", "--artifact", "--sha256", "--fixtures-manifest", "--fixtures-sha256", "--out"];
// Implementation audits; fixture-content checks (sample data) run in public-schemas itself.
export const AUDITS = ["eligibility-audit", "feature-examples", "registration"].map(name => `qualification/examples/${name}.test.mjs`);

export function parseOptions(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 2) {
    assert.ok(OPTIONS.includes(argv[i]), "Unknown option: " + argv[i]);
    assert.ok(argv[i + 1] && !argv[i + 1].startsWith("--") && !Object.hasOwn(options, argv[i]), "Expected unique --option value");
    options[argv[i]] = argv[i + 1];
  }
  for (const key of ["--artifact", "--sha256", "--fixtures-sha256", "--out"]) assert.ok(options[key], `Supply ${key}`);
  for (const key of ["--sha256", "--fixtures-sha256"]) assert.match(options[key], /^[a-f0-9]{64}$/);
  options["--rtj-root"] = path.resolve(options["--rtj-root"] ?? defaultRtjRoot());
  options["--fixtures-manifest"] = path.resolve(options["--fixtures-manifest"] ?? defaultFixturesManifest(options["--rtj-root"]));
  return options;
}

const hashes = files => Object.fromEntries(files.map(file => [file, digest(readFileSync(file))]));

export async function runBounded(argv) {
  const started = performance.now();
  const options = parseOptions(argv), rtjRoot = options["--rtj-root"];
  const archive = path.resolve(options["--artifact"]), manifest = options["--fixtures-manifest"];
  assert.equal(digest(readFileSync(archive)), options["--sha256"], "Archive digest mismatch");
  assert.equal(digest(readFileSync(manifest)), options["--fixtures-sha256"], "Fixture manifest digest mismatch");
  const {readFixtures} = await import(pathToFileURL(path.join(rtjRoot, "conformance/suite/fixtures.mjs")).href);
  const selection = readFixtures(manifest, options["--fixtures-sha256"]);
  const contract = hashes(contractFiles(rtjRoot, selection.root));
  const output = path.resolve(options["--out"]);
  assert.ok(!existsSync(output), "Use a new report path");
  mkdirSync(path.join(root, "tmp"), {recursive: true});
  const stage = mkdtempSync(path.join(root, "tmp/qualify-bounded-"));
  // Copies only: the harness imports "runetree-under-test", which the staged config maps to the archive.
  for (const name of QUALIFICATION_FILES) cpSync(path.join(root, "test/qualification", name), path.join(stage, "qualification", name), {recursive: true});
  const names = await runCapped("tar", ["-tzf", archive]);
  const verbose = await runCapped("tar", ["-tvzf", archive]);
  assert.equal(names.code, 0); assert.equal(verbose.code, 0); validateArchiveListings(names.stdout, verbose.stdout);
  const unpack = await runCapped("tar", ["-xzf", archive, "-C", stage]); assert.equal(unpack.code, 0);
  const runtimeEntry = path.join(stage, "package/dist/index.js");
  const worker = path.join(stage, "qualification/bounded.test.mjs");
  cpSync(path.join(root, "scripts/qualify-bounded-worker.mjs"), worker);
  const mutations = path.join(stage, "qualification/bounded-mutations.json"), boundaries = path.join(stage, "qualification/bounded-boundaries.json");
  cpSync(path.join(root, "test/qualification/bounded-mutations.json"), mutations);
  cpSync(path.join(root, "test/qualification/bounded-boundaries.json"), boundaries);
  cpSync(path.join(root, "test/core/minimal-document.fixture.json"), path.join(stage, "base.json"));
  const jobFile = path.join(stage, "job.json");
  const job = {manifest, manifestSha256: options["--fixtures-sha256"], rtjRoot, mutations, boundaries, baseFixture: path.join(stage, "base.json"),
    packageVersion: JSON.parse(readFileSync(path.join(stage, "package/package.json"), "utf8")).version, expectedFile: path.join(stage, "expected.json")};
  writeFileSync(jobFile, JSON.stringify(job));
  const config = path.join(stage, "vitest.config.mjs");
  writeFileSync(config, `export default ${JSON.stringify({root: stage, resolve: {alias: {"runetree-under-test": runtimeEntry}}, test: {include: ["qualification/bounded.test.mjs", ...AUDITS], maxWorkers: 1, testTimeout: 10000, hookTimeout: 10000}})};`);
  const result = await runCapped(process.execPath, [path.join(root, "node_modules/vitest/vitest.mjs"), "run", "--config", config, "--reporter=json", "--outputFile", path.join(stage, "tests.json")], {cwd: root,
    env: {...process.env, NODE_OPTIONS: "", NODE_PATH: "", RTJ_PROCESSING_LIMITS: "{}", TZ: "UTC", RTJ_CONTRACT_JOB: jobFile,
      RTJ_ROOT: rtjRoot, RTJ_FIXTURES_MANIFEST: manifest, RTJ_FIXTURES_SHA256: options["--fixtures-sha256"]}});
  let tests = null;
  try { tests = JSON.parse(readFileSync(path.join(stage, "tests.json"), "utf8")); } catch {}
  let expected = null;
  try { expected = JSON.parse(readFileSync(path.join(stage, "expected.json"), "utf8")); } catch {}
  const inputsUnchanged = digest(readFileSync(archive)) === options["--sha256"] && digest(readFileSync(manifest)) === options["--fixtures-sha256"]
    && JSON.stringify(hashes(Object.keys(contract))) === JSON.stringify(contract);
  const contractResults = tests?.testResults?.find(suite => suite.name.replaceAll("\\", "/").endsWith("/qualification/bounded.test.mjs"));
  const auditResults = AUDITS.map(file => tests?.testResults?.find(suite => suite.name.replaceAll("\\", "/").endsWith("/" + file)));
  const complete = contractResults?.assertionResults?.length === expected?.contractTotal && auditResults.every(suite => suite?.assertionResults?.length > 0 && suite.assertionResults.every(row => row.status === "passed"));
  const report = {profile: "bounded-regression", scope: "All fixture cases, all example round-trips, explicit mutation families and field boundaries, three implementation audits; excludes the exhaustive target matrix and fixture-content checks (run in public-schemas)",
    archive, archiveSha256: options["--sha256"], manifest, manifestSha256: options["--fixtures-sha256"], fixturesId: selection.manifest.id,
    contractRevision: selection.manifest.contractRevision, contractFiles: contract, durationMs: Math.round(performance.now() - started), deadlineMs: 90000, stage,
    expected, audits: auditResults.map((suite, index) => ({file: AUDITS[index], tests: suite?.assertionResults?.length ?? 0})), inputsUnchanged, rawReport: path.join(stage, "tests.json"),
    passed: result.code === 0 && !result.timedOut && inputsUnchanged && tests?.success === true && complete && tests.numTotalTests > 0 && tests.numPassedTests === tests.numTotalTests, total: tests?.numTotalTests ?? 0, failed: tests?.numFailedTests ?? null, timedOut: result.timedOut};
  mkdirSync(path.dirname(output), {recursive: true}); writeFileSync(output, JSON.stringify(report, null, 2) + "\n", {flag: "wx"});
  console.log(JSON.stringify(report, null, 2));
  if (!report.passed) {console.error(result.stderr, result.stdout); process.exitCode = 1;}
  return report;
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseOptions(argv), output = path.resolve(options["--out"]);
  assert.ok(!existsSync(output), "Use a new report path");
  const result = await runWithDeadline(process.execPath, [fileURLToPath(import.meta.url), "--internal-worker", ...argv], {cwd: root});
  if (result.timedOut || result.error || !existsSync(output)) {
    const report = {profile: "bounded-regression", passed: false, timedOut: result.timedOut, deadlineMs: 90000, durationMs: result.durationMs, error: result.error ?? "Worker did not complete", stderr: result.stderr};
    mkdirSync(path.dirname(output), {recursive: true}); writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
  } else {
    const report = JSON.parse(readFileSync(output, "utf8"));
    report.durationMs = result.durationMs; report.deadlineMs = 90000;
    writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
  }
  const report = JSON.parse(readFileSync(output, "utf8"));
  console.log(JSON.stringify({passed: report.passed, total: report.total, failed: report.failed, durationMs: report.durationMs, timedOut: report.timedOut, report: output}, null, 2));
  if (result.code !== 0 || !report.passed) {process.exitCode = 1; console.error(result.stderr);}
  return report;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "--internal-worker") await runBounded(process.argv.slice(3));
  else await main();
}
