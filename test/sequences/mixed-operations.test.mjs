// SPDX-License-Identifier: Apache-2.0
import {expect,test} from "vitest";
import {generateTrace,ROUTINE_SEEDS,EXTENDED_SEEDS} from "./generate.mjs";
import {FAMILIES} from "./model.mjs";
import {runTrace,validateTrace} from "./run.mjs";
import {runWithEvidence} from "./evidence.mjs";

test.each(ROUTINE_SEEDS)("mixed operations preserve the independent model and retained identities, seed %i", seed=>{
  const trace=generateTrace(seed,100),report=runWithEvidence(trace);
  expect(report.operations).toBe(100);
  expect(report.reloads).toBe(10);
  for(const family of FAMILIES){
    expect(report.counts[family].accepted,`${family} accepted`).toBeGreaterThan(0);
    expect(report.counts[family].rejected,`${family} rejected`).toBeGreaterThan(0);
  }
  expect(report.counts.transaction.noop).toBeGreaterThan(0);
  expect(report.rollbacks).toBeGreaterThanOrEqual(4);
  expect(report.metadataOnly).toBeGreaterThan(0);expect(report.silentNoops).toBeGreaterThan(0);
});

test("routine and extended profile budgets are explicit without executing the extended profile",()=>{
  expect(ROUTINE_SEEDS).toHaveLength(20);expect(new Set(ROUTINE_SEEDS).size).toBe(20);
  expect(EXTENDED_SEEDS).toHaveLength(200);expect(new Set(EXTENDED_SEEDS).size).toBe(200);
  const extended=generateTrace(EXTENDED_SEEDS[0],500);
  expect(extended.operations).toHaveLength(500);expect(validateTrace(extended)).toBe(extended);
});

test("seed generation and replay preserve the exact command log",()=>{
  const first=generateTrace(42,100),second=generateTrace(42,100),longer=generateTrace(42,101);
  expect(second).toEqual(first);
  expect(longer.operations.slice(0,100)).toEqual(first.operations);
  const encoded=JSON.stringify(first),report=runTrace(first);
  expect(JSON.stringify(first)).toBe(encoded);
  expect(runTrace(JSON.parse(encoded))).toEqual(report);
});
