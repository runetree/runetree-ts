// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Synthetic checks of the artifact command's accounting. No archive is extracted or executed here.
import {describe, expect, test} from "vitest";
import {RELOAD_CHECK, compareExportSurface, reloadOutcome, runtimeMatrixOutcome, summarize} from "../../scripts/qualify-artifact.mjs";
import {NODE_SMOKE_ENTRIES} from "../runtime-smoke/report.mjs";

const identity = {version: "9.9.9-test", sha256: "a".repeat(64), commit: null};
const smoke = (platform, hostNode, overrides = {}) => ({platform, hostNode, packageVersion: identity.version,
  artifactSha256: identity.sha256, commit: null, source: `${platform}-${hostNode}`,
  results: NODE_SMOKE_ENTRIES.map(entry => ({target: `node-${hostNode} ${entry}`, ok: true, passed: 2, failed: 0, total: 2,
    checks: [{name: RELOAD_CHECK, ok: true}, {name: "other", ok: true}]})), ...overrides});
const fullMatrix = () => [smoke("linux-x64", "v22.13.0"), smoke("linux-x64", "v24.1.0"), smoke("win32-x64", "v24.16.0")];

describe("artifact qualification accounting", () => {
  test("a complete single-identity matrix passes every cell", () => {
    const {cells, mixed} = runtimeMatrixOutcome(fullMatrix(), identity);
    expect(mixed).toEqual([]);
    expect(cells.map(cell => cell.outcome)).toEqual(["passed", "passed", "passed"]);
  });

  test("missing cells are unexecuted, not passed, and the floor is exact", () => {
    const {cells} = runtimeMatrixOutcome([smoke("win32-x64", "v24.16.0"), smoke("linux-x64", "v22.14.0")], identity);
    expect(cells.map(cell => cell.outcome)).toEqual(["unexecuted", "unexecuted", "passed"]);
  });

  test("mixed archive, version or commit identities are rejected and never fill a cell", () => {
    const reports = [smoke("linux-x64", "v22.13.0", {artifactSha256: "b".repeat(64)}),
      smoke("linux-x64", "v24.1.0", {packageVersion: "0.0.1"}), smoke("win32-x64", "v24.16.0", {commit: "deadbeef"})];
    const {cells, mixed} = runtimeMatrixOutcome(reports, identity);
    expect(mixed).toHaveLength(3);
    expect(cells.every(cell => cell.outcome === "unexecuted")).toBe(true);
  });

  test("a missing smoke target or failed check fails its cell", () => {
    const partial = smoke("linux-x64", "v22.13.0");
    partial.results.pop();
    const failing = smoke("linux-x64", "v24.1.0");
    failing.results[0] = {...failing.results[0], ok: false, passed: 1, failed: 1};
    const {cells} = runtimeMatrixOutcome([partial, failing, smoke("win32-x64", "v24.16.0")], identity);
    expect(cells.map(cell => cell.outcome)).toEqual(["failed", "failed", "passed"]);
    expect(cells[0].gaps).toEqual([`missing ${NODE_SMOKE_ENTRIES.at(-1)}`]);
  });

  test("export/reload requires the reload check on every executed target", () => {
    expect(reloadOutcome([], identity).outcome).toBe("unexecuted");
    expect(reloadOutcome(fullMatrix(), identity)).toMatchObject({outcome: "passed", checks: 12});
    const broken = smoke("win32-x64", "v24.16.0");
    broken.results[1].checks = [{name: "other", ok: true}];
    expect(reloadOutcome([broken], identity)).toMatchObject({outcome: "failed", failed: [broken.results[1].target]});
  });

  test("runtime and declared value exports must match in both directions", () => {
    expect(compareExportSurface(["a", "b"], ["b", "a"])).toEqual({undeclared: [], missing: []});
    expect(compareExportSurface(["a", "internal"], ["a", "promised"])).toEqual({undeclared: ["internal"], missing: ["promised"]});
  });

  test("counts stay separate and only all-passed qualifies", () => {
    expect(summarize([{outcome: "passed"}, {outcome: "unexecuted"}, {outcome: "failed"}]))
      .toEqual({counts: {passed: 1, failed: 1, unexecuted: 1, excluded: 0, unresolved: 0}, qualified: false});
    expect(summarize([{outcome: "passed"}]).qualified).toBe(true);
  });
});
