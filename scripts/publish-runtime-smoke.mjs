// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Refresh docs/releases/runtime-support.md from smoke evidence.
//
//   node scripts/publish-runtime-smoke.mjs --ingest tmp/runtime-smoke/report.json --check-self
//   node scripts/publish-runtime-smoke.mjs --evidence-dir tmp/runtime-evidence --require 22.13 --require 24
//
// --ingest copies a report into the evidence directory only when the four Node entries passed.
// Skipped targets stay in the JSON and are omitted from the public page.
// --require fails unless a recorded run on that Node line passed those four entries.

import {mkdirSync, readdirSync, readFileSync, writeFileSync} from "node:fs";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {nodeSmokeGaps} from "../test/runtime-smoke/report.mjs";

const rootDir = fileURLToPath(new URL("../", import.meta.url));
const pagePath = join(rootDir, "docs/releases/runtime-support.md");

function parseArgs(argv) {
  const requireLines = [];
  let ingest = null;
  let evidenceDir = join(rootDir, "evidence/runtime-evidence");
  let outPath = pagePath;
  let checkSelf = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--ingest") {
      ingest = argv[index + 1];
      index += 1;
    } else if (arg === "--evidence-dir") {
      evidenceDir = resolve(rootDir, argv[index + 1]);
      index += 1;
    } else if (arg === "--require") {
      requireLines.push(argv[index + 1]);
      index += 1;
    } else if (arg === "--out") {
      outPath = resolve(rootDir, argv[index + 1]);
      index += 1;
    } else if (arg === "--check-self") {
      checkSelf = true;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (ingest !== null && !ingest) {
    throw new Error("--ingest requires a report path.");
  }
  for (const line of requireLines) {
    if (!/^\d+(?:\.\d+)?$/.test(line ?? "")) {
      throw new Error("--require expects a Node major or major.minor, such as 24 or 22.13.");
    }
  }
  return {ingest, evidenceDir, outPath, requireLines, checkSelf};
}

function readReport(file) {
  const report = JSON.parse(readFileSync(file, "utf8"));
  if (!report || typeof report.hostNode !== "string" || !Array.isArray(report.results)) {
    throw new Error(`Smoke report is missing hostNode or results: ${file}`);
  }
  return report;
}

export function nodeLine(version) {
  const match = /^v(\d+)\.(\d+)\./.exec(version);
  if (!match) {
    throw new Error(`Unrecognized Node version: ${version}`);
  }
  return {major: Number(match[1]), minor: Number(match[2]), label: `${match[1]}.${match[2]}`};
}

function lineMatches(version, required) {
  const line = nodeLine(version);
  const [major, minor] = required.split(".").map(Number);
  return minor === undefined ? line.major === major : line.major === major && line.minor === minor;
}

function evidenceFileName(report) {
  const node = report.hostNode.replace(/[^0-9A-Za-z._-]/g, "_");
  const platform = String(report.platform ?? "unknown").replace(/[^0-9A-Za-z._-]/g, "_");
  return `${node}-${platform}.json`;
}

function listJson(dir) {
  const files = [];
  for (const entry of readdirSync(dir, {withFileTypes: true})) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listJson(full));
    } else if (entry.isFile() && entry.name.endsWith(".json")) {
      files.push(full);
    }
  }
  return files;
}

export function loadEvidence(evidenceDir) {
  mkdirSync(evidenceDir, {recursive: true});
  return listJson(evidenceDir).sort().map((file) => readReport(file));
}

function confirmingReports(reports, required) {
  return reports.filter((report) => lineMatches(report.hostNode, required) && nodeSmokeGaps(report).length === 0);
}

function passedRows(reports) {
  const rows = [];
  for (const report of reports) {
    for (const result of report.results) {
      if (result?.status === "skipped" || !result?.ok) {
        continue;
      }
      rows.push({
        target: result.target,
        checks: `${result.passed}/${result.total}`,
        node: report.hostNode,
        platform: report.platform,
        packageVersion: report.packageVersion ?? "unknown",
        recorded: report.generatedAt,
      });
    }
  }
  rows.sort((a, b) => a.node.localeCompare(b.node) || a.target.localeCompare(b.target));
  return rows;
}

export function renderSupportPage(reports) {
  const floorLines = ["22.13", "24"];
  const floorRows = floorLines.map((line) => {
    const found = confirmingReports(reports, line);
    if (found.length === 0) {
      return `| ${line} | Not recorded | No complete smoke report is recorded for this Node line. |`;
    }
    const evidence = found.map((report) => `\`${report.hostNode}\` on \`${report.platform}\`, package ${report.packageVersion ?? "unknown"}, ${report.generatedAt}`).join("<br>");
    return `| ${line} | Confirmed | ${evidence} |`;
  });
  const rows = passedRows(reports);
  const entryTable = rows.length === 0
    ? "No passed entry is recorded yet."
    : [
      "| Target | Checks | Node | Platform | Package | Recorded |",
      "| --- | --- | --- | --- | --- | --- |",
      ...rows.map((row) => `| ${row.target} | ${row.checks} | ${row.node} | ${row.platform} | ${row.packageVersion} | ${row.recorded} |`),
    ].join("\n");

  return `---
title: Supported runtimes and smoke evidence
description: Node.js 22.13+ runtime floor and passed smoke test entries across platforms and bundles.
section: releases
keywords: [runtime, node, esm, require, smoke, ci, platform, linux, windows]
---

# Supported runtimes

Node.js 22.13 is the minimum for \`runetree\` (\`engines.node\` is \`>=22.13\`). Node 22.12 can load this package with \`require()\`, and it still prints Node's experimental \`require(esm)\` warning. This package does not claim 22.12.

\`runetree/extend\` is supported. On Node, the \`require(ESM)\` smoke entry checks that \`require()\` and \`import()\` of \`runetree\` are the same module instance as \`runetree/extend\`.

See [Extending RuneTree](../trees/extending.md) and [Compatibility](../reference/compatibility.md) for the maintained extension contract.

A row below is a passed smoke entry. Skipped runtimes are left out. A skip is not a pass.

## Floor

| Node | Status | Evidence |
| --- | --- | --- |
${floorRows.join("\n")}

The four Node entries are \`dist/index.js\` (ESM), \`require(esm)\` of that file (with the \`runetree/extend\` identity check), \`dist/runetree.esm.js\`, and \`dist/runetree.umd.js\` in a web-only \`vm\` isolate.

There is no separate CommonJS bundle. CommonJS code calls \`require("runetree")\`, which Node 22.13 and later load as ESM through \`require(esm)\`; the second entry covers it.

## Passed entries

${entryTable}

## How this page is produced

\`pnpm run test:smoke\` builds \`dist\`, runs the Node smoke, and refreshes this page from \`evidence/runtime-evidence/\`. \`pnpm run test:smoke:all\` does the same after the full smoke, so installed browsers, Bun, and Deno are recorded when they pass.

The repository contains a CI definition in \`.github/workflows/library.yml\`. It is configured to type-check and run repository tests (excluding corpus suites), staged package qualification and lifecycle packing on Linux and Windows with Node 24 and pinned pnpm. Runtime jobs consume the same digest-identified Linux archive on Linux Node 22.13.0, Linux Node 24 and Windows Node 24 without rebuilding it. The runtime evidence gate rejects missing targets and mixed archive/version/commit identities. The workflow definition alone is not a passing hosted run.
`;
}

function ingest(file, evidenceDir, checkSelf) {
  const report = readReport(resolve(rootDir, file));
  if (checkSelf) {
    const host = `${process.platform}-${process.arch}`;
    if (report.hostNode !== process.version || report.platform !== host) {
      throw new Error(`Report host ${report.hostNode} on ${report.platform} does not match ${process.version} on ${host}.`);
    }
  }
  const gaps = nodeSmokeGaps(report);
  if (gaps.length > 0) {
    throw new Error(`Node smoke is not public evidence:\n${gaps.join("\n")}`);
  }
  mkdirSync(evidenceDir, {recursive: true});
  const destination = join(evidenceDir, evidenceFileName(report));
  writeFileSync(destination, JSON.stringify(report, null, 2));
  console.log(`Recorded ${destination}`);
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.checkSelf && !options.ingest) {
    throw new Error("--check-self requires --ingest.");
  }
  if (options.ingest) {
    ingest(options.ingest, options.evidenceDir, options.checkSelf);
  }
  const reports = loadEvidence(options.evidenceDir);
  mkdirSync(dirname(options.outPath), {recursive: true});
  writeFileSync(options.outPath, renderSupportPage(reports));
  console.log(`Wrote ${options.outPath}`);
  const missing = options.requireLines.filter((line) => confirmingReports(reports, line).length === 0);
  if (missing.length > 0) {
    throw new Error(`Missing confirmed Node smoke for: ${missing.join(", ")}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
