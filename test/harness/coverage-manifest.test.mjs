// SPDX-License-Identifier: Apache-2.0
import fs from "node:fs";
import {expect, test} from "vitest";
import {inspectCoverage} from "../../scripts/check-core-coverage.mjs";
import {RuneFieldType} from "../../src/core/statics.ts";
import {AllowedFieldConstraints} from "../../src/core/constraints.ts";

const read = () => JSON.parse(fs.readFileSync(new URL("../coverage-manifest.json", import.meta.url), "utf8"));
test("manifest vocabulary tracks native user types and supported constraint keywords", () => {
  const manifest = read();
  const types = [...new Set(Object.values(RuneFieldType))].filter(t => t !== "stave" && t !== "rune");
  expect([...manifest.fieldTypes].sort()).toEqual(types.sort());
  expect(manifest.requirements.filter(e => e.area === "constraints").map(e => e.id.slice("constraints.".length)).sort())
    .toEqual([...AllowedFieldConstraints].sort());
});
test("coverage manifest references resolve without claiming execution or hiding gaps", () => {
  const result = inspectCoverage(read());
  expect(result.errors).toEqual([]);
  expect(result.executionClaim).toBe(false);
  expect(result.mandatoryGaps).toEqual(["compatibility.artifact"]);
  expect(result.mapped).toBe(59);
  expect(result.scenarioGaps).toHaveLength(2);
  expect(result.pendingExecutions).toEqual([]);
  expect(result.mappedScenarios).toBeGreaterThan(result.mapped);
});
test.each(["duplicate", "missing file", "missing test", "missing config", "comment anchor", "traversal", "false pass", "missing type",
  "missing scenario", "hidden scenario gap", "scenario without evidence"])(
  "coverage inspection rejects %s", fault => {
    const manifest = read(), mapped = manifest.requirements.find(e => e.status === "mapped");
    if (fault === "duplicate") manifest.requirements.push(manifest.requirements[0]);
    if (fault === "missing file") mapped.caseReferences[0].file = "test/missing.test.mjs";
    if (fault === "missing test") mapped.caseReferences[0].test = "nonexistent test anchor";
    if (fault === "missing config") mapped.caseReferences[0].configuration = "vitest.missing.config.mjs";
    if (fault === "comment anchor") mapped.caseReferences[0].test = "SPDX-License-Identifier: Apache-2.0";
    if (fault === "traversal") mapped.caseReferences[0].file = "test/../../package.json";
    if (fault === "false pass") mapped.status = "passed";
    if (fault === "missing type") manifest.requirements = manifest.requirements.filter(e => e.id !== "values.uuid-v7");
    if (fault === "missing scenario") mapped.scenarioMappings.pop();
    if (fault === "hidden scenario gap") mapped.scenarioMappings[0].status = "gap";
    if (fault === "scenario without evidence") mapped.scenarioMappings[0].caseReferences = [];
    expect(inspectCoverage(manifest).errors.length).toBeGreaterThan(0);
  }
);
