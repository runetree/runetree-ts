// Synthetic plans, fake runtime/fixtures and bounded synthetic child processes only. No RTJ fixtures are loaded.
import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, readdirSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {spawn} from "node:child_process";
import {buildPlan, validatePlan, caseId, titleFor, digest, evaluateBatch, aggregate, LIMIT_MS} from "../../scripts/qualify-matrix-core.mjs";
import {parseCli, runCapped, inspectBatch, runBatch, status, recover, auditFilesFor, validateArchiveListings} from "../../scripts/qualify-matrix.mjs";

const repo = fileURLToPath(new URL("../../", import.meta.url)), tmp = path.join(repo, "tmp"), temporary = [];
const env = {node: process.version, platform: process.platform, arch: process.arch};
const sample = index => ({kind: "example", file: "synthetic.rtj", action: "edit", target: {path: `/node_${index}`, field: "value", destination: null}, planningStatus: "planned"});
beforeEach(() => vi.useRealTimers());
afterEach(() => {
  for (const directory of temporary.splice(0)) {
    const absolute = path.resolve(directory);
    if (!absolute.startsWith(path.resolve(tmp) + path.sep) || !path.basename(absolute).startsWith("batch-selftest-")) throw Error("Unsafe test cleanup path");
    rmSync(absolute, {recursive: true, force: true});
  }
});
function workspace() {
  mkdirSync(tmp, {recursive: true}); const directory = mkdtempSync(path.join(tmp, "batch-selftest-")); temporary.push(directory); return directory;
}
function metadata(directory) {
  const input = path.join(directory, "input.txt"); writeFileSync(input, "synthetic input");
  return {identity: {archiveSha256: "a".repeat(64), fixturesSha256: "b".repeat(64), packageVersion: "synthetic-only"}, environment: env,
    bindings: {files: [{file: input, sha256: digest("synthetic input")}], trees: []},
    locations: {stage: directory, manifest: input, rtjRoot: path.join(directory, "rtj"), runtimeEntry: path.join(directory, "runtime.mjs"), vitestEntry: path.join(directory, "fake-vitest.mjs")}, requirementGaps: []};
}
function raw(items, overrides = {}) {
  return {success: true, numTotalTests: items.length, numPassedTests: items.length, numFailedTests: 0, numPendingTests: 0,
    testResults: [{assertionResults: items.map(item => ({fullName: titleFor(item), status: "passed"}))}], ...overrides};
}

test("plans use stable IDs and disjoint batches of at most 50 targets", () => {
  const items = Array.from({length: 123}, (_, index) => sample(index));
  const plan = buildPlan(items, {environment: env});
  expect(plan.batches.map(batch => batch.targets.length)).toEqual([50, 50, 23]);
  expect(new Set(plan.batches.flatMap(batch => batch.targets)).size).toBe(123);
  expect(buildPlan([...items].reverse(), {environment: env}).planId).toBe(plan.planId);
  expect(caseId({...sample(1), target: {destination: null, field: "value", path: "/node_1"}})).toBe(caseId(sample(1)));
  expect(validatePlan(plan)).toBe(plan);
  expect(() => buildPlan([sample(0), sample(0)], {})).toThrow();
  expect(() => buildPlan(items, {}, 51)).toThrow();
});

test.each(["plan hash", "deadline", "missing target", "duplicate target", "mixed layer"])("plans reject synthetic %s", fault => {
  const plan = buildPlan([sample(0), sample(1)], {});
  if (fault === "plan hash") plan.items[0].action = "changed";
  else {
    if (fault === "deadline") plan.maxDurationMs++;
    if (fault === "missing target") plan.batches[0].targets.pop();
    if (fault === "duplicate target") plan.batches[0].targets.push(plan.batches[0].targets[0]);
    if (fault === "mixed layer") plan.batches[0].kind = "audit";
    const {planId, ...body} = plan; plan.planId = digest(body);
  }
  expect(() => validatePlan(plan)).toThrow();
});

test("selection is always one batch; no all, wildcard, timeout override or implicit execution", async () => {
  const id = buildPlan([sample(0)], {}).batches[0].id;
  expect(parseCli([]).command).toBe("help");
  expect(parseCli(["resume", "--workspace", "w", "--batch", id]).options.batch).toBe(id);
  expect(parseCli(["status", "--workspace", "w", "--layer", "example", "--file", "toy.rtj"]).options.file).toBe("toy.rtj");
  for (const argv of [["run", "--workspace", "w"], ["run", "--workspace", "w", "--batch", "*"],
    ["run", "--workspace", "w", "--all"], ["run", "--workspace", "w", "--batch", id, "--timeout", "600000"],
    ["status", "--workspace", "w", "--retry"], ["run", "--workspace", "w", "--batch", id, "--batch", id]])
    expect(() => parseCli(argv)).toThrow();
  const sha = "c".repeat(64);
  expect(parseCli(["init", "--workspace", "w", "--artifact", "a.tgz", "--sha256", sha, "--fixtures-sha256", sha]).options["fixtures-sha256"]).toBe(sha);
  expect(() => parseCli(["init", "--workspace", "w", "--artifact", "a.tgz", "--sha256", sha])).toThrow("--fixtures-sha256");
  expect(() => parseCli(["init", "--workspace", "w", "--conformance-root", "x", "--artifact", "a.tgz", "--sha256", sha, "--fixtures-sha256", sha])).toThrow();
});

test.each(["missing row", "duplicate row", "unknown row", "missing test", "failed test", "pending", "unresolved", "bad exclusion"])(
  "receipt accounting refuses %s", fault => {
    const items = buildPlan([sample(0)], {}).items, report = raw(items), rows = [{id: items[0].id, status: "passed"}];
    if (fault === "missing row") rows.pop();
    if (fault === "duplicate row") rows.push({...rows[0]});
    if (fault === "unknown row") rows.push({id: "unknown", status: "passed"});
    if (fault === "missing test") report.testResults = [];
    if (fault === "failed test") report.testResults[0].assertionResults[0].status = "failed";
    if (fault === "pending") report.numPendingTests = 1;
    if (fault === "unresolved") rows[0].status = "unresolved";
    if (fault === "bad exclusion") Object.assign(rows[0], {status: "excluded", reason: "guess", exclusionKind: "not_applicable"});
    expect(evaluateBatch(items, report, rows).state).toBe("failed");
  });

test("exclusions retain proof and baseline verdicts and requirements must agree", () => {
  const plan = buildPlan([{...sample(0), planningStatus: "excluded", reason: "const", exclusionKind: "not_applicable"}], {});
  const result = evaluateBatch(plan.items, raw(plan.items), [{id: plan.items[0].id, status: "excluded", reason: "const", exclusionKind: "not_applicable"}]);
  expect(result.state).toBe("passed"); expect(result.counts.excluded).toBe(1); expect(result.counts.passed).toBe(0);
  const baseline = buildPlan([{kind: "baseline", baselineId: "toy.reject", expected: "reject", requirement: "toy"}], {}).items;
  expect(evaluateBatch(baseline, raw(baseline), [{id: baseline[0].id, status: "passed", expected: "reject", actual: "accept", requirement: "toy"}]).state).toBe("failed");
});

test("aggregation never qualifies missing, unverified, stale or failing evidence", () => {
  const plan = buildPlan([sample(0), {...sample(1), file: "other.rtj"}], {}, 1), results = new Map();
  const batch = plan.batches[0], item = plan.items.find(item => item.id === batch.targets[0]);
  results.set(batch.id, {...evaluateBatch([item], raw([item]), [{id: item.id, status: "passed"}]), verified: true});
  expect(aggregate(plan, results).qualified).toBe(false);
  for (const b of plan.batches) results.set(b.id, {state: "passed", verified: false, caseResults: []});
  expect(aggregate(plan, results).qualified).toBe(false);
  for (const b of plan.batches) {
    const i = plan.items.find(item => item.id === b.targets[0]); results.set(b.id, {state: "passed", verified: true, caseResults: [{id: i.id, outcome: "passed"}]});
  }
  expect(aggregate(plan, results).qualified).toBe(true);
  expect(aggregate(plan, results, ["different archive"]).qualified).toBe(false);
  expect(aggregate(plan, results).additiveTotal).toBeNull();
});

test("synthetic synchronous hangs are killed by the independent process deadline", async () => {
  const result = await runCapped(process.execPath, ["-e", "while(true){}"], {timeoutMs: 200});
  expect(result.timedOut).toBe(true); expect(result.code).not.toBe(0); expect(result.durationMs).toBeLessThan(8000);
  expect(LIMIT_MS).toBe(60_000);
  await expect(runCapped(process.execPath, [], {timeoutMs: 60_001})).rejects.toThrow();
}, 10000);

test("pre-cancelled requests spawn nothing and return interrupted", async () => {
  const directory = workspace(), output = path.join(directory, "must-not-exist");
  const controller = new AbortController(); controller.abort();
  const result = await runCapped(process.execPath, ["-e", `require('fs').writeFileSync(${JSON.stringify(output)},'wrong')`], {signal: controller.signal});
  expect(result.cancelled).toBe(true); expect(existsSync(output)).toBe(false);
});

test("deadline stops a synthetic grandchild as well as its parent", async () => {
  const directory = workspace(), heartbeat = path.join(directory, "heartbeat.txt");
  const grandchild = `const fs=require('fs');setInterval(()=>fs.writeFileSync(${JSON.stringify(heartbeat)},String(Date.now())),20);`;
  const parent = `const child=require('child_process').spawn(process.execPath,['-e',${JSON.stringify(grandchild)}],{stdio:'ignore'});console.log(child.pid);setInterval(()=>{},1000);`;
  const result = await runCapped(process.execPath, ["-e", parent], {timeoutMs: 800});
  expect(result.timedOut).toBe(true); expect(existsSync(heartbeat)).toBe(true);
  const before = readFileSync(heartbeat, "utf8");
  await new Promise(resolve => setTimeout(resolve, 120));
  const after = readFileSync(heartbeat, "utf8");
  if (after !== before) {try {process.kill(Number(result.stdout.trim()), "SIGKILL");} catch { /* Already exited. */ }}
  expect(after).toBe(before);
}, 10000);

function syntheticReceipt(directory, plan, batch, {state = "passed", pid = process.pid, complete = true} = {}) {
  const attempt = path.join(directory, "attempts", batch.id, "0001"); mkdirSync(attempt, {recursive: true});
  const items = plan.items.filter(item => batch.targets.includes(item.id));
  const started = {planId: plan.planId, batchId: batch.id, pid, deadlineNs: "1"};
  const job = {mode: "run", planId: plan.planId, batchId: batch.id, kind: batch.kind, items, packageVersion: plan.identity.packageVersion, manifest: plan.locations.manifest,
    manifestSha256: plan.identity.fixturesSha256, rtjRoot: plan.locations.rtjRoot, runtimeEntry: plan.locations.runtimeEntry,
    ledgerPath: path.join(attempt, "ledger.json"), progressPath: path.join(attempt, "progress.json"), stage: plan.locations.stage,
    controllerPid: pid, deadlineNs: "1", watchdogPath: path.join(attempt, "watchdog.json"), supervisorPath: path.join(attempt, "supervisor.json"),
    workerArgs: [plan.locations.vitestEntry, "run", "--config", path.join(plan.locations.stage, "batch.config.mjs"), "--reporter=json", "--outputFile", path.join(attempt, "vitest.json")]};
  writeFileSync(path.join(attempt, "started.json"), JSON.stringify(started));
  if (!complete) return attempt;
  const rows = items.map(item => ({id: item.id, status: "passed"})), processReport = {code: 0, timedOut: false, cancelled: false, error: null};
  for (const [name, data] of Object.entries({"job.json": job, "process.json": processReport, "vitest.json": raw(items), "ledger.json": {rows},
    "watchdog.json": {planId: plan.planId, batchId: batch.id, controllerPid: pid, code: 0, timedOut: false, cancelled: false}}))
    writeFileSync(path.join(attempt, name), JSON.stringify(data));
  const evaluation = evaluateBatch(items, raw(items), rows);
  const files = Object.fromEntries(readdirSync(attempt).map(file => [file, digest(readFileSync(path.join(attempt, file)))]));
  writeFileSync(path.join(attempt, "result.json"), JSON.stringify({...evaluation, state, planId: plan.planId, batchId: batch.id, files}));
  return attempt;
}

test("resume verifies saved raw reports and skips without launching a worker", async () => {
  const directory = workspace(), plan = buildPlan([sample(0), sample(1)], metadata(directory), 1);
  writeFileSync(path.join(directory, "plan.json"), JSON.stringify(plan));
  syntheticReceipt(directory, plan, plan.batches[0]);
  const result = await runBatch(directory, plan.batches[0].id);
  expect(result.skipped).toBe(true); expect(status(directory).batchStates).toEqual({passed: 1, pending: 1});
  expect(existsSync(path.join(directory, "lock.json"))).toBe(false);
});

test.each(["archive", "job", "raw", "missing hash", "identity"])("resume refuses changed %s evidence", async fault => {
  const directory = workspace(), plan = buildPlan([sample(0)], metadata(directory));
  writeFileSync(path.join(directory, "plan.json"), JSON.stringify(plan));
  const attempt = syntheticReceipt(directory, plan, plan.batches[0]);
  if (fault === "archive") writeFileSync(plan.bindings.files[0].file, "different input");
  if (fault === "job") writeFileSync(path.join(attempt, "job.json"), "{}");
  if (fault === "raw") writeFileSync(path.join(attempt, "vitest.json"), "{}");
  if (["missing hash", "identity"].includes(fault)) {
    const f = path.join(attempt, "result.json"), receipt = JSON.parse(readFileSync(f));
    if (fault === "missing hash") delete receipt.files["vitest.json"]; else receipt.planId = "other";
    writeFileSync(f, JSON.stringify(receipt));
  }
  await expect(runBatch(directory, plan.batches[0].id)).rejects.toThrow();
  expect(status(directory).qualified).toBe(false);
});

test("status is read-only; an abandoned attempt is interrupted and needs explicit retry", async () => {
  const directory = workspace(), plan = buildPlan([sample(0)], metadata(directory));
  writeFileSync(path.join(directory, "plan.json"), JSON.stringify(plan));
  const attempt = syntheticReceipt(directory, plan, plan.batches[0], {pid: 99999999, complete: false});
  const before = readdirSync(attempt); expect(status(directory).batchStates).toEqual({interrupted: 1});
  expect(readdirSync(attempt)).toEqual(before);
  await expect(runBatch(directory, plan.batches[0].id)).rejects.toThrow("--retry");
});

test("stale locks require the exact token and recovery executes nothing", () => {
  const directory = workspace(), plan = buildPlan([sample(0)], metadata(directory));
  writeFileSync(path.join(directory, "plan.json"), JSON.stringify(plan));
  const attempt = syntheticReceipt(directory, plan, plan.batches[0], {pid: 99999999, complete: false});
  const token = "12345678-1234-4234-8234-123456789abc";
  writeFileSync(path.join(directory, "lock.json"), JSON.stringify({token, planId: plan.planId, pid: 99999999, batchId: plan.batches[0].id, attempt}));
  expect(() => recover(directory, "12345678-1234-4234-8234-123456789abd")).toThrow();
  expect(recover(directory, token).state).toBe("recovered"); expect(existsSync(path.join(directory, "lock.json"))).toBe(false);
  expect(status(directory).batchStates).toEqual({interrupted: 1});
});

function toyWorkerWorkspace() {
  const directory = workspace(), meta = metadata(directory), stage = path.join(directory, "runner");
  const put = (file, text) => {const target = path.join(stage, file); mkdirSync(path.dirname(target), {recursive: true}); writeFileSync(target, text); return target;};
  for (const [from, to] of [["scripts/qualify-matrix-worker.mjs", "batch/qualify-matrix-worker.test.mjs"],
    ["scripts/qualify-matrix-core.mjs", "batch/qualify-matrix-core.mjs"], ["scripts/qualify-matrix-config.mjs", "batch.config.mjs"],
    ["scripts/qualify-matrix-watchdog.mjs", "batch/qualify-matrix-watchdog.mjs"],
    ["test/qualification/registration.mjs", "qualification/registration.mjs"]]) put(to, readFileSync(path.join(repo, from)));
  put("batch/setup.mjs", 'import {vi,afterAll} from "vitest";vi.useFakeTimers();vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));afterAll(()=>vi.useRealTimers());');
  const fixture = put("toy-input.json", JSON.stringify({nodes: [{path: "/aa", n: 1}, {path: "/bb", n: 2}]}));
  const marker = path.join(directory, "mutations.txt");
  put("runtime.mjs", 'export const VERSION="synthetic-only";');
  // Toy suite under the plan's rtjRoot (meta.locations.rtjRoot, directory/rtj), outside the stage like a real checkout.
  const suite = (file, text) => {const target = path.join(meta.locations.rtjRoot, "conformance/suite", file); mkdirSync(path.dirname(target), {recursive: true}); writeFileSync(target, text);};
  suite("fixtures.mjs", `export const readFixtures=()=>({root:"unused",examples:[{id:"toy",path:"examples/toy.rtj",absolute:${JSON.stringify(fixture)}}]});`);
  suite("lib.mjs", 'export async function loadCases(){throw Error("Unexpected case execution in synthetic example test");}');
  put("qualification/adapter.mjs", 'export function createAdapter(){throw Error("No real adapter in this synthetic workspace");}');
  put("qualification/actions.mjs", `import assert from "node:assert/strict";import {appendFileSync} from "node:fs";
    export const load=input=>structuredClone(input);
    export const targetIdentity=selected=>({path:selected.node.path,field:"n",destination:null});
    export const actions=[{name:"increment",selectAll:doc=>doc.nodes.map(node=>({node})),run:(doc,selected)=>{
      const before=selected.node.n;selected.node.n++;assert.equal(selected.node.n,before+1);appendFileSync(${JSON.stringify(marker)},selected.node.path+"\\n");
    }},{name:"absent",selectAll:()=>[],reason:"synthetic absence proof",run:()=>{throw Error("Must not execute excluded action");}}];`);
  meta.locations = {...meta.locations, stage, runtimeEntry: path.join(stage, "runtime.mjs"), vitestEntry: path.join(repo, "node_modules/vitest/vitest.mjs")};
  const records = [{kind: "example", file: "toy.rtj", action: "increment", target: {path: "/aa", field: "n", destination: null}, planningStatus: "planned"},
    {kind: "example", file: "toy.rtj", action: "increment", target: {path: "/bb", field: "n", destination: null}, planningStatus: "planned"},
    {kind: "example", file: "toy.rtj", action: "load validation", target: null, planningStatus: "planned"},
    {kind: "example", file: "toy.rtj", action: "absent", target: null, planningStatus: "excluded", reason: "synthetic absence proof", exclusionKind: "not_applicable"}];
  const plan = buildPlan(records, meta, 1); writeFileSync(path.join(directory, "plan.json"), JSON.stringify(plan));
  return {directory, plan, marker, target: records[0], excluded: records[3]};
}

test("real worker plumbing runs only one synthetic target, persists raw proof and resumes without rerunning", async () => {
  const {directory, plan, marker, target, excluded} = toyWorkerWorkspace();
  const batch = plan.batches.find(batch => batch.targets.includes(caseId(target)));
  const result = await runBatch(directory, batch.id);
  expect(result.state, JSON.stringify(result)).toBe("passed");
  expect(readFileSync(marker, "utf8")).toBe("/aa\n");
  expect(status(directory).batchStates).toEqual({pending: 3, passed: 1});
  expect((await runBatch(directory, batch.id)).skipped).toBe(true);
  expect(readFileSync(marker, "utf8")).toBe("/aa\n");
  const exclusionBatch = plan.batches.find(batch => batch.targets.includes(caseId(excluded)));
  const proof = await runBatch(directory, exclusionBatch.id);
  expect(proof.state, JSON.stringify(proof)).toBe("passed"); expect(proof.counts.excluded).toBe(1); expect(proof.counts.passed).toBe(0);
  expect(status(directory).qualified).toBe(false); // Two other targets are still pending; no automatic next batch.
}, 30000);

test("an interrupted synthetic batch preserves its attempt and requires explicit retry", async () => {
  const {directory, plan, marker, target} = toyWorkerWorkspace();
  const batch = plan.batches.find(batch => batch.targets.includes(caseId(target)));
  const controller = new AbortController(); controller.abort();
  const interrupted = await runBatch(directory, batch.id, {signal: controller.signal});
  expect(interrupted.state).toBe("interrupted"); expect(existsSync(marker)).toBe(false);
  await expect(runBatch(directory, batch.id)).rejects.toThrow("--retry");
  expect((await runBatch(directory, batch.id, {retry: true})).state).toBe("passed");
  expect(readdirSync(path.join(directory, "attempts", batch.id))).toHaveLength(2);
}, 20000);

test("planning enumerates only toy targets and performs no toy mutations", async () => {
  const {directory, plan, marker} = toyWorkerWorkspace(), jobFile = path.join(directory, "planning-job.json");
  const job = {mode: "plan", manifest: plan.locations.manifest, manifestSha256: plan.identity.fixturesSha256, rtjRoot: plan.locations.rtjRoot,
    runtimeEntry: plan.locations.runtimeEntry, packageVersion: plan.identity.packageVersion, recordsPath: path.join(directory, "planned.json"),
    ledgerPath: path.join(directory, "planning-ledger.json"), progressPath: path.join(directory, "planning-progress.json")};
  writeFileSync(jobFile, JSON.stringify(job));
  const result = await runCapped(process.execPath, [plan.locations.vitestEntry, "run", "--config",
    path.join(plan.locations.stage, "batch.config.mjs"), "--reporter=json", "--outputFile", path.join(directory, "planning-raw.json")],
  {cwd: plan.locations.stage, timeoutMs: 15000, env: {...process.env, RTJ_BATCH_JOB: jobFile}});
  expect(result.code, result.stderr).toBe(0);
  const records = JSON.parse(readFileSync(job.recordsPath));
  expect(records).toHaveLength(4); expect(records.filter(row => row.planningStatus === "excluded")).toHaveLength(1);
  expect(existsSync(marker)).toBe(false);
}, 20000);

test("baseline plumbing uses a toy verdict and records its requirement", async () => {
  const {directory, plan: oldPlan} = toyWorkerWorkspace(), stage = oldPlan.locations.stage;
  writeFileSync(path.join(oldPlan.locations.rtjRoot, "conformance/suite/lib.mjs"), 'export async function loadCases(){return {manifest:{cases:[{id:"toy.reject",expected:"reject",requirement:"toy.syntax"}]}};}');
  writeFileSync(path.join(stage, "qualification/adapter.mjs"), 'export function createAdapter(){return {assess:()=>({actual:"reject"})};}');
  const plan = buildPlan([{kind: "baseline", baselineId: "toy.reject", expected: "reject", requirement: "toy.syntax"}],
    {identity: oldPlan.identity, environment: env, bindings: oldPlan.bindings, locations: oldPlan.locations, requirementGaps: []});
  writeFileSync(path.join(directory, "plan.json"), JSON.stringify(plan));
  const result = await runBatch(directory, plan.batches[0].id);
  expect(result.state, JSON.stringify(result)).toBe("passed");
  expect(status(directory).requirements["toy.syntax"].passed).toBe(1);
}, 20000);

test("one explicitly selected toy audit file is qualified without running example targets", async () => {
  const {directory, plan: oldPlan, marker} = toyWorkerWorkspace(), audit = "qualification/examples/toy-audit.test.mjs";
  mkdirSync(path.join(oldPlan.locations.stage, "qualification/examples"), {recursive: true});
  writeFileSync(path.join(oldPlan.locations.stage, audit), 'import {test,expect} from "vitest";test("toy audit",()=>expect(2+2).toBe(4));');
  const plan = buildPlan([{kind: "audit", file: audit}],
    {identity: oldPlan.identity, environment: env, bindings: oldPlan.bindings, locations: oldPlan.locations, requirementGaps: []});
  writeFileSync(path.join(directory, "plan.json"), JSON.stringify(plan));
  expect((await runBatch(directory, plan.batches[0].id)).state).toBe("passed");
  expect(status(directory).layers.audit.passed).toBe(1); expect(existsSync(marker)).toBe(false);
}, 20000);

test("auxiliary audits cannot disappear from a new plan", () => {
  const names = ["eligibility-audit.test.mjs", "feature-examples.test.mjs", "registration.test.mjs"];
  expect(auditFilesFor([...names, "fixtures.mjs"])).toEqual([...names].sort());
  expect(() => auditFilesFor(names.slice(1))).toThrow("Missing required auxiliary audit");
});

test("archive metadata refuses traversal and links without loading an implementation", () => {
  expect(() => validateArchiveListings("package/package.json\npackage/dist/index.js\n", "-rw-r--r-- package/package.json\n-rw-r--r-- package/dist/index.js\n")).not.toThrow();
  for (const [names, verbose] of [["package/../escape", "-rw-r--r-- package/../escape"],
    ["/absolute", "-rw-r--r-- /absolute"], ["package/link", "lrwxrwxrwx package/link -> /outside"],
    ["package/link", "-rw-r--r-- package/link link to /outside"], ["", ""]])
    expect(() => validateArchiveListings(names, verbose)).toThrow();
});

test("the independent supervisor stops a toy worker when its controller is gone", async () => {
  const directory = workspace(), jobFile = path.join(directory, "job.json"), watchdogPath = path.join(directory, "watchdog.json");
  const heartbeat = path.join(directory, "orphan-heartbeat.txt");
  const owner = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)"], {stdio: "ignore", windowsHide: true});
  const grandchild = `const fs=require('fs');setInterval(()=>fs.writeFileSync(${JSON.stringify(heartbeat)},String(Date.now())),20);`;
  const worker = `const child=require('child_process').spawn(process.execPath,['-e',${JSON.stringify(grandchild)}],{stdio:'ignore'});console.log(child.pid);setInterval(()=>{},1000);`;
  writeFileSync(jobFile, JSON.stringify({controllerPid: owner.pid, deadlineNs: String(process.hrtime.bigint() + 6000000000n), stage: directory,
    watchdogPath, supervisorPath: path.join(directory, "supervisor.json"), workerArgs: ["-e", worker]}));
  const running = runCapped(process.execPath, [path.join(repo, "scripts/qualify-matrix-watchdog.mjs")],
    {timeoutMs: 8000, env: {...process.env, RTJ_BATCH_JOB: jobFile}});
  try {
    const end = Date.now() + 3000;
    while (!existsSync(heartbeat) && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 20));
    expect(existsSync(heartbeat)).toBe(true); owner.kill("SIGKILL");
    const result = await running, watchdog = existsSync(watchdogPath) ? JSON.parse(readFileSync(watchdogPath)) : null;
    expect(result.timedOut, JSON.stringify({result, watchdog})).toBe(false); expect(result.code).not.toBe(0);
    expect(watchdog.reason).toBe("controller_gone");
    const before = readFileSync(heartbeat, "utf8"); await new Promise(resolve => setTimeout(resolve, 120));
    const after = readFileSync(heartbeat, "utf8");
    if (after !== before) {try {process.kill(Number(result.stdout.trim()), "SIGKILL");} catch { /* Already exited. */ }}
    expect(after).toBe(before);
  } finally {owner.kill("SIGKILL"); await running;}
}, 12000);
