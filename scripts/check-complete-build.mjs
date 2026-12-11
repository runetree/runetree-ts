// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Focused release-build check. No test discovery, corpus, packing or publication.
import assert from "node:assert/strict";
import {cp, mkdir, mkdtemp, readFile, readdir, symlink, writeFile, access} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const parent = path.join(root, "tmp/complete-build");
await mkdir(parent, {recursive: true});
const stage = await mkdtemp(path.join(parent, "run-"));
for (const name of ["package.json", "tsconfig.json", "rollup.config.js", "src", "scripts", "test/runtime-smoke"])
  await cp(path.join(root, name), path.join(stage, name), {recursive: true});
// Reuse installed tools, while all generated files stay in the isolated stage.
await symlink(path.join(root, "node_modules"), path.join(stage, "node_modules"), process.platform === "win32" ? "junction" : "dir");
const npm = process.env.npm_execpath;
assert.ok(npm, "Run via npm run test:build or pnpm run test:build");
function run(args) {
  const result = spawnSync(process.execPath, args, {cwd: stage, encoding: "utf8", timeout: 120_000, windowsHide: true});
  assert.ifError(result.error);
  assert.equal(result.status, 0, `${args.join(" ")}\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
}
async function list(directory, prefix = "") {
  const result = [];
  for (const entry of await readdir(directory, {withFileTypes: true})) {
    const name = prefix + entry.name;
    if (entry.isDirectory()) result.push(...await list(path.join(directory, entry.name), name + "/"));
    else result.push(name);
  }
  return result.sort();
}
const manifest = JSON.parse(await readFile(path.join(stage, "package.json"), "utf8"));
const banner = "SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph";
async function verify() {
  const targets = new Set([manifest.main, manifest.module, manifest.unpkg, manifest.types, manifest.typings]);
  function collect(value) {
    if (typeof value === "string") targets.add(value);
    else for (const child of Object.values(value)) collect(child);
  }
  collect(manifest.exports);
  for (const target of manifest.sideEffects ?? []) targets.add(target);
  for (const target of targets) await access(path.join(stage, target));
  for (const name of ["runetree-schema.json", "rune-set-schema.json", "SHA256SUMS"])
    assert.deepEqual(await readFile(path.join(stage, "dist/schema", name)), await readFile(path.join(stage, "src/schema", name)));
  assert.deepEqual(await readFile(path.join(stage, "dist/errors/error-rules.json")),
    await readFile(path.join(stage, "src/errors/error-rules.json")));
  const emitted = await list(path.join(stage, "dist"));
  for (const source of (await list(path.join(stage, "src"))).filter(name => name.endsWith(".ts"))) {
    const stem = source.slice(0, -3);
    for (const suffix of [".js", ".js.map", ".d.ts", ".d.ts.map"]) assert.ok(emitted.includes(stem + suffix), `Missing ${stem + suffix}`);
    // Module maps reference the shipped src/ files instead of embedding them (inlineSources: false).
    const map = JSON.parse(await readFile(path.join(stage, "dist", stem + ".js.map"), "utf8"));
    assert.ok(!map.sourcesContent, `Inline sources for ${source}`);
    for (const ref of map.sources) await access(path.resolve(path.dirname(path.join(stage, "dist", stem)), map.sourceRoot || "", ref));
  }
  assert.ok(!emitted.includes("runetree.cjs"), "No CJS bundle: require(\"runetree\") loads the ESM build");
  for (const bundle of ["runetree.esm.js", "runetree.umd.js"]) {
    const text = await readFile(path.join(stage, "dist", bundle), "utf8");
    assert.ok(text.includes(banner) && text.includes("SPDX-License-Identifier: Apache-2.0"), `Missing banner in ${bundle}`);
    assert.ok(!emitted.includes(bundle + ".map") && !text.includes("sourceMappingURL="), `Production bundle map: ${bundle}`);
  }
  const output = run(["test/runtime-smoke/run-node.mjs"]);
  const report = JSON.parse(await readFile(path.join(stage, "tmp/runtime-smoke/report.json"), "utf8"));
  assert.equal(report.packageVersion, manifest.version);
  assert.equal(report.results.length, 4);
  assert.ok(report.results.every(result => result.ok));
  // Smoke validates identity across imports; also ensure emitted version matches metadata.
  run(["--input-type=module", "-e", `import {VERSION} from './dist/index.js'; if(VERSION!==${JSON.stringify(manifest.version)}) throw Error('VERSION mismatch')`]);
  return {files: emitted, smoke: report.results.map(({target, passed, total}) => ({target, passed, total})), output};
}
console.log(`Isolated build: ${stage}`);
run([npm, "run", "build"]);
const clean = await verify();
await writeFile(path.join(stage, "dist/obsolete-phase1.js"), "stale output");
await writeFile(path.join(stage, "dist/runetree.umd.js.map"), "stale development map");
await writeFile(path.join(stage, "dist/index.js"), "throw Error('stale entry');");
// Retain valid build-info to exercise the clean-before-incremental-compile contract.
await access(path.join(stage, "tsconfig.tsbuildinfo"));
run([npm, "run", "build"]);
const stale = await verify();
assert.deepEqual(stale.files, clean.files, "Stale output survived the complete build");
const report = {stage, node: process.version, version: manifest.version, cleanBuild: "passed", staleBuild: "passed", files: stale.files.length, smoke: stale.smoke, fixtureRuns: "not run"};
await writeFile(path.join(stage, "phase1-report.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
