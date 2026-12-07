// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Run with: bun run test/runtime-smoke/run-bun.mjs
import * as distEsm from "../../dist/index.js";
import * as bundledEsm from "../../dist/runetree.esm.js";
import {runSmokeSuite} from "./suite.mjs";

const bunVer = typeof Bun !== "undefined" ? Bun.version : "unknown";
const results = [
  runSmokeSuite(distEsm, `bun-${bunVer} (dist/index.js ESM)`),
  runSmokeSuite(bundledEsm, `bun-${bunVer} (dist/runetree.esm.js)`),
];

console.log(JSON.stringify(results));
if (results.some((r) => !r.ok)) {
  process.exit(1);
}
