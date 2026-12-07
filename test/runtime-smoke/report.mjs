// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const rootDir = fileURLToPath(new URL("../../", import.meta.url));

// Suffixes of the Node smoke targets that must pass before a report is public evidence.
// The require(esm) row also carries the runetree/extend single-instance check.
export const NODE_SMOKE_ENTRIES = [
  "(dist/index.js ESM)",
  "(require(ESM) dist/index.js)",
  "(dist/runetree.esm.js)",
  "web-only-vm-isolate (dist/runetree.umd.js)",
];

export function packageVersion() {
  return JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version;
}

export function buildSmokeReport(results) {
  return {
    generatedAt: new Date().toISOString(),
    platform: `${process.platform}-${process.arch}`,
    hostNode: process.version,
    packageVersion: packageVersion(),
    summary: {
      passedTargets: results.filter((result) => result.status !== "skipped" && result.ok).length,
      failedTargets: results.filter((result) => result.status !== "skipped" && !result.ok).length,
      skippedTargets: results.filter((result) => result.status === "skipped").length,
    },
    results,
  };
}

export function writeSmokeReport(results, reportPath = join(rootDir, "tmp/runtime-smoke/report.json")) {
  const report = buildSmokeReport(results);
  mkdirSync(dirname(reportPath), {recursive: true});
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  return {report, reportPath};
}

export function nodeSmokeGaps(report) {
  const results = Array.isArray(report?.results) ? report.results : [];
  const gaps = [];
  for (const entry of NODE_SMOKE_ENTRIES) {
    const hit = results.find((result) => result?.target === entry || result?.target?.endsWith?.(entry));
    if (!hit) {
      gaps.push(`missing ${entry}`);
    } else if (hit.status === "skipped" || !hit.ok) {
      gaps.push(`failed ${hit.target}`);
    }
  }
  return gaps;
}
