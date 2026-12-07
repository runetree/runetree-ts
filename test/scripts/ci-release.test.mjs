// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterAll, expect, test} from "vitest";
import {createHash} from "node:crypto";
import {mkdir, mkdtemp, readFile, writeFile} from "node:fs/promises";
import path from "node:path";
import {exportCiPackage, mergeCiEvidence, smokeCiPackage, validateRuntimeEvidence} from "../../scripts/ci-release.mjs";
import {NODE_SMOKE_ENTRIES} from "../runtime-smoke/report.mjs";
import {isTempWorkspace, makeTempWorkspace} from "../temp-workspace.mjs";
import {rmSync} from "node:fs";

const workspace = makeTempWorkspace(".consumer-contract-");
afterAll(() => {
  if (isTempWorkspace(workspace, ".consumer-contract-")) rmSync(workspace, {recursive: true, force: true});
});
const identity = {name: "runetree", version: "0.9.3-pre-release-alpha", sha256: "a".repeat(64), commit: "commit-a"};
function reports() {
  return [["linux-x64", "v22.13.0"], ["linux-x64", "v24.16.0"], ["win32-x64", "v24.16.0"]]
    .map(([platform, hostNode]) => ({platform, hostNode, packageVersion: identity.version,
      artifactSha256: identity.sha256, commit: identity.commit,
      results: NODE_SMOKE_ENTRIES.map(target => ({target, ok: true, passed: 9, total: 9}))}));
}

test("runtime evidence requires the declared floor and both Node 24 platforms", () => {
  expect(() => validateRuntimeEvidence(reports(), identity)).not.toThrow();
  for (let index = 0; index < 3; index++)
    expect(() => validateRuntimeEvidence(reports().filter((_, position) => index !== position), identity)).toThrow(/Missing runtime evidence/);
  const wrongFloor = reports();
  wrongFloor[0].hostNode = "v22.14.0";
  expect(() => validateRuntimeEvidence(wrongFloor, identity)).toThrow(/Missing runtime evidence/);
});

test.each(["artifactSha256", "packageVersion", "commit"])("runtime gate rejects mixed %s", field => {
  const data = reports();
  data[1][field] = "different";
  expect(() => validateRuntimeEvidence(data, identity)).toThrow(/Mixed/);
});

test.each(["missing", "failed", "partial"])("runtime gate rejects %s checks", fault => {
  const data = reports();
  if (fault === "missing") data[0].results.pop();
  if (fault === "failed") data[0].results[0].ok = false;
  if (fault === "partial") data[0].results[0].passed--;
  expect(() => validateRuntimeEvidence(data, identity)).toThrow(/Incomplete/);
});

test("artifact handoff preserves exact bytes and rejects altered qualification identity", async () => {
  const directory = await mkdtemp(path.join(workspace, "export-"));
  const archive = path.join(directory, "input.tgz"), bytes = Buffer.from("archive identity test");
  await writeFile(archive, bytes);
  const report = {archive, package: "runetree", version: identity.version,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    integrity: "sha512-" + createHash("sha512").update(bytes).digest("base64")};
  const output = path.join(directory, "artifact");
  await exportCiPackage(report, output);
  expect(await readFile(path.join(output, "package.tgz"))).toEqual(bytes);
  await expect(exportCiPackage({...report, sha256: "b".repeat(64)}, output)).rejects.toThrow(/digest mismatch/);
  await expect(exportCiPackage({...report, integrity: "wrong"}, output)).rejects.toThrow(/integrity mismatch/);
  await writeFile(path.join(output, "package.tgz"), "altered download");
  await expect(smokeCiPackage(output, path.join(directory, "smoke"))).rejects.toThrow(/Downloaded archive digest mismatch/);
});

test("evidence merge excludes historical reports and writes digest-qualified output", async () => {
  const directory = await mkdtemp(path.join(workspace, "merge-")), artifact = path.join(directory, "artifact"), input = path.join(directory, "input");
  await mkdir(artifact);
  await mkdir(input);
  await writeFile(path.join(artifact, "identity.json"), JSON.stringify(identity));
  await writeFile(path.join(input, "historical.json"), JSON.stringify({packageVersion: "old"}));
  for (const [index, report] of reports().entries()) {
    const folder = path.join(input, String(index));
    await mkdir(folder);
    await writeFile(path.join(folder, "smoke.json"), JSON.stringify(report));
  }
  const output = path.join(directory, "output");
  await mergeCiEvidence(input, artifact, output);
  const merged = JSON.parse(await readFile(path.join(output, "evidence.json"), "utf8"));
  expect(merged.reports).toHaveLength(3);
  const page = await readFile(path.join(output, "runtime-support.md"), "utf8");
  expect(page).toContain(identity.sha256);
  expect(page).toContain("| 22.13 | Confirmed |");
  expect(page).not.toContain("package old");
});
