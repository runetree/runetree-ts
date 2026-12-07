// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {rollup} from "rollup";
import resolve from "@rollup/plugin-node-resolve";
import {mkdirSync, writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";

const output = fileURLToPath(new URL("../../tmp/workload/browser.html", import.meta.url));
const bundle = await rollup({
  input: fileURLToPath(new URL("./browser.mjs", import.meta.url)),
  plugins: [resolve({browser: true})],
});

try {
  const {output: [chunk]} = await bundle.generate({format: "iife"});
  mkdirSync(fileURLToPath(new URL("../../tmp/workload", import.meta.url)), {recursive: true});
  writeFileSync(output, `<!doctype html>
<meta charset="utf-8">
<title>RuneTree Typical Workload Profile (Browser)</title>
<style>body{font:16px system-ui;margin:32px;max-width:1100px}pre{white-space:pre-wrap;background:#f5f5f5;padding:16px;border-radius:6px}button{padding:10px 16px;font-size:15px}</style>
<h1>RuneTree Typical Workload Profile (Browser Main Thread)</h1>
<p>Runs realistic T1–T4 editor workloads (50 to 5,000 records) and adversarial upload checks directly through the public ESM API on this browser's main thread.</p>
<button>Run workload profile</button> <a hidden download="runetree-browser-workload.json">Download JSON report</a>
<pre>Click "Run workload profile" to begin.</pre>
<script>${chunk.code.replaceAll("</script", "<\\/script")}</script>
`);
} finally {
  await bundle.close();
}

console.log(output);
