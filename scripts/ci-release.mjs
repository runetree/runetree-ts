// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Transfer exact qualified bytes between CI jobs; never build, fetch or publish.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {cp, mkdir, mkdtemp, readFile, readdir, writeFile} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {buildSmokeReport, nodeSmokeGaps} from "../test/runtime-smoke/report.mjs";
import {renderSupportPage} from "./publish-runtime-smoke.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const json = async file => JSON.parse(await readFile(file, "utf8"));
const writeJson = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + "\n");

export async function exportCiPackage(report, directory) {
  const bytes = await readFile(report.archive);
  assert.equal(digest(bytes), report.sha256, "Qualified archive digest mismatch");
  const integrity = "sha512-" + createHash("sha512").update(bytes).digest("base64");
  assert.equal(integrity, report.integrity, "Qualified archive integrity mismatch");
  const identity = {name: report.package, version: report.version, sha256: report.sha256, integrity,
    commit: process.env.GITHUB_SHA ?? null, archive: "package.tgz"};
  await mkdir(directory, {recursive: true});
  await writeFile(path.join(directory, identity.archive), bytes);
  await writeJson(path.join(directory, "identity.json"), identity);
  await writeJson(path.join(directory, "qualification.json"), report);
  return identity;
}

// Declared runtime/platform matrix shared by the CI evidence gate and scripts/qualify-artifact.mjs.
export const RUNTIME_MATRIX = Object.freeze([
  {platform: "linux-x64", node: "^v22\\.13\\.0$"},
  {platform: "linux-x64", node: "^v24\\."},
  {platform: "win32-x64", node: "^v24\\."},
]);

export function validateRuntimeEvidence(reports, identity) {
  for (const report of reports) {
    assert.equal(report.packageVersion, identity.version, "Mixed package versions");
    assert.equal(report.artifactSha256, identity.sha256, "Mixed archive digests");
    assert.equal(report.commit ?? null, identity.commit ?? null, "Mixed source commits");
    assert.deepEqual(nodeSmokeGaps(report), [], "Incomplete Node smoke report");
    assert.ok(report.results.every(row => row.status === "skipped" ||
      (row.ok && row.total > 0 && row.passed === row.total && !row.failed)), "Incomplete smoke checks");
  }
  for (const {platform, node} of RUNTIME_MATRIX)
    assert.ok(reports.some(report => report.platform === platform && new RegExp(node).test(report.hostNode)),
      `Missing runtime evidence: ${platform} ${node}`);
}

function run(executable, args, cwd) {
  const result = spawnSync(executable, args, {cwd, encoding: "utf8", timeout: 60_000, windowsHide: true});
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result.stdout;
}

export async function smokeCiPackage(directory, output) {
  const identity = await json(path.join(directory, "identity.json"));
  assert.equal(identity.archive, "package.tgz", "Unexpected artifact filename");
  const archive = path.resolve(directory, identity.archive), bytes = await readFile(archive);
  assert.equal(digest(bytes), identity.sha256, "Downloaded archive digest mismatch");
  assert.equal("sha512-" + createHash("sha512").update(bytes).digest("base64"), identity.integrity);
  if (process.env.GITHUB_SHA) assert.equal(identity.commit, process.env.GITHUB_SHA, "Wrong workflow commit");
  const expected = await json(path.join(root, "package.json"));
  assert.equal(identity.name, expected.name);
  assert.equal(identity.version, expected.version);
  await mkdir(output, {recursive: true});
  const consumer = await mkdtemp(path.join(output, "consumer-"));
  for (const member of run("tar", ["-tf", archive], consumer).trim().split(/\r?\n/))
    assert.ok(member.startsWith("package/") && !member.split(/[\\/]/).includes("..") && !member.includes(":"), "Unsafe archive member");
  run("tar", ["-xf", archive, "-C", consumer, "--strip-components=1"], consumer);
  const manifest = await json(path.join(consumer, "package.json"));
  assert.equal(manifest.name, identity.name);
  assert.equal(manifest.version, identity.version);
  await cp(path.join(root, "test/runtime-smoke"), path.join(consumer, "test/runtime-smoke"), {recursive: true});
  const url = pathToFileURL(path.join(consumer, "test/runtime-smoke/run-node.mjs")).href;
  const results = JSON.parse(run(process.execPath, ["--input-type=module", "-e",
    `const {runNodeTargets}=await import(${JSON.stringify(url)});console.log(JSON.stringify(await runNodeTargets()));`], consumer));
  const report = {...buildSmokeReport(results), artifactSha256: identity.sha256, commit: identity.commit};
  await writeJson(path.join(output, "smoke.json"), report);
  assert.deepEqual(nodeSmokeGaps(report), [], "Archive smoke failed");
  assert.ok(results.every(result => result.ok && result.total > 0 && result.passed === result.total));
  return report;
}

async function smokeReports(directory) {
  const reports = [];
  for (const entry of await readdir(directory, {withFileTypes: true})) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) reports.push(...await smokeReports(file));
    else if (entry.name === "smoke.json") reports.push(await json(file));
  }
  return reports;
}

export async function mergeCiEvidence(directory, artifactDirectory, output) {
  const identity = await json(path.join(artifactDirectory, "identity.json"));
  const reports = await smokeReports(directory);
  validateRuntimeEvidence(reports, identity);
  await mkdir(output, {recursive: true});
  await writeJson(path.join(output, "evidence.json"), {identity, reports});
  const page = renderSupportPage(reports).replace("# Supported runtimes", "# Supported runtimes\n\n"
    + `Package: \`${identity.name}@${identity.version}\`. Archive SHA-256: \`${identity.sha256}\`.\n`
    + `Source commit: \`${identity.commit ?? "local (no hosted provenance)"}\`.`);
  await writeFile(path.join(output, "runtime-support.md"), page);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [command, first, second, third] = process.argv.slice(2);
  if (command === "export" && first && second && !third)
    await exportCiPackage(await json(first), path.resolve(second));
  else if (command === "smoke" && first && second && !third) {
    const report = await smokeCiPackage(path.resolve(first), path.resolve(second));
    console.log(JSON.stringify({report: path.resolve(second, "smoke.json"), node: report.hostNode,
      platform: report.platform, version: report.packageVersion, sha256: report.artifactSha256, summary: report.summary}, null, 2));
  }
  else if (command === "merge" && first && second && third)
    await mergeCiEvidence(path.resolve(first), path.resolve(second), path.resolve(third));
  else throw new Error("Usage: ci-release.mjs export REPORT OUT | smoke ARTIFACT OUT | merge REPORTS ARTIFACT OUT");
}
