// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {spawnSync} from "node:child_process";
import {mkdirSync, writeFileSync} from "node:fs";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {capacityScenarios, measureCapacity} from "./scenarios.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const childIndex = process.argv.indexOf("--case");
if (childIndex !== -1) {
  const api = await import("../../dist/internal.js");
  const scenario = capacityScenarios.find(entry => entry.name === process.argv[childIndex + 1]);
  if (!scenario) throw new Error("Unknown scenario");
  global.gc?.();
  const result = measureCapacity(api, scenario, () => process.memoryUsage().heapUsed);
  process.stdout.write(JSON.stringify(result));
  process.exit(0);
}

const output = join(root, "tmp/capacity/node-report.json");
const rows = [];
for (const scenario of capacityScenarios) {
  const samples = [];
  for (let repeat = 0; repeat < 3; repeat++) {
    const run = spawnSync(process.execPath, ["--expose-gc", "--max-old-space-size=512",
      fileURLToPath(import.meta.url), "--case", scenario.name],
    {cwd: root, encoding: "utf8", timeout: 20000, maxBuffer: 1024 * 1024});
    if (run.error || run.status !== 0) {
      samples.push({error: String(run.error ?? run.stderr), status: run.status});
      break;
    }
    samples.push(JSON.parse(run.stdout));
  }
  rows.push({scenario, samples});
  const ok = samples.filter(sample => !sample.error);
  const median = key => ok.map(sample => sample[key]).sort((a, b) => a - b)[Math.floor(ok.length / 2)];
  console.log(scenario.name, ok.length ? JSON.stringify({nodes: ok[0].nodes,
    utf8Bytes: ok[0].utf8Bytes,
    constructMs: median("constructMs"), exportMs: median("exportMs"), reloadMs: median("reloadMs")}) : "FAILED/BOUNDED OUT");
}
mkdirSync(dirname(output), {recursive: true});
writeFileSync(output, JSON.stringify({runtime: process.version, platform: process.platform,
  generatedAt: new Date().toISOString(), samplesPerScenario: 3, timeoutMs: 20000,
  heapCapMiB: 512, notes: "Isolated cold samples. Heap deltas are not retained/peak memory. Input and output coexist. No absolute performance assertions.", rows}, null, 2));
console.log(`Report: ${output}`);
