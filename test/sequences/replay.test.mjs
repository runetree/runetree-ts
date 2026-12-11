// SPDX-License-Identifier: Apache-2.0
import {expect,test} from "vitest";
import {fileURLToPath} from "node:url";
import {loadTrace,runWithEvidence} from "./evidence.mjs";

test("saved indexed moves and nested rollback replay preserves original objects",()=>{
  const trace=loadTrace(fileURLToPath(new URL("./replays/retained-indexed-rollback.json",import.meta.url)));
  const report=runWithEvidence(trace);
  expect(report.operations).toBe(7);
  expect(report.counts.transaction.rejected).toBe(2);
});

if(process.env.RUNETREE_SEQUENCE_REPLAY)test("requested sequence log replays without generation",()=>{
  const trace=loadTrace(process.env.RUNETREE_SEQUENCE_REPLAY);
  const report=runWithEvidence(trace,{minimize:process.env.RUNETREE_SEQUENCE_MINIMIZE==="1",
    ...(process.env.RUNETREE_SEQUENCE_FAILURE_DIR?{failureDirectory:process.env.RUNETREE_SEQUENCE_FAILURE_DIR}:{})});
  console.log(JSON.stringify({kind:"sequence-replay",seed:report.seed,operations:report.operations,counts:report.counts,reloads:report.reloads}));
});
