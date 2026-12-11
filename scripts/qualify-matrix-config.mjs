// Copied to the stage root. No broad suite discovery, test-name filters, or parallel batches.
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
const job = JSON.parse(readFileSync(process.env.RTJ_BATCH_JOB, "utf8"));
if (job.kind === "audit") assert.match(job.auditFile, /^qualification\/examples\/[A-Za-z0-9_-][A-Za-z0-9_.-]*\.test\.mjs$/);
export default {root: fileURLToPath(new URL("./", import.meta.url)),
  resolve: {alias: {"runetree-under-test": job.runtimeEntry}},
  test: {include: [job.kind === "audit" ? job.auditFile : "batch/qualify-matrix-worker.test.mjs"],
    environment: "node", globals: false, isolate: true, maxWorkers: 1,
    setupFiles: ["batch/setup.mjs"], testTimeout: 60_000, hookTimeout: 60_000}};
