// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Phase 5 artifact command: qualify one exact archive for the compatibility.artifact requirement.
//
//   node scripts/qualify-artifact.mjs --package-report REPORT.json [--node PATH]... [--evidence DIR]... [--out DIR]
//   node scripts/qualify-artifact.mjs --ci-package DIR [--node PATH]... [--evidence DIR]... [--out DIR]
//
// Checks the archive's exported entry points, runtime exports against its own declarations, strict consumer
// declarations, and the declared runtime/platform matrix. Local Node executables are smoked here; other cells come
// from smoke.json reports (for example downloaded CI runtime artifacts) and must carry this archive's identity.
// Never runs qualification runs against the RTJ fixtures, installs dependencies, publishes, or changes tags. Exits 1 unless every scenario passed.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {buildSmokeReport, nodeSmokeGaps} from "../test/runtime-smoke/report.mjs";
import {RUNTIME_MATRIX} from "./ci-release.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
export const REQUIREMENT = "compatibility.artifact";
export const SCENARIOS = {
  imports: "exact archive imports and declarations",
  reload: "export/reload",
  matrix: "supported runtime/platform matrix",
};
// The smoke check that loads exported RTJ text back through the portable loader.
export const RELOAD_CHECK = "portable-rtj-utf8-roundtrip-with-expect";
const TYPE_FIXTURES = ["consumer.mts", "typed-model.mts", "resolved-rules-freeze-views.mts", "inferred-adds.mts"];
const RUNNER_FILES = ["scripts/qualify-artifact.mjs", "scripts/ci-release.mjs", "test/runtime-smoke/run-node.mjs",
  "test/runtime-smoke/suite.mjs", "test/runtime-smoke/report.mjs"];

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const readJson = file => JSON.parse(readFileSync(file, "utf8"));
const writeJson = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
const fileHashes = files => files.map(file => ({file, sha256: sha256(readFileSync(path.join(root, file)))}));

/** Per-cell outcome for the declared matrix; mixed identities are failures, absent cells are unexecuted. */
export function runtimeMatrixOutcome(reports, identity, matrix = RUNTIME_MATRIX) {
  const mixed = [], accepted = [];
  for (const report of reports) {
    const problems = [];
    if (report.packageVersion !== identity.version) problems.push(`version ${report.packageVersion}`);
    if (report.artifactSha256 !== identity.sha256) problems.push(`archive ${report.artifactSha256 ?? "unidentified"}`);
    if ((report.commit ?? null) !== (identity.commit ?? null)) problems.push(`commit ${report.commit ?? "none"}`);
    if (problems.length) mixed.push({source: report.source ?? null, platform: report.platform, node: report.hostNode, problems});
    else accepted.push(report);
  }
  const cells = matrix.map(({platform, node}) => {
    const candidates = accepted.filter(report => report.platform === platform && new RegExp(node).test(report.hostNode));
    const passing = candidates.find(report => !nodeSmokeGaps(report).length && report.results.every(row =>
      row.status === "skipped" || (row.ok && row.total > 0 && row.passed === row.total && !row.failed)));
    const outcome = passing ? "passed" : candidates.length ? "failed" : "unexecuted";
    const evidence = passing ?? candidates[0];
    return {platform, node, outcome, observedNode: evidence?.hostNode ?? null, source: evidence?.source ?? null,
      gaps: evidence && !passing ? nodeSmokeGaps(evidence) : []};
  });
  return {cells, mixed, accepted};
}

/** Every accepted report must show the RTJ export/reload check passing on every smoke target. */
export function reloadOutcome(reports, identity) {
  const relevant = reports.filter(report => report.artifactSha256 === identity.sha256 && report.packageVersion === identity.version);
  if (!relevant.length) return {outcome: "unexecuted", checks: 0};
  const rows = relevant.flatMap(report => report.results.filter(row => row.status !== "skipped")
    .map(row => ({target: row.target, check: row.checks?.find(check => check.name === RELOAD_CHECK)})));
  const failed = rows.filter(row => !row.check?.ok).map(row => row.target);
  return {outcome: failed.length ? "failed" : "passed", checks: rows.length, failed};
}

/** Value exports observed at runtime must equal the value exports its declarations promise. */
export function compareExportSurface(runtimeNames, declaredValueNames) {
  const runtime = new Set(runtimeNames), declared = new Set(declaredValueNames);
  return {undeclared: [...runtime].filter(name => !declared.has(name)).sort(),
    missing: [...declared].filter(name => !runtime.has(name)).sort()};
}

export function summarize(scenarios) {
  const counts = {passed: 0, failed: 0, unexecuted: 0, excluded: 0, unresolved: 0};
  for (const scenario of scenarios) counts[scenario.outcome] += 1;
  return {counts, qualified: counts.passed === scenarios.length};
}

function run(executable, args, cwd, timeout = 120_000) {
  const result = spawnSync(executable, args, {cwd, encoding: "utf8", windowsHide: true, timeout, maxBuffer: 16 * 1024 * 1024});
  assert.ifError(result.error);
  assert.equal(result.status, 0, `${executable} ${args.join(" ")}\n${result.stdout}\n${result.stderr}`);
  return result.stdout.trim();
}

function link(from, to) {
  if (existsSync(from) && !existsSync(to)) {
    mkdirSync(path.dirname(to), {recursive: true});
    symlinkSync(from, to, process.platform === "win32" ? "junction" : "dir");
  }
}

function treeHashes(folder, prefix = "") {
  return readdirSync(folder, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name)).flatMap(entry =>
    entry.isDirectory() ? treeHashes(path.join(folder, entry.name), prefix + entry.name + "/")
      : [[prefix + entry.name, sha256(readFileSync(path.join(folder, entry.name)))]]);
}

function sourceIdentity() {
  const git = args => spawnSync("git", args, {cwd: root, encoding: "utf8", windowsHide: true});
  const head = git(["rev-parse", "HEAD"]);
  if (head.status !== 0) return {sourceCommit: null, dirtySourceInventorySha256: null, dirtyFiles: null};
  const status = git(["status", "--porcelain=v1", "-z", "--untracked-files=all"]).stdout.split("\0").filter(Boolean);
  const dirty = status.map(line => line.slice(3)).sort().map(file => {
    const absolute = path.join(root, file);
    return [file, existsSync(absolute) ? sha256(readFileSync(absolute)) : "deleted"];
  });
  return {sourceCommit: head.stdout.trim(), dirtySourceInventorySha256: sha256(JSON.stringify(dirty)), dirtyFiles: dirty.length};
}

function parseArgs(argv) {
  const options = {nodes: [], evidence: []};
  for (let i = 0; i < argv.length; i += 2) {
    const [flag, value] = [argv[i], argv[i + 1]];
    assert.ok(value, `${flag} requires a value`);
    if (flag === "--package-report") options.packageReport = path.resolve(value);
    else if (flag === "--ci-package") options.ciPackage = path.resolve(value);
    else if (flag === "--node") options.nodes.push(path.resolve(value));
    else if (flag === "--evidence") options.evidence.push(path.resolve(value));
    else if (flag === "--out") options.out = path.resolve(value);
    else throw new Error(`Unknown option: ${flag}`);
  }
  assert.ok(!!options.packageReport !== !!options.ciPackage, "Give exactly one of --package-report or --ci-package");
  return options;
}

function loadIdentity(options) {
  if (options.packageReport) {
    const report = readJson(options.packageReport);
    return {name: report.package, version: report.version, sha256: report.sha256, integrity: report.integrity,
      commit: null, archive: report.archive, source: options.packageReport};
  }
  const identity = readJson(path.join(options.ciPackage, "identity.json"));
  assert.equal(identity.archive, "package.tgz", "Unexpected artifact filename");
  return {...identity, archive: path.join(options.ciPackage, identity.archive), source: options.ciPackage};
}

function smokeFiles(directory) {
  return readdirSync(directory, {withFileTypes: true}).flatMap(entry => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? smokeFiles(file) : entry.name === "smoke.json" ? [file] : [];
  });
}

function declaredValueExports(installed, entry) {
  const script = `const ts=require(${JSON.stringify(path.join(root, "node_modules/typescript"))});
const file=${JSON.stringify(path.join(installed, entry))};
const program=ts.createProgram([file],{module:ts.ModuleKind.NodeNext,moduleResolution:ts.ModuleResolutionKind.NodeNext,target:ts.ScriptTarget.ES2022,types:[]});
const checker=program.getTypeChecker();
const symbol=checker.getSymbolAtLocation(program.getSourceFile(file));
const typeOnly=d=>(ts.isExportSpecifier(d)&&(d.isTypeOnly||d.parent.parent.isTypeOnly))||(ts.isImportSpecifier(d)&&(d.isTypeOnly||d.parent.parent.isTypeOnly))||(ts.isExportDeclaration(d)&&d.isTypeOnly);
const isValue=s=>{let current=s;for(let i=0;i<32&&current.flags&ts.SymbolFlags.Alias;i++){if((current.declarations??[]).some(typeOnly))return false;current=checker.getImmediateAliasedSymbol(current)??checker.getAliasedSymbol(current);}return (current.flags&ts.SymbolFlags.Value)!==0;};
const names=checker.getExportsOfModule(symbol).filter(isValue).map(s=>s.name);
console.log(JSON.stringify(names));`;
  return JSON.parse(run(process.execPath, ["-e", script], installed));
}

export async function qualifyArtifact(options) {
  const identity = loadIdentity(options);
  const parent = path.join(root, "tmp/artifact-qualification");
  mkdirSync(parent, {recursive: true});
  const work = options.out ?? mkdtempSync(path.join(parent, "run-"));
  mkdirSync(work, {recursive: true});
  const consumer = path.join(work, "consumer"), installed = path.join(consumer, "node_modules", identity.name);
  mkdirSync(installed, {recursive: true});
  const report = {kind: "artifact-qualification", requirement: REQUIREMENT, status: "running", generatedAt: new Date().toISOString(),
    work, identity: null, scenarios: [], runtimeReports: [], mixedEvidence: [],
    fixtureRuns: "not run; excluded by design", publication: "none; no registry or Git tag changes"};
  const save = () => writeJson(path.join(work, "report.json"), report);
  const scenario = (name, outcome, evidence) => {
    report.scenarios.push({requirement: REQUIREMENT, scenario: name, outcome, evidence});
    save();
    console.log(`${outcome.toUpperCase()} ${name}`);
  };
  save();
  try {
    const bytes = readFileSync(identity.archive);
    assert.equal(sha256(bytes), identity.sha256, "Archive SHA-256 mismatch");
    assert.equal("sha512-" + createHash("sha512").update(bytes).digest("base64"), identity.integrity, "Archive integrity mismatch");
    // Relative paths: GNU tar on Windows reads "C:" in an archive path as a remote host.
    const archiveDir = path.dirname(identity.archive), archiveName = path.basename(identity.archive);
    for (const member of run("tar", ["-tf", archiveName], archiveDir).split(/\r?\n/))
      assert.ok(member.startsWith("package/") && !member.includes(":") && !member.split(/[\\/]/).includes(".."), `Unsafe member ${member}`);
    run("tar", ["-xf", archiveName, "-C", path.relative(archiveDir, installed).split(path.sep).join("/"),"--strip-components=1"], archiveDir);
    const manifest = readJson(path.join(installed, "package.json"));
    assert.equal(manifest.name, identity.name);
    assert.equal(manifest.version, identity.version);
    report.identity = {...sourceIdentity(), packageName: identity.name, packageVersion: identity.version,
      archive: identity.archive, archiveSha256: identity.sha256, integrity: identity.integrity, artifactCommit: identity.commit ?? null,
      identitySource: identity.source, packageDistSha256: sha256(JSON.stringify(treeHashes(path.join(installed, "dist")))),
      node: process.version, platform: `${process.platform}-${process.arch}`, runnerSha256: fileHashes(RUNNER_FILES),
      fixtureSha256: fileHashes(TYPE_FIXTURES.map(file => `test/types/${file}`)), seeds: "none; deterministic smoke and type fixtures",
      typescript: readJson(path.join(root, "node_modules/typescript/package.json")).version};
    writeJson(path.join(consumer, "package.json"), {name: "artifact-qualification-consumer", private: true, type: "module"});
    link(path.join(root, "node_modules/typescript"), path.join(consumer, "node_modules/typescript"));

    // Scenario 1: every exported subpath resolves inside the archive; runtime value exports match declarations;
    // strict consumers compile against the installed declarations without skipLibCheck.
    const entries = [];
    try {
      for (const [subpath, target] of Object.entries(manifest.exports)) {
        const specifier = identity.name + subpath.slice(1);
        const targets = typeof target === "string" ? {default: target} : target;
        for (const [condition, file] of Object.entries(targets))
          assert.ok(existsSync(path.join(installed, file)), `${subpath} ${condition} target missing: ${file}`);
        const viaImport = JSON.parse(run(process.execPath, ["--input-type=module", "-e", specifier.endsWith(".json")
          ? `const m=await import(${JSON.stringify(specifier)},{with:{type:"json"}});console.log(JSON.stringify(Object.keys(m.default).length));`
          : `const m=await import(${JSON.stringify(specifier)});console.log(JSON.stringify(Object.keys(m).sort()));`], consumer));
        const viaRequire = JSON.parse(run(process.execPath, ["-e",
          `const m=require(${JSON.stringify(specifier)});console.log(JSON.stringify(${specifier.endsWith(".json") ? "Object.keys(m).length" : "Object.keys(m).filter(k=>k!=='__esModule'&&k!=='module.exports').sort()"}));`], consumer));
        assert.deepEqual(viaRequire, viaImport, `${specifier} differs between import and require`);
        const entry = {specifier, conditions: Object.keys(targets)};
        if (targets.types) {
          const surface = compareExportSurface(viaImport, declaredValueExports(installed, targets.types));
          assert.deepEqual(surface, {undeclared: [], missing: []}, `${specifier} runtime/declaration mismatch`);
          entry.valueExports = viaImport.length;
        } else entry.jsonMembers = viaImport;
        entries.push(entry);
      }
      for (const file of TYPE_FIXTURES) cpSync(path.join(root, "test/types", file), path.join(consumer, file));
      const modes = [];
      for (const exact of [false, true]) {
        writeJson(path.join(consumer, "tsconfig.json"), {compilerOptions: {strict: true, exactOptionalPropertyTypes: exact,
          noUncheckedIndexedAccess: true, noEmit: true, skipLibCheck: false, types: [], module: "NodeNext",
          moduleResolution: "NodeNext", target: "ES2022"}, files: TYPE_FIXTURES});
        run(process.execPath, [path.join(root, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.json"], consumer);
        modes.push(exact ? "strict + exactOptionalPropertyTypes" : "strict");
      }
      scenario(SCENARIOS.imports, "passed", {entries, declarationFixtures: TYPE_FIXTURES, modes, skipLibCheck: false});
    } catch (error) {
      scenario(SCENARIOS.imports, "failed", {entries, error: String(error.message ?? error)});
    }

    // Scenarios 2 and 3: local smokes against the extracted archive, plus identified external evidence.
    cpSync(path.join(root, "test/runtime-smoke"), path.join(installed, "test/runtime-smoke"), {recursive: true});
    const smokeUrl = pathToFileURL(path.join(installed, "test/runtime-smoke/run-node.mjs")).href;
    const reports = [];
    for (const executable of [process.execPath, ...options.nodes]) {
      const probe = JSON.parse(run(executable, ["-p", "JSON.stringify({node:process.version,platform:process.platform+'-'+process.arch})"], consumer));
      let results;
      try {
        results = JSON.parse(run(executable, ["--input-type=module", "-e",
          `const {runNodeTargets}=await import(${JSON.stringify(smokeUrl)});console.log(JSON.stringify(await runNodeTargets()));`], consumer));
      } catch (error) {
        results = [{target: `node-${probe.node} (smoke runner)`, ok: false, passed: 0, failed: 1, total: 1, error: String(error.message ?? error)}];
      }
      reports.push({...buildSmokeReport(results), platform: probe.platform, hostNode: probe.node, packageVersion: identity.version,
        artifactSha256: identity.sha256, commit: identity.commit ?? null, source: `local:${executable}`});
    }
    for (const directory of options.evidence)
      for (const file of smokeFiles(directory)) reports.push({...readJson(file), source: file});
    report.runtimeReports = reports.map(({source, platform, hostNode, packageVersion, artifactSha256, commit, summary}) =>
      ({source, platform, hostNode, packageVersion, artifactSha256, commit: commit ?? null, summary}));
    writeJson(path.join(work, "runtime-reports.json"), reports);
    const matrix = runtimeMatrixOutcome(reports, identity);
    report.mixedEvidence = matrix.mixed;
    const reload = reloadOutcome(matrix.accepted, identity);
    scenario(SCENARIOS.reload, reload.outcome, {check: RELOAD_CHECK, ...reload});
    const matrixOutcome = matrix.mixed.length || matrix.cells.some(cell => cell.outcome === "failed") ? "failed"
      : matrix.cells.every(cell => cell.outcome === "passed") ? "passed" : "unexecuted";
    scenario(SCENARIOS.matrix, matrixOutcome, {declared: RUNTIME_MATRIX, cells: matrix.cells, mixed: matrix.mixed});

    Object.assign(report, summarize(report.scenarios));
    report.status = report.qualified ? "qualified" : "not qualified";
  } catch (error) {
    report.status = "failed";
    report.failure = error.stack;
  }
  report.completedAt = new Date().toISOString();
  save();
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const report = await qualifyArtifact(parseArgs(process.argv.slice(2)));
  console.log(JSON.stringify({report: path.join(report.work, "report.json"), status: report.status, counts: report.counts,
    matrix: report.scenarios.find(s => s.scenario === SCENARIOS.matrix)?.evidence.cells.map(c => `${c.platform} ${c.node}: ${c.outcome}`)}, null, 2));
  if (!report.qualified) process.exitCode = 1;
}
