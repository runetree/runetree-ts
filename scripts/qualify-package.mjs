// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import assert from "node:assert/strict";
import {cp, mkdir, mkdtemp, readFile, writeFile, realpath, symlink, access} from "node:fs/promises";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import path from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath, pathToFileURL} from "node:url";
import {rollup} from "rollup";
import Ajv from "ajv";
import ts from "typescript";
import {createConfig} from "../rollup.config.js";

const root = fileURLToPath(new URL("../", import.meta.url));
function run(executable, args, cwd) {
  const timeout = 120_000;
  const result = spawnSync(executable, args, {cwd, encoding: "utf8", timeout,
    env: {...process.env, NODE_PATH: ""}, maxBuffer: 8 * 1024 * 1024});
  const command = `${executable} ${args.join(" ")}`;
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  if (result.error?.code === "ETIMEDOUT")
    throw new Error(`Timed out after ${timeout} ms: ${command}\n${output}`, {cause: result.error});
  if (result.error)
    throw new Error(`Could not run ${command}\n${output}`, {cause: result.error});
  assert.equal(result.status, 0, `${command}\n${output}`);
  return result.stdout;
}

export async function qualifyPackage({nodes = [process.execPath], lifecycle = false, seedStage} = {}) {
  // Keep stale-output checks on the clean run's exact source snapshot, even if
  // another editor changes the checkout while the two builds are running.
  const sourceRoot = seedStage ?? root;
  const packageManager = process.env.npm_execpath;
  assert.ok(packageManager, "Run via pnpm run test:package or npm run test:package.");
  const isJavaScriptCli = /\.[cm]?js$/i.test(packageManager);
  const packExecutable = isJavaScriptCli ? process.execPath : packageManager;
  const packArgs = isJavaScriptCli ? [packageManager] : [];
  // SDJ_QUALIFY_DIR (absolute or repo-relative) relocates the retained run folders; default tmp/package-qualification.
  const parent = path.resolve(root, process.env.SDJ_QUALIFY_DIR || "tmp/package-qualification"); await mkdir(parent, {recursive: true});
  const workspace = await mkdtemp(path.join(parent, "run-")), stage = path.join(workspace, "package"),
    dist = path.join(stage, "dist"),
    consumer = await mkdtemp(path.join(tmpdir(), "runetree-packed-consumer-"));
  // Unique directories prevent replacing an earlier qualified archive.
  const artifacts = path.resolve(root, "../_tarballs", path.basename(workspace));
  await mkdir(stage); await mkdir(artifacts, {recursive: true});
  // Every run starts empty. Neither existing dist nor other working-tree outputs are removed or packed.
  await cp(path.join(sourceRoot, "README.md"), path.join(stage, "README.md")).catch(error => {
    if (error.code === "ENOENT")
      throw new Error("Package qualification requires the root README.md.", {cause: error});
    throw error;
  });
  for (const name of ["package.json", "LICENSE", "COPYRIGHT", "CHANGELOG.md", "SECURITY.md", "src", "docs"])
    await cp(path.join(sourceRoot, name), path.join(stage, name), {recursive: true});
  await mkdir(path.join(stage, "examples"));
  for (const name of ["runeStructures.rtj", "projectWorkspace.rtj", "indexedReadingQueue.rtj"])
    await cp(path.join(sourceRoot, "examples", name), path.join(stage, "examples", name));
  const parsedConfig = ts.readConfigFile(path.join(sourceRoot, "tsconfig.json"), ts.sys.readFile);
  assert.equal(parsedConfig.error, undefined);
  const tsconfig = parsedConfig.config;
  if (!lifecycle) tsconfig.compilerOptions.incremental = false;
  await writeFile(path.join(stage, "tsconfig.json"), JSON.stringify(tsconfig));
  if (lifecycle) {
    for (const name of ["scripts", "rollup.config.js", "pnpm-workspace.yaml"])
      await cp(path.join(sourceRoot, name), path.join(stage, name), {recursive: true});
    await symlink(path.join(root, "node_modules"), path.join(stage, "node_modules"), process.platform === "win32" ? "junction" : "dir");
    // Canary development files must never enter the published archive.
    for (const name of ["journal/private.md", "tmp/private-report.json", ".idea/workspace.xml", ".env", ".npmrc"] ) {
      await mkdir(path.dirname(path.join(stage, name)), {recursive: true});
      await writeFile(path.join(stage, name), "# development-only canary\n");
    }
    if (seedStage) {
      await cp(path.join(seedStage, "dist"), dist, {recursive: true});
      await cp(path.join(seedStage, "tsconfig.tsbuildinfo"), path.join(stage, "tsconfig.tsbuildinfo"));
      await writeFile(path.join(dist, "obsolete-phase2.js"), "stale module");
      await writeFile(path.join(dist, "runetree.umd.js.map"), "stale development map");
      await writeFile(path.join(dist, "index.js"), "throw Error('stale entry');");
    }
  } else {
    run(process.execPath, [path.join(root, "node_modules/typescript/bin/tsc"), "-p", path.join(stage, "tsconfig.json")], root);
    const config = createConfig({minForProd: true, outputDirectory: dist,
      sourceDirectory: path.join(stage, "src"), tsconfig: path.join(stage, "tsconfig.json")}), {output, ...input} = config;
    const bundle = await rollup(input);
    try { for (const target of output) await bundle.write(target); } finally { await bundle.close(); }
    await cp(path.join(root, "src/schema"), path.join(dist, "schema"), {recursive: true});
    await cp(path.join(root, "src/errors"), path.join(dist, "errors"), {recursive: true});
  }
  const packLog = run(packExecutable,
    [...packArgs, "pack", ...(lifecycle ? [] : ["--ignore-scripts"]), "--json", "--pack-destination", artifacts], stage);
  await writeFile(path.join(workspace, "pack-output.txt"), packLog);
  // npm lifecycle output can precede the JSON array; pnpm returns an object.
  const jsonStart = packLog.search(/^[\[{]/m);
  assert.notEqual(jsonStart, -1, "Missing pack JSON");
  const packOutput = JSON.parse(packLog.slice(jsonStart));
  const pack = Array.isArray(packOutput) ? packOutput[0] : packOutput;
  const archive = path.resolve(artifacts, pack.filename), bytes = await readFile(archive);
  const integrity = "sha512-" + createHash("sha512").update(bytes).digest("base64");
  // npm reports integrity in its pack output, while pnpm can omit it.
  if (pack.integrity !== undefined) assert.equal(pack.integrity, integrity);
  assert.ok(!pack.files.some(file => file.path === "dist/runetree.cjs.js" || file.path === "dist/runetree.cjs"));
  const manifest = JSON.parse(await readFile(path.join(stage, "package.json"))), packageDir = path.join(consumer, "node_modules/runetree");
  for (const name of [manifest.main, manifest.module, manifest.types, manifest.typings, manifest.unpkg, "README.md",
    "dist/runetree.esm.js", "dist/schema/runetree-schema.json", "dist/schema/rune-set-schema.json", "dist/errors/error-rules.json",
    "LICENSE", "COPYRIGHT", "CHANGELOG.md", "SECURITY.md", "docs/rune-structures.md", "docs/rune-rule-matrix.md", "docs/rtj-format.md", "docs/runtime-support.md",
    "examples/runeStructures.rtj",
    "examples/projectWorkspace.rtj", "examples/indexedReadingQueue.rtj"])
    assert.ok(pack.files.some(file => file.path === name), `Missing advertised file ${name}`);
  const members = run("tar", ["-tf", archive], consumer).trim().split(/\r?\n/);
  for (const member of members)
    assert.ok(member.startsWith("package/") && !member.split(/[\\/]/).includes("..") && !member.includes(":"), `Unsafe archive member: ${member}`);
  await writeFile(path.join(consumer, "package.json"), '{"type":"module","private":true}');
  if (lifecycle) {
    const isPnpm = /pnpm/i.test(packageManager);
    run(packExecutable, [...packArgs, ...(isPnpm
      ? ["add", "--offline", "--ignore-scripts", "--ignore-workspace", "--lockfile=false", archive]
      : ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", "--package-lock=false", archive])], consumer);
  } else {
    await mkdir(packageDir, {recursive: true});
    run("tar", ["-xf", archive, "-C", packageDir, "--strip-components=1"], consumer);
  }
  assert.ok(!pack.files.some(file => /(^|\/)(?:spec|test|reports|baselines|journal|tmp|node_modules|\.idea|\.git|\.vscode)(?:\/|$)|(^|\/)(?:\.env(?:\..*)?|\.npmrc|.*\.iml)$/.test(file.path)), "Conformance/development/private assets leaked into library package");
  assert.ok(!pack.files.some(file => ["dist/obsolete-phase2.js", "dist/runetree.umd.js.map", "docs/documentation-plan.md"].includes(file.path)));
  const advertised = new Set(manifest.sideEffects ?? []);
  function collect(value) {
    if (typeof value === "string") advertised.add(value);
    else for (const child of Object.values(value)) collect(child);
  }
  collect(manifest.exports);
  for (const target of advertised) await access(path.join(packageDir, target));
  for (const name of ["runetree.esm.js", "runetree.umd.js"]) {
    const text = await readFile(path.join(packageDir, "dist", name), "utf8");
    assert.ok(text.includes("SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph") && text.includes("SPDX-License-Identifier: Apache-2.0"));
    assert.ok(!text.includes("sourceMappingURL="));
  }
  const packedManifest = JSON.parse(await readFile(path.join(packageDir, "package.json"), "utf8"));
  for (const field of ["dependencies", "optionalDependencies", "peerDependencies"])
    assert.deepEqual(Object.keys(packedManifest[field] ?? {}), [], `Unexpected runtime dependencies in ${field}`);
  let maps = 0;
  for (const file of pack.files.filter(file => file.path.endsWith(".map"))) {
    const mapFile = path.join(packageDir, file.path), map = JSON.parse(await readFile(mapFile));
    for (const source of map.sources) {
      const target = path.resolve(path.dirname(mapFile), map.sourceRoot || "", source);
      assert.ok(target.startsWith(packageDir + path.sep), `Map source escapes package: ${file.path}: ${source}`);
      await readFile(target);
    }
    maps++;
  }
  const ajv = new Ajv({logger: false, coerceTypes: false, useDefaults: false, removeAdditional: false});
  assert.deepEqual(await readFile(path.join(packageDir, "dist/schema/SHA256SUMS")), await readFile(path.join(stage, "src/schema/SHA256SUMS")));
  for (const name of ["rune-set-schema.json", "runetree-schema.json"]) {
    const source = await readFile(path.join(stage, "src/schema", name)), packed = await readFile(path.join(packageDir, "dist/schema", name));
    assert.deepEqual(packed, source); ajv.addSchema(JSON.parse(packed));
  }
  // Convert the small catalog fixture used by the packed consumer to the shipped wire format.
  const publicApi = await import(pathToFileURL(path.join(packageDir, "dist/index.js")).href),
    extensionApi = await import(pathToFileURL(path.join(packageDir, "dist/extend.js")).href), {RuneTree} = publicApi;
  assert.equal(publicApi.VERSION, manifest.version);
  assert.equal(publicApi.RuneFieldType.UUID_V7, "uuid-v7");
  const v7Value = "017F22E2-79B0-7CC3-98C4-DC0C0C07398F";
  const v7Document = {$id: publicApi.RUNETREE_SCHEMA[0], rtInfo: publicApi.createInfoJD("uuid-v7.rtj"),
    runeSet: {$id: publicApi.RUNE_SET_SCHEMA, rtInfo: publicApi.createInfoJD("uuid_v7_package"),
      fields: [{id: 2, key: "eventId", type: "uuid-v7", required: true}],
      runes: [{id: 1, name: "entry", fields: [2], parentIds: [0]}]},
    data: [{rune: 1, stave: "root", eventId: v7Value}]};
  assert.equal(ajv.getSchema(publicApi.RUNETREE_SCHEMA[0])(v7Document), true);
  const v7Loaded = publicApi.tryCreatePortableRuneTree(v7Document);
  assert.equal(v7Loaded.ok, true);
  assert.equal(v7Loaded.value.data[0].getKey("eventId").value, v7Value);
  assert.equal(v7Loaded.value.data[0].setKey("eventId", "00000000-0000-0000-0000-000000000000").ok, false);
  assert.equal(v7Loaded.value.data[0].getKey("eventId").value, v7Value);

  assert.equal(publicApi.RUNE_SET_SCHEMA, "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json");
  const errorRules = JSON.parse(await readFile(path.join(packageDir, "dist/errors/error-rules.json"), "utf8")).rules,
    errorCodes = new Set(Object.values(publicApi.RuneTreeErrorCode));
  assert.deepEqual(await readFile(path.join(packageDir, "dist/errors/error-rules.json")), await readFile(path.join(stage, "src/errors/error-rules.json")));
  for (const [rule, entry] of Object.entries(errorRules))
    assert.ok(entry.class !== undefined || errorCodes.has(entry.code), `Unknown error code for rule ${rule}`);
  assert.deepEqual(publicApi.RUNETREE_SCHEMA, ["https://schemas.runetree.dev/rtj/v1/runetree-schema.json"]);
  for (const name of ["runeStructures.rtj", "projectWorkspace.rtj", "indexedReadingQueue.rtj"]) {
    const input = JSON.parse(await readFile(path.join(packageDir, "examples", name), "utf8"));
    assert.equal(ajv.getSchema(publicApi.RUNETREE_SCHEMA[0])(input), true, `Example schema: ${name}`);
    assert.equal(publicApi.tryCreatePortableRuneTree(input).ok, true, `Example runtime: ${name}`);
  }
  await writeFile(path.join(consumer, "package.json"), '{"type":"module","private":true}');
  await writeFile(path.join(consumer, "consumer.mts"), 'import {RuneTree,tryParsePortableRuneTree} from "runetree"; declare const tree:RuneTree; void tree; void tryParsePortableRuneTree;');
  await writeFile(path.join(consumer, "tsconfig.json"), JSON.stringify({compilerOptions:{strict:true,noEmit:true,skipLibCheck:false,types:[],lib:["ES2022","DOM"],module:"NodeNext",moduleResolution:"NodeNext",target:"ES2022"},files:["consumer.mts"]}));
  run(process.execPath, [path.join(root, "node_modules/typescript/bin/tsc"), "-p", path.join(consumer, "tsconfig.json")], consumer);
  await writeFile(path.join(consumer, "consumer.mjs"), 'import assert from "node:assert/strict";import {readFileSync} from "node:fs";import {createRequire} from "node:module";import * as api from "runetree";import * as extend from "runetree/extend";const require=createRequire(import.meta.url);const cjs=require("runetree");assert.equal(cjs.VERSION,api.VERSION);assert.equal(cjs.RuneTree,api.RuneTree);assert.ok(Object.keys(extend).length);const sample=readFileSync(new URL("./node_modules/runetree/examples/projectWorkspace.rtj",import.meta.url));assert.ok(api.tryParsePortableRuneTree(sample).ok);console.log(JSON.stringify({runtime:{node:process.versions.node,unicode:process.versions.unicode},results:[{entry:"esm",smoke:true},{entry:"cjs",smoke:true}]}));');
  const runtimes=[];
  for (const executable of [...new Set(await Promise.all(nodes.map(node => realpath(node))))]) runtimes.push(JSON.parse(run(executable,[path.join(consumer,"consumer.mjs")],consumer).trim()));
  const report = {workspace, stage, consumer, archive, lifecycle: lifecycle ? seedStage ? "stale" : "clean" : "disabled-staged-build",
    packageManager: {cli: packageManager, version: run(packExecutable, [...packArgs, "--version"], root).trim()},
    installation: lifecycle ? "offline archive install with consumer lifecycle scripts disabled" : "archive extraction",
    node: process.version, sha256: createHash("sha256").update(bytes).digest("hex"),
    integrity, package: manifest.name, version: manifest.version,
    runtimeDependencies: "none",
    exports: {application: Object.keys(publicApi).sort(), extension: Object.keys(extensionApi).sort()},
    examples: "three shipped examples passed schema and runtime validation",
    typescript: JSON.parse(await readFile(path.join(root, "node_modules/typescript/package.json"))).version,
    rollup: JSON.parse(await readFile(path.join(root, "node_modules/rollup/package.json"))).version,
    schemaBytes: "identical", declarations: "passed", sourceMaps: maps, files: pack.files, runtimes,
    browser: "not claimed"};
  await writeFile(path.join(workspace, "report.json"), JSON.stringify(report, null, 2));
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const nodes = [process.execPath];
  for (let index = 2; index < process.argv.length; index += 2) {
    assert.equal(process.argv[index], "--node"); assert.ok(process.argv[index + 1]); nodes.push(process.argv[index + 1]);
  }
  const report = await qualifyPackage({nodes});
  console.log(JSON.stringify({report: path.join(report.workspace, "report.json"), archive: report.archive,
    sha256: report.sha256, runtimes: report.runtimes.map(item => ({node: item.runtime.node, unicode: item.runtime.unicode,
      entries: item.results.length, smoke: true}))}, null, 2));
}
