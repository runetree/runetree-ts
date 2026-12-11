// SPDX-License-Identifier: Apache-2.0
// Explicit configuration only. Never part of the routine suite.
import {expect,test} from "vitest";
import {EXTENDED_SEEDS,generateTrace} from "./generate.mjs";
import {FAMILIES} from "./model.mjs";
import {runWithEvidence} from "./evidence.mjs";

test.each(EXTENDED_SEEDS)("extended mixed sequences preserve the model, seed %i",seed=>{
  const report=runWithEvidence(generateTrace(seed,500));
  expect(report.operations).toBe(500);
  for(const family of FAMILIES){expect(report.counts[family].accepted).toBeGreaterThan(0);expect(report.counts[family].rejected).toBeGreaterThan(0);}
},30000);
