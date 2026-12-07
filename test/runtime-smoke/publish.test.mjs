// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {spawnSync} from "node:child_process";
import {mkdtempSync, readFileSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {expect, test} from "vitest";
import {nodeSmokeGaps} from "./report.mjs";
import {renderSupportPage} from "../../scripts/publish-runtime-smoke.mjs";

const entries = [
  "(dist/index.js ESM)",
  "(require(ESM) dist/index.js)",
  "(dist/runetree.esm.js)",
  "web-only-vm-isolate (dist/runetree.umd.js)",
];

function passed(target) {
  return {target, ok: true, passed: 9, total: 9, checks: []};
}

function reportFor(hostNode) {
  return {
    generatedAt: "2026-12-01T00:00:00.000Z",
    platform: `${process.platform}-${process.arch}`,
    hostNode,
    packageVersion: "0.7.3",
    results: [
      ...entries.map((entry) => passed(entry.startsWith("web-only") ? entry : `node-${hostNode} ${entry}`)),
      {target: "browser-firefox", status: "skipped", reason: "not installed"},
    ],
  };
}

test("public smoke page keeps passes and drops skips", () => {
  const report = reportFor(process.version);
  expect(nodeSmokeGaps(report)).toEqual([]);
  const page = renderSupportPage([report]);
  expect(page).toContain("node-" + process.version + " (dist/index.js ESM)");
  expect(page).toContain("| 9/9 |");
  expect(page).not.toContain("browser-firefox");
  expect(page).not.toContain("not installed");
  const line = process.version.startsWith("v22.13.") ? "22.13" : process.version.startsWith("v24.") ? "24" : null;
  if (line) {
    expect(page).toContain(`| ${line} | Confirmed |`);
  }
});

test("a Node line is confirmed only by a complete smoke report", () => {
  const incomplete = reportFor("v22.13.0");
  incomplete.results = incomplete.results.filter((result) => !String(result.target).includes("runetree.esm.js"));
  expect(nodeSmokeGaps(incomplete).length).toBeGreaterThan(0);
  const page = renderSupportPage([incomplete]);
  expect(page).toContain("| 22.13 | Not recorded |");
});

test("publish records evidence and rejects a missing floor", () => {
  const directory = mkdtempSync(join(tmpdir(), "runetree-smoke-"));
  const reportFile = join(directory, "report.json");
  const evidenceDir = join(directory, "evidence");
  const outFile = join(directory, "runtime-support.md");
  writeFileSync(reportFile, JSON.stringify(reportFor(process.version)));
  const script = fileURLToPath(new URL("../../scripts/publish-runtime-smoke.mjs", import.meta.url));
  const run = (args) => spawnSync(process.execPath, [script, ...args], {encoding: "utf8"});
  const recorded = run(["--ingest", reportFile, "--evidence-dir", evidenceDir, "--out", outFile, "--check-self"]);
  expect(recorded.status, recorded.stderr).toBe(0);
  const page = readFileSync(outFile, "utf8");
  expect(page).toContain("(dist/index.js ESM)");
  expect(page).not.toContain("browser-firefox");
  const missingFloor = run(["--evidence-dir", evidenceDir, "--out", outFile, "--require",
    process.version.startsWith("v22.13.") ? "24" : "22.13"]);
  expect(missingFloor.status).not.toBe(0);
  expect(missingFloor.stderr).toMatch(/Missing confirmed Node smoke/);
});
