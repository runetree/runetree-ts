// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {rollup} from "rollup";
import resolve from "@rollup/plugin-node-resolve";
import {mkdirSync, writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
const output = fileURLToPath(new URL("../../tmp/capacity/browser.html", import.meta.url));
const bundle = await rollup({input: fileURLToPath(new URL("./browser.mjs", import.meta.url)),
  plugins: [resolve({browser: true})]});
try {
  const {output: [chunk]} = await bundle.generate({format: "iife"});
  mkdirSync(fileURLToPath(new URL("../../tmp/capacity", import.meta.url)), {recursive: true});
  writeFileSync(output, `<!doctype html><meta charset="utf-8"><title>RuneTree capacity measurements</title>
<style>body{font:16px system-ui;margin:32px;max-width:1100px}pre{white-space:pre-wrap}button{padding:12px}</style>
<h1>RuneTree capacity measurements</h1><p>Runs bounded synchronous operations on this browser's main thread.
The page may pause during each operation. Results describe this device, not a universal capacity limit.
Heap readings may be unavailable. Copy or download the JSON for comparison with the Node report.</p>
<button>Run bounded scenarios</button> <a hidden download="runetree-browser-capacity.json">Download results</a><pre></pre>
<script>${chunk.code.replaceAll("</script", "<\\/script")}</script>`);
} finally { await bundle.close(); }
console.log(output);
