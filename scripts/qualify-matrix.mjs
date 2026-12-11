// Explicit, single-batch matrix run controller. Importing it performs no qualification work.
// Reads the RTJ fixtures and the neutral conformance suite from a public-schemas checkout (default ../public-schemas).
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {spawn} from "node:child_process";
import {cpSync, existsSync, mkdirSync, readFileSync, readdirSync, lstatSync, symlinkSync, writeFileSync, unlinkSync} from "node:fs";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {performance} from "node:perf_hooks";
import {buildPlan, validatePlan, evaluateBatch, aggregate, digest, LIMIT_MS, MAX_TARGETS} from "./qualify-matrix-core.mjs";

/** Every example must plan each of these action families (test/qualification/actions.mjs plus load validation). */
export const REQUIRED_ACTIONS = [
  "load validation", "load, navigate and export/reload", "field edit: set", "field edit: merge", "field edit: replace", "field edit: document",
  "optional field removal and restoration", "required field deletion rejects atomically", "invalid field write and batch reject atomically",
  "unknown field and missing child reject atomically", "clone root subtree and remove it", "clone child subtree and remove it",
  "duplicate sibling rejects atomically", "single-instance entity rejects a second sibling", "protected entity removal rejects atomically",
  "remove existing subtree", "rename ordinary instance and restore name", "reorder siblings preserves live objects and values",
  "invalid rename and self-descendant move reject atomically", "unknown entity insertion rejects atomically",
  "indexed container rejects an arbitrary next child name", "move subtree between compatible parents", "export snapshots cannot mutate live data"];
/** Harness files copied into the stage unchanged. */
export const QUALIFICATION_FILES = ["actions.mjs", "registration.mjs", "adapter.mjs", "json", "examples"];
export const defaultRtjRoot = () => fileURLToPath(new URL("../../public-schemas/", import.meta.url));
export const defaultFixturesManifest = rtjRoot => path.join(rtjRoot, "conformance/fixtures/rtj/v1/manifest.json");
/** The live contract files a fixture set is loaded against: the revision record and every requirement source. */
export function contractFiles(rtjRoot, fixturesRoot) {
  const cases = JSON.parse(readFileSync(path.join(fixturesRoot, "cases.json"), "utf8"));
  return [...new Set(["rtj/v1/revision.json", ...cases.requirements.map(requirement => requirement.source)])].map(file => path.join(rtjRoot, file));
}

const root = fileURLToPath(new URL("../", import.meta.url));
const read = file => JSON.parse(readFileSync(file, "utf8"));
const save = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + "\n", {flag: "wx"});
const hashFile = file => digest(readFileSync(file));
const driverFiles = ["scripts/qualify-matrix.mjs", "scripts/qualify-matrix-core.mjs", "scripts/qualify-matrix-worker.mjs", "scripts/qualify-matrix-watchdog.mjs",
  "scripts/qualify-matrix-config.mjs", "test/qualification/actions.mjs", "test/qualification/registration.mjs", "test/qualification/adapter.mjs"];
const childEnv = (jobFile, fixtures = {}) => ({...process.env, NODE_OPTIONS: "", NODE_PATH: "", NODE_ENV: "test", TZ: "UTC",
  RTJ_PROCESSING_LIMITS: "{}", RTJ_ACTION_REPORT: "", SDJ_EXAMPLES_REPORT: "0", RTJ_BATCH_JOB: jobFile, ...fixtures});
/** Read by test/qualification/examples/fixtures.mjs for the audit batches. */
const fixturesEnv = (rtjRoot, manifest, sha256) => ({RTJ_ROOT: rtjRoot, RTJ_FIXTURES_MANIFEST: manifest, RTJ_FIXTURES_SHA256: sha256});
export function auditFilesFor(names) {
  const audits = names.filter(file => file.endsWith(".test.mjs")).sort();
  // Fixture-content checks (sample data) run in public-schemas itself; these audits exercise the implementation.
  for (const name of ["eligibility-audit.test.mjs", "feature-examples.test.mjs", "registration.test.mjs"])
    assert.ok(audits.includes(name), `Missing required auxiliary audit: ${name}`);
  for (const name of audits) assert.match(name, /^[A-Za-z0-9_-][A-Za-z0-9_.-]*\.test\.mjs$/);
  return audits;
}

function inventory(directory) {
  const result = Object.create(null);
  function walk(dir) {
    for (const entry of readdirSync(dir, {withFileTypes: true}).sort((a,b) => a.name < b.name ? -1 : 1)) {
      const file = path.join(dir, entry.name); assert.ok(!lstatSync(file).isSymbolicLink(), "Unexpected input symlink");
      if (entry.isDirectory()) walk(file);
      else result[path.relative(directory, file).replaceAll("\\", "/")] = hashFile(file);
    }
  }
  walk(directory); return result;
}

/** A real process-tree deadline, including synchronous test hangs. Test-only budgets may be shorter. */
export async function runCapped(executable, args, {cwd, env = process.env, timeoutMs = LIMIT_MS, signal} = {}) {
  assert.ok(Number.isInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= LIMIT_MS, "Deadline cannot exceed 60 seconds");
  const started = performance.now();
  if (signal?.aborted) return {code: null, signal: null, timedOut: false, cancelled: true, error: null, stdout: "", stderr: "", durationMs: 0};
  return new Promise(resolve => {
    const child = spawn(executable, args, {cwd, env, windowsHide: true, detached: process.platform !== "win32", stdio: ["ignore", "pipe", "pipe"]});
    let stdout = "", stderr = "", timedOut = false, cancelled = false, failure, killing, outputTruncated = false;
    const capture = (key, chunk) => {
      if (key === "out") {const text = stdout + chunk; outputTruncated ||= text.length > 2 * 1024 * 1024; stdout = text.slice(-2 * 1024 * 1024);}
      else {const text = stderr + chunk; outputTruncated ||= text.length > 2 * 1024 * 1024; stderr = text.slice(-2 * 1024 * 1024);}
    };
    child.stdout?.on("data", chunk => capture("out", chunk)); child.stderr?.on("data", chunk => capture("err", chunk));
    const kill = () => {
      if (!child.pid || child.exitCode !== null || killing) return;
      if (process.platform === "win32") {
        killing = new Promise(done => {
          const killer = spawn("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {windowsHide: true, stdio: "ignore"});
          killer.on("error", error => {failure ??= error.message; child.kill("SIGKILL"); done();});
          killer.on("close", code => {if (code) child.kill("SIGKILL"); done();});
        });
      } else {
        try { process.kill(-child.pid, "SIGKILL"); } catch (error) {if (error.code !== "ESRCH") failure ??= error.message;}
      }
    };
    const timer = setTimeout(() => {timedOut = true; kill();}, timeoutMs);
    const cancel = () => {cancelled = true; kill();};
    signal?.addEventListener("abort", cancel, {once: true});
    if (signal?.aborted) cancel();
    child.on("error", error => {failure = error.message;});
    child.on("close", async (code, exitSignal) => {
      clearTimeout(timer); signal?.removeEventListener("abort", cancel); if (killing) await killing;
      resolve({code, signal: exitSignal, timedOut, cancelled, error: failure ?? null, stdout, stderr, outputTruncated,
        durationMs: Math.round(performance.now() - started)});
    });
  });
}

export function validateArchiveListings(names, verbose) {
  const members = names.trim().split(/\r?\n/);
  assert.ok(members.length && members[0], "Empty archive");
  for (const member of members) assert.ok(member.startsWith("package/") && !member.includes(":")
    && !member.split(/[\\/]/).includes(".."), "Unsafe archive member");
  for (const line of verbose.trim().split(/\r?\n/)) assert.ok(/^[d-]/.test(line) && !/ -> | link to /.test(line),
    "Archive must contain only regular files and directories");
}

export function verifyBindings(plan) {
  const errors = [];
  if (plan.environment.node !== process.version || plan.environment.platform !== process.platform || plan.environment.arch !== process.arch)
    errors.push("Runtime/platform changed; create a new workspace");
  for (const entry of plan.bindings.files) {
    try {if (hashFile(entry.file) !== entry.sha256) errors.push(`Input changed: ${entry.file}`);}
    catch {errors.push(`Input missing: ${entry.file}`);}
  }
  for (const entry of plan.bindings.trees) {
    try {if (digest(inventory(entry.directory)) !== entry.sha256) errors.push(`Input tree changed: ${entry.directory}`);}
    catch (error) {errors.push(`Input tree unavailable: ${entry.directory}: ${error.message}`);}
  }
  return errors;
}

function filesForAttempt(directory) {
  return Object.fromEntries(["started.json", "job.json", "process.json", "vitest.json", "ledger.json", "progress.json", "watchdog.json", "supervisor.json"].filter(file => existsSync(path.join(directory, file)))
    .map(file => [file, hashFile(path.join(directory, file))]));
}
function alive(pid) {
  try {process.kill(pid, 0); return true;} catch (error) {return error.code === "EPERM";}
}
function loadPlan(workspace) {
  assert.ok(existsSync(path.join(workspace, "plan.json")), "No finalized batch plan. Use init with a new workspace; legacy partial runs cannot be imported as passing batches.");
  return validatePlan(read(path.join(workspace, "plan.json")));
}
function batchItems(plan, batch) {const map = new Map(plan.items.map(item => [item.id, item])); return batch.targets.map(id => map.get(id));}
const workerArgsFor = (plan, attempt) => [plan.locations.vitestEntry, "run", "--config", path.join(plan.locations.stage, "batch.config.mjs"),
  "--reporter=json", "--outputFile", path.join(attempt, "vitest.json")];

export function inspectBatch(workspace, plan, batch) {
  const folder = path.join(workspace, "attempts", batch.id);
  if (!existsSync(folder)) return {id: batch.id, state: "pending", verified: false};
  const attempts = readdirSync(folder).sort().map(name => path.join(folder, name)).filter(file => lstatSync(file).isDirectory());
  const outcomes = [];
  for (const attempt of attempts) {
    try {
      const started = read(path.join(attempt, "started.json"));
      assert.equal(started.planId, plan.planId); assert.equal(started.batchId, batch.id);
      const resultFile = path.join(attempt, "result.json");
      if (!existsSync(resultFile)) {
        const supervisor = existsSync(path.join(attempt, "supervisor.json")) ? read(path.join(attempt, "supervisor.json")) : null;
        let progress = null; try {progress = read(path.join(attempt, "progress.json"));} catch { /* A live writer may be between writes. */ }
        const remainingMs = started.deadlineNs ? Math.max(0, Number((BigInt(started.deadlineNs) - process.hrtime.bigint()) / 1000000n)) : null;
        outcomes.push({state: alive(started.pid) || (supervisor?.pid && alive(supervisor.pid)) ? "running" : "interrupted", verified: false,
          attempt, remainingMs, progress, startedAt: started.startedAt ?? null}); continue;
      }
      const receipt = read(resultFile);
      assert.equal(receipt.planId, plan.planId); assert.equal(receipt.batchId, batch.id);
      for (const [file, sha256] of Object.entries(receipt.files)) {
        assert.ok(["started.json", "job.json", "process.json", "vitest.json", "ledger.json", "progress.json", "watchdog.json", "supervisor.json"].includes(file));
        assert.equal(hashFile(path.join(attempt, file)), sha256, "Saved report changed");
      }
      assert.equal(receipt.files["job.json"], hashFile(path.join(attempt, "job.json")));
      assert.equal(receipt.files["process.json"], hashFile(path.join(attempt, "process.json")));
      assert.equal(receipt.files["started.json"], hashFile(path.join(attempt, "started.json")));
      const job = read(path.join(attempt, "job.json"));
      assert.equal(job.planId, plan.planId); assert.equal(job.batchId, batch.id); assert.equal(job.mode, "run");
      assert.equal(job.kind, batch.kind); assert.equal(digest(job.items), digest(batchItems(plan, batch)));
      assert.equal(job.manifest, plan.locations.manifest); assert.equal(job.manifestSha256, plan.identity.fixturesSha256);
      assert.equal(job.rtjRoot, plan.locations.rtjRoot);
      assert.equal(job.runtimeEntry, plan.locations.runtimeEntry);
      assert.equal(job.packageVersion, plan.identity.packageVersion);
      assert.equal(job.ledgerPath, path.join(attempt, "ledger.json")); assert.equal(job.progressPath, path.join(attempt, "progress.json"));
      assert.equal(job.stage, plan.locations.stage); assert.equal(job.controllerPid, started.pid);
      assert.equal(job.deadlineNs, started.deadlineNs); assert.match(job.deadlineNs, /^[0-9]+$/);
      assert.equal(job.watchdogPath, path.join(attempt, "watchdog.json")); assert.equal(job.supervisorPath, path.join(attempt, "supervisor.json"));
      assert.equal(digest(job.workerArgs), digest(workerArgsFor(plan, attempt)));
      if (batch.kind === "audit") assert.equal(job.auditFile, batchItems(plan, batch)[0].file);
      const processReport = read(path.join(attempt, "process.json"));
      if (["passed", "failed"].includes(receipt.state)) {
        assert.equal(receipt.files["vitest.json"], hashFile(path.join(attempt, "vitest.json")));
        if (batch.kind !== "audit") assert.equal(receipt.files["ledger.json"], hashFile(path.join(attempt, "ledger.json")));
        const raw = read(path.join(attempt, "vitest.json"));
        const rows = existsSync(path.join(attempt, "ledger.json")) ? read(path.join(attempt, "ledger.json")).rows : [];
        const evaluation = evaluateBatch(batchItems(plan, batch), raw, rows);
        const state = processReport.code === 0 && !processReport.error && !processReport.timedOut && !processReport.cancelled ? evaluation.state : "failed";
        assert.equal(state, receipt.state, "Saved outcome disagrees with reports");
        if (state === "passed") {
          assert.equal(receipt.files["watchdog.json"], hashFile(path.join(attempt, "watchdog.json")));
          const watchdog = read(path.join(attempt, "watchdog.json"));
          assert.equal(watchdog.controllerPid, started.pid); assert.equal(watchdog.planId, plan.planId); assert.equal(watchdog.batchId, batch.id);
          assert.ok(watchdog.code === 0 && !watchdog.timedOut && !watchdog.cancelled && !watchdog.error, "Supervisor did not finish cleanly");
        }
        assert.equal(digest(receipt.caseResults), digest(evaluation.caseResults));
        outcomes.push({...evaluation, state, verified: true, attempt, durationMs: receipt.durationMs ?? null, finishedAt: receipt.finishedAt ?? null});
      } else {
        assert.ok(["timed_out", "interrupted", "failed_setup"].includes(receipt.state), "Unknown receipt state");
        assert.ok(receipt.state !== "timed_out" || processReport.timedOut);
        assert.ok(receipt.state !== "interrupted" || processReport.cancelled);
        outcomes.push({state: receipt.state, verified: true, attempt, durationMs: receipt.durationMs ?? null});
      }
    } catch (error) {outcomes.push({state: "invalid", verified: false, attempt, error: error.message});}
  }
  // Corruption never becomes a cache hit, even if another attempt passed.
  if (outcomes.some(row => row.state === "invalid")) return {id: batch.id, ...outcomes.find(row => row.state === "invalid"), attempts: outcomes.length};
  const passing = outcomes.find(row => row.state === "passed");
  return {id: batch.id, ...(passing ?? outcomes.at(-1) ?? {state: "pending", verified: false}), attempts: outcomes.length};
}

export function status(workspace) {
  const plan = loadPlan(workspace), bindingErrors = verifyBindings(plan);
  const batches = plan.batches.map(batch => {
    const saved = inspectBatch(workspace, plan, batch);
    return {...batch, ...saved, ...(bindingErrors.length ? {historicalState: saved.state, state: "stale", verified: false} : {}), targetCount: batch.targets.length};
  });
  const report = aggregate(plan, new Map(batches.map(batch => [batch.id, batch])), bindingErrors);
  const lockFile = path.join(workspace, "lock.json");
  return {...report, workspace, lock: existsSync(lockFile) ? read(lockFile) : null, batches};
}

export async function initialize(options, {signal} = {}) {
  const begin = performance.now(), deadlineNs = String(process.hrtime.bigint() + BigInt(LIMIT_MS) * 1000000n);
  const sourceBindings = driverFiles.map(file => ({file: path.join(root, file), sha256: hashFile(path.join(root, file))}));
  const workspace = path.resolve(options.workspace), rtjRoot = path.resolve(options["rtj-root"] ?? defaultRtjRoot());
  assert.ok(!existsSync(workspace), "Use a new workspace; historical output cannot be overwritten");
  const archive = path.resolve(options.artifact), manifest = path.resolve(options["fixtures-manifest"] ?? defaultFixturesManifest(rtjRoot));
  assert.equal(hashFile(archive), options.sha256, "Archive digest mismatch");
  const {readFixtures} = await import(pathToFileURL(path.join(rtjRoot, "conformance/suite/fixtures.mjs")).href);
  const selection = readFixtures(manifest, options["fixtures-sha256"]);
  mkdirSync(workspace, {recursive: true});
  const stage = path.join(workspace, "runner"); mkdirSync(stage);
  // Copies only, never rewritten: the harness imports "runetree-under-test", which batch.config.mjs maps to the archive.
  for (const name of QUALIFICATION_FILES) cpSync(path.join(root, "test/qualification", name), path.join(stage, "qualification", name), {recursive: true});
  symlinkSync(path.join(root, "node_modules"), path.join(stage, "node_modules"), "junction");
  mkdirSync(path.join(stage, "batch"));
  for (const [from, to] of [["qualify-matrix-worker.mjs", "batch/qualify-matrix-worker.test.mjs"],
    ["qualify-matrix-core.mjs", "batch/qualify-matrix-core.mjs"], ["qualify-matrix-watchdog.mjs", "batch/qualify-matrix-watchdog.mjs"], ["qualify-matrix-config.mjs", "batch.config.mjs"]])
    writeFileSync(path.join(stage, to), readFileSync(path.join(root, "scripts", from)));
  writeFileSync(path.join(stage, "batch/setup.mjs"), 'import {vi,afterAll} from "vitest";vi.useFakeTimers();vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));afterAll(()=>vi.useRealTimers());\n');
  // Archive module initialization belongs under the watchdog, not inside this controller.
  const tar = async args => {
    const budget = Math.floor(LIMIT_MS - (performance.now() - begin)); assert.ok(budget > 0, "Preparation deadline reached");
    const result = await runCapped("tar", args, {cwd: stage, signal, timeoutMs: budget});
    assert.ok(result.code === 0 && !result.timedOut && !result.cancelled && !result.error && !result.outputTruncated,
      "Archive preparation did not complete safely: " + result.stderr);
    return result.stdout;
  };
  const names = await tar(["-tf", archive]), verbose = await tar(["-tvf", archive]); validateArchiveListings(names, verbose);
  const extracted = path.join(stage, "archive"); mkdirSync(extracted);
  await tar(["-xf", archive, "-C", extracted, "--strip-components=1"]);
  const packageManifest = read(path.join(extracted, "package.json"));
  assert.equal(packageManifest.name, "runetree"); assert.ok(typeof packageManifest.version === "string" && packageManifest.version);
  const artifact = {work: extracted, entry: path.join(extracted, "dist/index.js"), manifest: packageManifest};
  const planning = path.join(workspace, "planning"); mkdirSync(planning);
  const job = {mode: "plan", manifest, manifestSha256: options["fixtures-sha256"], rtjRoot, runtimeEntry: artifact.entry, packageVersion: packageManifest.version,
    ledgerPath: path.join(planning, "ledger.json"), recordsPath: path.join(planning, "records.json"), progressPath: path.join(planning, "progress.json"),
    controllerPid: process.pid, deadlineNs, stage,
    watchdogPath: path.join(planning, "watchdog.json"), supervisorPath: path.join(planning, "supervisor.json"),
    workerArgs: [path.join(stage, "node_modules/vitest/vitest.mjs"), "run", "--config", path.join(stage, "batch.config.mjs"), "--reporter=json", "--outputFile", path.join(planning, "vitest.json")]};
  save(path.join(planning, "job.json"), job);
  const planningBudget = Math.floor(LIMIT_MS - (performance.now() - begin)); assert.ok(planningBudget > 0, "Preparation deadline reached");
  const processReport = await runCapped(process.execPath, [path.join(stage, "batch/qualify-matrix-watchdog.mjs")],
  {cwd: stage, env: childEnv(path.join(planning, "job.json"), fixturesEnv(rtjRoot, manifest, options["fixtures-sha256"])), signal, timeoutMs: planningBudget});
  save(path.join(planning, "process.json"), processReport);
  assert.ok(processReport.code === 0 && !processReport.timedOut && !processReport.error, "Planning did not complete; retained planning reports are not qualification");
  const examples = read(path.join(planning, "records.json"));
  for (const example of selection.examples) for (const action of REQUIRED_ACTIONS)
    assert.ok(examples.some(row => row.file === path.basename(example.path) && row.action === action), "Planner omitted an action family");
  const baseline = read(path.join(selection.root, "cases.json"));
  const audits = auditFilesFor(readdirSync(path.join(stage, "qualification/examples")));
  const items = [...examples, ...baseline.cases.map(entry => ({kind: "baseline", baselineId: entry.id,
    requirement: entry.requirement, expected: entry.expected})), ...audits.map(file => ({kind: "audit", file: `qualification/examples/${file}`}))];
  const inputFiles = [archive, process.execPath,
    path.join(root, "package.json"), path.join(root, "pnpm-lock.yaml"),
    ...["vitest", "ajv"].map(name => path.join(root, "node_modules", name, "package.json")),
    path.join(stage, "node_modules/vitest/vitest.mjs"), ...contractFiles(rtjRoot, selection.root)];
  const bindings = {files: [...sourceBindings, ...inputFiles.map(file => ({file, sha256: hashFile(file)}))], trees:
    ["qualification", "batch"].map(dir => path.join(stage, dir))
      .concat([artifact.work, selection.root, path.join(rtjRoot, "conformance/suite")]).map(directory => ({directory, sha256: digest(inventory(directory))}))};
  bindings.files.push({file: path.join(stage, "batch.config.mjs"), sha256: hashFile(path.join(stage, "batch.config.mjs"))});
  readFixtures(manifest, options["fixtures-sha256"]);
  assert.equal(hashFile(archive), options.sha256);
  const plan = buildPlan(items, {createdAt: new Date().toISOString(), profile: {processingLimits: "archive defaults", timezone: "UTC",
    exampleClockMs: 1893456000000, baselineClockMs: 1800000000000}, identity: {archiveSha256: options.sha256,
    packageVersion: artifact.manifest.version, fixturesSha256: options["fixtures-sha256"], fixturesId: selection.manifest.id},
  environment: {node: process.version, platform: process.platform, arch: process.arch}, bindings,
  locations: {stage, manifest, rtjRoot, runtimeEntry: artifact.entry, vitestEntry: path.join(stage, "node_modules/vitest/vitest.mjs")}, requirementGaps: baseline.requirements
    .filter(req => !baseline.cases.some(entry => entry.requirement === req.id)).map(req => req.id),
  planning: {scope: "enumeration and load checks only; no mutation/baseline/audit qualification", rawSha256: hashFile(path.join(planning, "vitest.json"))}},
  Number(options["batch-size"] ?? MAX_TARGETS));
  assert.deepEqual(verifyBindings(plan), [], "Inputs changed during planning");
  save(path.join(workspace, "plan.json"), plan);
  return {planId: plan.planId, batches: plan.batches.length, items: plan.items.length, qualified: false, executedBatches: 0};
}

export async function runBatch(workspace, id, {retry = false, signal} = {}) {
  const begin = performance.now(), deadlineNs = String(process.hrtime.bigint() + BigInt(LIMIT_MS) * 1000000n);
  const plan = loadPlan(workspace), batch = plan.batches.find(batch => batch.id === id);
  assert.ok(batch, "Select one exact batch ID from status");
  const bindingErrors = verifyBindings(plan); assert.deepEqual(bindingErrors, [], "Inputs changed; saved results cannot be resumed");
  const previous = inspectBatch(workspace, plan, batch);
  if (previous.state === "passed" && previous.verified) return {state: "passed", skipped: true, reason: "Verified existing receipt", batchId: id};
  assert.ok(previous.state !== "invalid", "Saved evidence is invalid; preserve it and create a new workspace");
  assert.ok(previous.state !== "running", "This batch controller is still active; inspect status before retrying");
  assert.ok(previous.state === "pending" || (retry && previous.state !== "running"), "Use --retry explicitly for a failed, timed-out or interrupted batch");
  const token = randomUUID(), lockFile = path.join(workspace, "lock.json");
  const attempt = path.join(workspace, "attempts", id, `${Date.now()}-${token}`);
  try {save(lockFile, {token, pid: process.pid, batchId: id, attempt, planId: plan.planId});}
  catch (error) {
    if (error.code === "EEXIST") throw new Error("Workspace is locked. Use status, then recover only after its controller and supervisor have stopped.");
    throw error;
  }
  mkdirSync(attempt, {recursive: true});
  save(path.join(attempt, "started.json"), {planId: plan.planId, batchId: id, pid: process.pid, token, deadlineNs, startedAt: new Date().toISOString()});
  let processReport = {code: null, timedOut: false, cancelled: false, error: null, durationMs: 0};
  let receipt;
  try {
    const items = batchItems(plan, batch), job = {mode: "run", planId: plan.planId, batchId: id, kind: batch.kind, items, packageVersion: plan.identity.packageVersion,
      manifest: plan.locations.manifest, manifestSha256: plan.identity.fixturesSha256, rtjRoot: plan.locations.rtjRoot, runtimeEntry: plan.locations.runtimeEntry,
      auditFile: batch.kind === "audit" ? items[0].file : undefined,
      ledgerPath: path.join(attempt, "ledger.json"), progressPath: path.join(attempt, "progress.json"),
      controllerPid: process.pid, deadlineNs,
      stage: plan.locations.stage, watchdogPath: path.join(attempt, "watchdog.json"), supervisorPath: path.join(attempt, "supervisor.json"),
      workerArgs: workerArgsFor(plan, attempt)};
    save(path.join(attempt, "job.json"), job);
    const jobSha256 = hashFile(path.join(attempt, "job.json"));
    const remaining = Math.floor(LIMIT_MS - (performance.now() - begin));
    if (remaining <= 0) processReport.timedOut = true;
    else processReport = await runCapped(process.execPath, [path.join(plan.locations.stage, "batch/qualify-matrix-watchdog.mjs")],
    {cwd: plan.locations.stage, timeoutMs: remaining, signal,
      env: childEnv(path.join(attempt, "job.json"), fixturesEnv(plan.locations.rtjRoot, plan.locations.manifest, plan.identity.fixturesSha256))});
    if (existsSync(job.watchdogPath)) {
      const watchdog = read(job.watchdogPath);
      processReport.timedOut ||= watchdog.timedOut; processReport.cancelled ||= watchdog.cancelled;
    }
    save(path.join(attempt, "process.json"), processReport);
    assert.equal(hashFile(path.join(attempt, "job.json")), jobSha256, "Batch job changed during execution");
    const changed = verifyBindings(plan);
    if (changed.length) throw new Error(changed.join("\n"));
    if (processReport.timedOut || processReport.cancelled) receipt = {state: processReport.timedOut ? "timed_out" : "interrupted", caseResults: []};
    else if (existsSync(path.join(attempt, "vitest.json"))) {
      receipt = evaluateBatch(items, read(path.join(attempt, "vitest.json")), existsSync(job.ledgerPath) ? read(job.ledgerPath).rows : []);
      if (processReport.code !== 0 || processReport.error) receipt.state = "failed";
    } else receipt = {state: "failed_setup", errors: ["Worker produced no complete raw report"], caseResults: []};
  } catch (error) {receipt = {state: "failed_setup", errors: [error.stack ?? String(error)], caseResults: []};}
  finally {
    if (!existsSync(path.join(attempt, "process.json"))) save(path.join(attempt, "process.json"), processReport);
    receipt = {...receipt, planId: plan.planId, batchId: id, finishedAt: new Date().toISOString(),
      durationMs: Math.round(performance.now() - begin), files: filesForAttempt(attempt)};
    save(path.join(attempt, "result.json"), receipt);
    if (existsSync(lockFile) && read(lockFile).token === token) unlinkSync(lockFile);
  }
  return {...receipt, attempt};
}

export function recover(workspace, token) {
  assert.match(token, /^[a-f0-9-]{36}$/);
  const plan = loadPlan(workspace), file = path.join(workspace, "lock.json"), lock = read(file);
  assert.equal(lock.planId, plan.planId); assert.equal(lock.token, token, "Supply the exact lock token shown by status");
  assert.ok(!alive(lock.pid), "The owning controller is still alive; do not unlock it");
  const expectedParent = path.resolve(workspace, "attempts", lock.batchId) + path.sep;
  assert.ok(plan.batches.some(batch => batch.id === lock.batchId) && path.resolve(lock.attempt).startsWith(expectedParent), "Invalid lock path");
  if (existsSync(path.join(lock.attempt, "supervisor.json"))) assert.ok(!alive(read(path.join(lock.attempt, "supervisor.json")).pid), "Supervisor is still stopping its workers");
  save(path.join(workspace, `recovered-${token}.json`), {lock, recoveredAt: new Date().toISOString(), state: "interrupted"});
  assert.equal(read(file).token, token); unlinkSync(file);
  return {state: "recovered", batchId: lock.batchId, next: "Explicit --retry is required; no tests ran"};
}

const HELP = `User-controlled matrix run batches (no automatic next batch or retries):
  init --workspace NEW --artifact FILE --sha256 SHA --fixtures-sha256 SHA [--rtj-root DIR] [--fixtures-manifest FILE] [--batch-size 1..50]
  status --workspace DIR [--batch ID | --layer example|baseline|audit] [--file NAME] [--action NAME] [--json]
  run --workspace DIR --batch ID [--retry]
  resume --workspace DIR --batch ID [--retry]
  aggregate --workspace DIR [--out NEW_FILE]
  recover --workspace DIR --token TOKEN
init enumerates future targets, but executes no qualification batches. Each run/resume selects exactly one batch, capped at 60 seconds including test startup. Status/aggregate/recover execute no tests. --rtj-root defaults to ../public-schemas and --fixtures-manifest to its conformance/fixtures/rtj/v1/manifest.json. Old partial chunks cannot be imported as passing batches.`;

export function parseCli(argv) {
  if (!argv.length || argv[0] === "--help") return {command: "help"};
  const [command, ...args] = argv, options = {};
  const allowed = {init: ["workspace", "rtj-root", "artifact", "sha256", "fixtures-manifest", "fixtures-sha256", "batch-size"],
    status: ["workspace", "batch", "json", "layer", "file", "action"], run: ["workspace", "batch", "retry"], resume: ["workspace", "batch", "retry"],
    aggregate: ["workspace", "out"], recover: ["workspace", "token"]};
  assert.ok(allowed[command], "Unknown command; use --help");
  for (let index = 0; index < args.length; index++) {
    const key = args[index].slice(2);
    assert.ok(args[index].startsWith("--") && allowed[command].includes(key) && !Object.hasOwn(options, key), "Unknown or duplicate option");
    if (["json", "retry"].includes(key)) options[key] = true;
    else {assert.ok(args[index + 1] && !args[index + 1].startsWith("--"), "Expected option value"); options[key] = args[++index];}
  }
  assert.ok(options.workspace, "Supply --workspace");
  if (["run", "resume"].includes(command)) assert.match(options.batch ?? "", /^b-[0-9]{5,}-[a-f0-9]{10}$/, "Select one exact batch ID; lists and --all are not supported");
  if (command === "status") {
    if (options.layer) assert.ok(["example", "baseline", "audit"].includes(options.layer), "Unknown layer filter");
    assert.ok(!options.batch || !["layer", "file", "action"].some(key => options[key]), "Use a batch ID or read-only filters, not both");
  }
  if (command === "recover") assert.match(options.token ?? "", /^[a-f0-9-]{36}$/);
  if (command === "init") {
    for (const key of ["artifact", "sha256", "fixtures-sha256"]) assert.ok(options[key], `Supply --${key}`);
    for (const key of ["sha256", "fixtures-sha256"]) assert.match(options[key], /^[a-f0-9]{64}$/);
    const size = Number(options["batch-size"] ?? MAX_TARGETS); assert.ok(Number.isInteger(size) && size > 0 && size <= MAX_TARGETS);
  }
  return {command, options};
}

export async function main(argv = process.argv.slice(2)) {
  const {command, options} = parseCli(argv);
  if (command === "help") {console.log(HELP); return;}
  const workspace = path.resolve(options.workspace);
  if (command === "init") {
    const controller = new AbortController(), abort = () => controller.abort();
    process.once("SIGINT", abort); process.once("SIGTERM", abort);
    try {console.log(JSON.stringify(await initialize(options, {signal: controller.signal}), null, 2));}
    finally {process.removeListener("SIGINT", abort); process.removeListener("SIGTERM", abort);}
    return;
  }
  if (["run", "resume"].includes(command)) {
    const controller = new AbortController(), abort = () => controller.abort();
    process.once("SIGINT", abort); process.once("SIGTERM", abort);
    try {
      const result = await runBatch(workspace, options.batch, {retry: !!options.retry, signal: controller.signal});
      console.log(JSON.stringify(result, null, 2)); if (result.state !== "passed") process.exitCode = 1;
    } finally {process.removeListener("SIGINT", abort); process.removeListener("SIGTERM", abort);}
    return;
  }
  if (command === "recover") {console.log(JSON.stringify(recover(workspace, options.token), null, 2)); return;}
  const report = status(workspace);
  if (command === "aggregate") {
    const {batches, lock, ...summary} = report;
    if (options.out) save(path.resolve(options.out), summary);
    console.log(JSON.stringify(summary, null, 2)); if (!summary.qualified) process.exitCode = 1;
  } else {
    const plan = loadPlan(workspace), items = new Map(plan.items.map(item => [item.id, item]));
    if (options.batch) assert.ok(report.batches.some(batch => batch.id === options.batch), "Unknown batch ID");
    const selected = report.batches.filter(batch => (!options.batch || batch.id === options.batch)
      && (!options.layer || batch.kind === options.layer) && (!options.file || batch.file === options.file)
      && (!options.action || batch.targets.some(id => items.get(id).action === options.action)));
    const selection = {matchingBatches: selected.length, globalBatchCounts: true, automaticExecution: false};
    if (options.json || options.batch) console.log(JSON.stringify({...report, batches: selected, selection,
      ...(options.batch ? {targetDetails: selected[0].targets.map(id => items.get(id))} : {})}, null, 2));
    else console.log(JSON.stringify({planId: report.planId, identity: report.identity, maxDurationMs: report.maxDurationMs,
      batchSize: report.batchSize, qualified: report.qualified, batchStates: report.batchStates,
      bindingErrors: report.bindingErrors, lock: report.lock, selection,
      nextChoices: selected.filter(batch => batch.state !== "passed").slice(0, 10)
        .map(({id, kind, file, targetCount, state, targets}) => ({id, kind, file, targetCount, state,
          actions: [...new Set(targets.map(target => items.get(target).action).filter(Boolean))]}))}, null, 2));
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => {console.error(error); process.exitCode = 1;});
