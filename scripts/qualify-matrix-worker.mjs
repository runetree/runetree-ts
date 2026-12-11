// Copied into an isolated stage and invoked only by an explicitly selected batch/plan command.
import {readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {test, expect, afterAll, vi} from "vitest";
import * as runtime from "runetree-under-test";
import {pathToFileURL} from "node:url";
import {planExample, registerExample, reportEntries} from "../qualification/registration.mjs";
import {createAdapter} from "../qualification/adapter.mjs";
import {caseId, titleFor} from "./qualify-matrix-core.mjs";
import assert from "node:assert/strict";

const job = JSON.parse(readFileSync(process.env.RTJ_BATCH_JOB, "utf8"));
// The neutral suite is read from the bound public-schemas checkout, never copied or rewritten.
const suite = file => import(pathToFileURL(path.join(job.rtjRoot, "conformance/suite", file)).href);
const {readFixtures} = await suite("fixtures.mjs"), {loadCases} = await suite("lib.mjs");
assert.equal(runtime.VERSION, job.packageVersion, "Archive runtime and manifest versions differ");
const selection = readFixtures(job.manifest, job.manifestSha256);
const rows = [];
const writeRows = () => writeFileSync(job.ledgerPath, JSON.stringify({rows}, null, 2) + "\n");
afterAll(writeRows);
function descriptor(row) {
  return {kind: "example", file: row.file, action: row.action, target: row.target ?? null,
    planningStatus: row.status === "excluded" ? "excluded" : row.status === "unresolved" ? "unresolved" : "planned",
    ...(row.reason ? {reason: row.reason, exclusionKind: row.exclusionKind} : {})};
}
function register(item, run, outcome = () => ({status: "passed"})) {
  test(titleFor(item), () => {
    const row = {id: item.id, status: "running"}; rows.push(row); writeRows();
    writeFileSync(job.progressPath, JSON.stringify({id: item.id, title: titleFor(item), phase: "running"}));
    try { run(); Object.assign(row, outcome()); }
    catch (error) { row.status = item.planningStatus === "unresolved" ? "unresolved" : "failed"; row.error = error?.stack ?? String(error); throw error; }
    finally {
      writeRows();
      writeFileSync(job.progressPath, JSON.stringify({id: item.id, title: titleFor(item), phase: row.status}));
    }
  });
}

if (job.mode === "plan") {
  test("enumerate targets without performing mutations", () => {
    const records = [];
    for (const example of selection.examples) {
      const file = path.basename(example.path), plan = planExample(readFileSync(example.absolute, "utf8"), file);
      if (Object.hasOwn(plan, "error")) throw plan.error;
      records.push({kind: "example", file, action: "load validation", target: null, planningStatus: "planned"});
      for (const row of plan.entries) {
        if (Object.hasOwn(row, "planningError")) throw row.planningError;
        records.push(descriptor(row));
      }
    }
    writeFileSync(job.recordsPath, JSON.stringify(records, null, 2) + "\n");
  });
} else if (job.kind === "baseline") {
  vi.setSystemTime(new Date(1800000000000));
  const context = await loadCases(selection.root, {contractRoot: job.rtjRoot}), adapter = createAdapter(runtime, context);
  for (const item of job.items) {
    const entry = context.manifest.cases.find(entry => entry.id === item.baselineId);
    let result;
    register(item, () => {
      expect(entry, "Pinned fixture case is present").toBeTruthy();
      result = adapter.assess(entry);
      expect(result.actual).toBe(entry.expected);
    }, () => ({status: "passed", actual: result.actual, expected: entry.expected, requirement: entry.requirement}));
  }
} else if (job.kind === "example") {
  const wanted = new Map(job.items.map(item => [item.id, item])), registered = new Set();
  for (const file of new Set(job.items.map(item => item.file))) {
    const example = selection.examples.find(entry => path.basename(entry.path) === file);
    if (!example) throw new Error("Example absent from pinned selection: " + file);
    const plan = planExample(readFileSync(example.absolute, "utf8"), file);
    plan.entries = plan.entries.filter(row => wanted.has(caseId(descriptor(row))));
    const validationId = caseId({kind: "example", file, action: "load validation", target: null});
    registerExample(plan, (name, run) => {
      const row = name === "load validation" ? plan.validation : plan.entries.find(row =>
        name === row.action + (row.target ? ` :: ${JSON.stringify(row.target)}` : ""));
      const id = name === "load validation" ? validationId : caseId(descriptor(row));
      const item = wanted.get(id);
      if (!item) return;
      registered.add(id); register(item, run);
    });
    for (const row of reportEntries(plan).filter(row => row.status === "excluded")) {
      const item = wanted.get(caseId(descriptor(row))); if (!item) continue;
      registered.add(item.id);
      register(item, () => {
        expect(row.exclusionKind).toBe("not_applicable"); expect(row.reason).toBe(item.reason);
      }, () => ({status: "excluded", reason: row.reason, exclusionKind: row.exclusionKind}));
    }
  }
  for (const item of job.items) if (!registered.has(item.id)) register(item, () => {throw new Error("Planned target disappeared");});
} else {
  throw new Error("Unsupported worker job; audit files use their own explicit include");
}
