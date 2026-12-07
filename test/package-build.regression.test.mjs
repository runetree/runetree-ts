// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterAll, beforeAll, expect, test} from "vitest";
import {spawnSync} from "node:child_process";
import {copyFileSync, mkdirSync, rmSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {isTempWorkspace, makeTempWorkspace} from "./temp-workspace.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
let output, build;
beforeAll(() => {
  // Compile current source independently of stale dist files and Vitest transforms.
  output = makeTempWorkspace(".review-build-");
  build = spawnSync(process.execPath, [join(root, "node_modules/typescript/bin/tsc"),
    "-p", join(root, "tsconfig.json"), "--incremental", "false",
    "--outDir", output, "--noEmitOnError", "false"],
  {cwd: root, encoding: "utf8", timeout: 30000});
  mkdirSync(join(output, "schema"));
  for (const name of ["runetree-schema.json", "rune-set-schema.json"]) {
    copyFileSync(join(root, "src/schema", name), join(output, "schema", name));
  }
}, 35000);

afterAll(() => {
  if (output && isTempWorkspace(output, ".review-build-")) {
    rmSync(output, {recursive: true, force: true});
  }
});

test("current package source passes TypeScript compilation", () => {
  expect(build.error).toBeUndefined();
  expect(build.status, build.stdout + build.stderr).toBe(0);
});

test("freshly emitted package loads in native Node ESM", () => {
  const url = pathToFileURL(join(output, "index.js")).href;
  const script = `const api = await import(${JSON.stringify(url)});
    if (typeof api.RuneTree !== 'function' || typeof api.tryCreateRuneTree !== 'function'
      || typeof api.tryCreatePortableRuneTree !== 'function') {
      throw new Error('Required public exports are missing');
    }`;
  const loaded = spawnSync(process.execPath, ["--input-type=module", "-e", script],
    {cwd: root, encoding: "utf8", timeout: 10000});
  expect(loaded.error).toBeUndefined();
  expect(loaded.status, loaded.stdout + loaded.stderr).toBe(0);
}, 15000); // above the 10s child-process timeout

test("native Node package enforces constraints and round-trips schema-valid documents", () => {
  const url = pathToFileURL(join(output, "index.js")).href;
  const script = `import assert from 'node:assert/strict';
    import {readFileSync} from 'node:fs';
    import Ajv from 'ajv';
    const {RuneTree, tryCreatePortableRuneTree} = await import(${JSON.stringify(url)});
    const input = JSON.parse(readFileSync('test/json/rtj/test-file-a.json', 'utf8'));
    input.runeSet.fields[0].constraint = {minLength: 1};
    const doc = new RuneTree(input);
    const target = doc.getBranch('/home/home_page1').value;
    const before = doc.toRTJ();
    assert.equal(target.setKey('title', '').ok, false);
    assert.deepEqual(doc.toRTJ(), before);
    assert.equal(target.setKey('title', 'Updated').ok, true);
    const saved = JSON.parse(JSON.stringify(doc));
    assert.deepEqual(new RuneTree(saved).toRTJ(), saved);
    assert.deepEqual(saved.runeSet.fields.find(field => field.id === 2).constraint,
      {minLength: 1});
    const ajv = new Ajv({logger: false});
    const description = JSON.parse(readFileSync(${JSON.stringify(join(output, "schema/rune-set-schema.json"))}, 'utf8'));
    const schema = JSON.parse(readFileSync(${JSON.stringify(join(output, "schema/runetree-schema.json"))}, 'utf8'));
    ajv.addSchema(description);
    assert.equal(ajv.getSchema(description.$id)(saved.runeSet), true);
    assert.equal(ajv.compile(schema)(saved), true);
    assert.deepEqual(tryCreatePortableRuneTree(saved).value.toRTJ(), saved);
    const legacy = {...input, description: input.runeSet}; delete legacy.runeSet;
    assert.equal(tryCreatePortableRuneTree(legacy).ok, false);
    const convenience = structuredClone(saved); delete convenience.data;
    assert.equal(tryCreatePortableRuneTree(convenience).ok, false);
    assert.doesNotThrow(() => new RuneTree(convenience));
    saved.data[0].branches[0].title = '';
    assert.throws(() => new RuneTree(saved));`;
  const loaded = spawnSync(process.execPath, ["--input-type=module", "-e", script],
    {cwd: root, encoding: "utf8", timeout: 10000});
  expect(loaded.error).toBeUndefined();
  expect(loaded.status, loaded.stdout + loaded.stderr).toBe(0);
}, 15000); // above the 10s child-process timeout
