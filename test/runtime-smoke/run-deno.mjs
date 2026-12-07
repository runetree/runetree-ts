// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Run with: deno run --allow-read test/runtime-smoke/run-deno.mjs
import * as distEsm from "../../dist/index.js";
import * as bundledEsm from "../../dist/runetree.esm.js";
import {runSmokeSuite} from "./suite.mjs";

const denoVer = typeof Deno !== "undefined" ? Deno.version.deno : "unknown";
const results = [
  runSmokeSuite(distEsm, `deno-${denoVer} (dist/index.js ESM)`),
  runSmokeSuite(bundledEsm, `deno-${denoVer} (dist/runetree.esm.js)`),
];

console.log(JSON.stringify(results));
if (results.some((r) => !r.ok)) {
  Deno.exit(1);
}
