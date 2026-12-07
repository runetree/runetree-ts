// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Two ordinary lifecycle-enabled packs. No corpus discovery or publication.
import assert from "node:assert/strict";
import {writeFile, cp} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {qualifyPackage} from "./qualify-package.mjs";
import {exportCiPackage} from "./ci-release.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const results = [];
for (const state of ["clean", "stale"]) {
  console.log(`Checking ${state} lifecycle-enabled pack...`);
  const report = await qualifyPackage({lifecycle: true, seedStage: results[0]?.stage});
  const docs = spawnSync(process.execPath, [path.join(root, "scripts/check-compatibility-doc.mjs"),
    "--artifact", report.archive, "--sha256", report.sha256, "--version", report.version],
  {cwd: root, encoding: "utf8", timeout: 120_000, windowsHide: true});
  assert.ifError(docs.error);
  assert.equal(docs.status, 0, docs.stdout + docs.stderr);
  report.documentation = JSON.parse(docs.stdout.trim());
  // Exercise every bundle from the extracted archive, not the prepack source tree.
  const installed = path.join(report.consumer, "node_modules/runetree");
  await cp(path.join(root, "test/runtime-smoke"), path.join(installed, "test/runtime-smoke"), {recursive: true});
  // Call the exported runner explicitly: pnpm's installed package is a symlink,
  // so a realpath-based main-module guard need not match process.argv[1].
  const smokeUrl = pathToFileURL(path.join(installed, "test/runtime-smoke/run-node.mjs")).href;
  const smoke = spawnSync(process.execPath, ["--input-type=module", "-e",
    `const {runNodeTargets}=await import(${JSON.stringify(smokeUrl)});console.log(JSON.stringify(await runNodeTargets()));`],
    {cwd: report.consumer, encoding: "utf8", timeout: 60_000, windowsHide: true});
  assert.ifError(smoke.error);
  assert.equal(smoke.status, 0, smoke.stdout + smoke.stderr);
  const evidence = JSON.parse(smoke.stdout.trim());
  assert.equal(evidence.length, 4);
  assert.ok(evidence.every(result => result.ok));
  report.smoke = evidence.map(({target, passed, total}) => ({target, passed, total}));
  report.corpus = "not run";
  await writeFile(path.join(report.workspace, "report.json"), JSON.stringify(report, null, 2) + "\n");
  results.push(report);
}
assert.deepEqual(results[1].files.map(file => file.path).sort(), results[0].files.map(file => file.path).sort());
const summary = results.map(({workspace, archive, sha256, integrity, lifecycle, version, packageManager, node, documentation, smoke}) =>
  ({report: path.join(workspace, "report.json"), archive, sha256, integrity, lifecycle, version, packageManager, node, documentation, smoke}));
await writeFile(path.join(results[1].workspace, "lifecycle-summary.json"), JSON.stringify(summary, null, 2) + "\n");
if (process.env.RUNETREE_CI_ARTIFACT_DIR) {
  await exportCiPackage(results[1], path.resolve(root, process.env.RUNETREE_CI_ARTIFACT_DIR));
}
console.log(JSON.stringify(summary, null, 2));
