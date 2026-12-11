// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterAll, beforeAll, expect, test} from "vitest";
import {spawnSync} from "node:child_process";
import {copyFileSync, mkdirSync, writeFileSync, rmSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {isTempWorkspace, makeTempWorkspace} from "./temp-workspace.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
let workspace, compiler, consumer, typedExact;
const tsc = args => spawnSync(process.execPath,
  [join(root, "node_modules/typescript/bin/tsc"), ...args],
  {cwd: root, encoding: "utf8", timeout: 30000});

beforeAll(() => {
  workspace = makeTempWorkspace(".consumer-contract-");
  const packageDir = join(workspace, "node_modules/runetree");
  // The workspace lives inside this repository; without its own package.json, 'runetree' would
  // self-resolve through the repository package to dist/ instead of the declarations built below.
  writeFileSync(join(workspace, "package.json"), JSON.stringify({name: "runetree-consumer-contract", private: true, type: "module"}));
  mkdirSync(packageDir, {recursive: true});
  copyFileSync(join(root, "package.json"), join(packageDir, "package.json"));
  compiler = tsc(["-p", join(root, "tsconfig.json"), "--incremental", "false",
    "--declaration", "--emitDeclarationOnly", "--outDir", join(packageDir, "dist")]);
  copyFileSync(join(root, "test/types/consumer.mts"), join(workspace, "consumer.mts"));
  writeFileSync(join(workspace, "tsconfig.json"), JSON.stringify({compilerOptions: {
    strict: true, noEmit: true, module: "NodeNext", moduleResolution: "NodeNext",
    target: "ES2022", skipLibCheck: false, types: []
  }, files: ["consumer.mts", "typed-model.mts", "resolved-rules-freeze-views.mts", "inferred-adds.mts"]}));
  copyFileSync(join(root, "test/types/typed-model.mts"), join(workspace, "typed-model.mts"));
  copyFileSync(join(root, "test/types/inferred-adds.mts"), join(workspace, "inferred-adds.mts"));
  copyFileSync(join(root, "test/types/resolved-rules-freeze-views.mts"), join(workspace, "resolved-rules-freeze-views.mts"));
  consumer = tsc(["-p", join(workspace, "tsconfig.json")]);
  writeFileSync(join(workspace, "tsconfig.exact.json"), JSON.stringify({compilerOptions: {
    strict: true, exactOptionalPropertyTypes: true, noUncheckedIndexedAccess: true, noEmit: true,
    module: "NodeNext", moduleResolution: "NodeNext", target: "ES2022", skipLibCheck: false, types: []
  }, files: ["typed-model.mts", "inferred-adds.mts"]}));
  typedExact = tsc(["-p", join(workspace, "tsconfig.exact.json")]);
}, 65000);

afterAll(() => {
  if (workspace && isTempWorkspace(workspace, ".consumer-contract-")) {
    rmSync(workspace, {recursive: true, force: true});
  }
});

test("public declarations build from current source", () => {
  expect(compiler.error).toBeUndefined();
  expect(compiler.status, compiler.stdout + compiler.stderr).toBe(0);
});
test("a strict consumer compiles supported contracts and rejects invalid ones", () => {
  expect(consumer.error).toBeUndefined();
  expect(consumer.status, consumer.stdout + consumer.stderr).toBe(0);
});
test("typed Description contracts hold with exactOptionalPropertyTypes", () => {
  expect(typedExact.error).toBeUndefined();
  expect(typedExact.status, typedExact.stdout + typedExact.stderr).toBe(0);
});
