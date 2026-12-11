// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {fileURLToPath} from "node:url";
import {runSmokeSuite} from "./suite.mjs";
import {writeSmokeReport} from "./report.mjs";

/** A finalized RuneSet from canonical RTJ v1 parts, built through the public API under test. */
function canonicalRuneSet(api, name, fields, runes) {
  return api.tryCreateRuneSet({$id: api.RUNE_SET_SCHEMA, rtInfo: api.createInfoJD(name), fields, runes}).unwrap();
}

export async function runNodeTargets() {
  const results = [];

  // 1. Compiled ESM entry (package "import" entry: dist/index.js)
  const distEsm = await import("../../dist/index.js");
  results.push(runSmokeSuite(distEsm, `node-${process.version} (dist/index.js ESM)`));

  // 1b. Native Node require(esm) on dist/index.js — confirms CJS callers share one module instance
  //     (no dual-package hazard with ESM or runetree/extend).
  const require = createRequire(import.meta.url);
  const distRequiredEsm = require("../../dist/index.js");
  const extendRequired = require("../../dist/extend.js");
  const reqEsmRes = runSmokeSuite(distRequiredEsm, `node-${process.version} (require(ESM) dist/index.js)`);
  const identityStart = performance.now();
  try {
    const sameClasses =
      distRequiredEsm.RuneTree === distEsm.RuneTree &&
      distRequiredEsm.RuneSet === distEsm.RuneSet &&
      distRequiredEsm.RuneTreeError === distEsm.RuneTreeError;
    if (!sameClasses) {
      throw new Error("require(ESM) and import() returned different class instances (dual-package hazard)");
    }
    const rs = canonicalRuneSet(distRequiredEsm, "identityCheck", [
      {id: 2, key: "name", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}}
    ], [
      {id: 1, name: "item", fields: [2]}
    ]);
    const doc = new distEsm.RuneTree(rs);
    if (!extendRequired.isNativeDefinition(rs) || !extendRequired.isNativeData(doc)) {
      throw new Error("isNativeDefinition/isNativeData failed across require() and import() boundary");
    }
    reqEsmRes.checks.push({
      name: "single-instance-import-require-extend-identity",
      ok: true,
      durationMs: Number((performance.now() - identityStart).toFixed(3)),
    });
    reqEsmRes.passed += 1;
    reqEsmRes.total += 1;
  } catch (error) {
    reqEsmRes.checks.push({
      name: "single-instance-import-require-extend-identity",
      ok: false,
      durationMs: Number((performance.now() - identityStart).toFixed(3)),
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    });
    reqEsmRes.failed += 1;
    reqEsmRes.total += 1;
    reqEsmRes.ok = false;
  }
  results.push(reqEsmRes);

  // 2. Rollup bundled ESM (dist/runetree.esm.js)
  const bundledEsm = await import("../../dist/runetree.esm.js");
  results.push(runSmokeSuite(bundledEsm, `node-${process.version} (dist/runetree.esm.js)`));

  // No CJS bundle: CommonJS callers use require("runetree"), which Node 22.13+ loads through require(esm) (entry 1b).

  // 3. Strict Web/WinterCG-like vm isolate (no process, Buffer, window, require, or Node globals).
  // Node's vm contexts inherit host-realm constructors when globals are passed directly, so we
  // wrap structuredClone and TextEncoder to return in-realm values (matching a real Worker/Browser realm).
  const umdCode = readFileSync(fileURLToPath(new URL("../../dist/runetree.umd.js", import.meta.url)), "utf8");
  const suiteCode = readFileSync(fileURLToPath(new URL("./suite.mjs", import.meta.url)), "utf8")
    .replace("export function runSmokeSuite", "function runSmokeSuite");

  const hostEncoder = new TextEncoder();
  const webGlobals = {
    console,
    TextDecoder,
    __hostEncode: (str) => hostEncoder.encode(str),
    __hostStructuredClone: (val) => structuredClone(val),
    crypto: globalThis.crypto,
    URL,
    performance,
    reportError: typeof globalThis.reportError === "function" ? globalThis.reportError : undefined,
  };
  const context = vm.createContext(webGlobals);
  vm.runInContext(`
    globalThis.self = globalThis;
    globalThis.TextEncoder = class TextEncoder {
      encode(input = "") {
        return new Uint8Array(__hostEncode(input));
      }
    };
    function reRealm(value) {
      if (value === null || typeof value !== "object") return value;
      if (Array.isArray(value)) return Array.from(value, reRealm);
      if (ArrayBuffer.isView(value)) return new Uint8Array(value);
      const out = Object.getPrototypeOf(value) === null ? Object.create(null) : {};
      for (const key of Object.keys(value)) {
        out[key] = reRealm(value[key]);
      }
      return out;
    }
    globalThis.structuredClone = (value) => reRealm(__hostStructuredClone(value));
  `, context, {filename: "vm-web-realm-shim.js"});
  vm.runInContext(umdCode, context, {filename: "runetree.umd.js"});
  vm.runInContext(suiteCode, context, {filename: "suite.mjs"});
  const vmResultJson = vm.runInContext(
    `JSON.stringify(runSmokeSuite(globalThis.runetree, "web-only-vm-isolate (dist/runetree.umd.js)"))`,
    context,
  );
  results.push(JSON.parse(vmResultJson));

  return results;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const results = await runNodeTargets();
  const {reportPath} = writeSmokeReport(results);
  console.log(`Report written to: ${reportPath}`);
  for (const res of results) {
    console.log(`${res.ok ? "PASS" : "FAIL"} ${res.target}: ${res.passed}/${res.total}`);
    for (const check of res.checks.filter((c) => !c.ok)) {
      console.error(`  - ${check.name}: ${check.error}`);
    }
  }
  if (results.some((r) => !r.ok)) {
    process.exit(1);
  }
}
