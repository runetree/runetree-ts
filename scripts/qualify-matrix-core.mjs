// Pure plan/accounting primitives for the matrix run. No implementation or fixture is imported here.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";

export const LIMIT_MS = 60_000;
export const MAX_TARGETS = 50;
export const canonical = value => JSON.stringify(sort(value));
function sort(value) {
  if (Array.isArray(value)) return value.map(sort);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(key => [key, sort(value[key])]));
  return value;
}
export const digest = value => createHash("sha256").update(typeof value === "string" || Buffer.isBuffer(value) ? value : canonical(value)).digest("hex");
export function caseId(item) {
  return "c-" + digest([item.kind, item.file ?? null, item.action ?? null, item.target ?? null, item.baselineId ?? null]).slice(0, 24);
}
export const titleFor = item => `[${item.id}] ${item.file ?? item.baselineId ?? item.kind} :: ${item.action ?? item.kind}`;

export function buildPlan(items, metadata, batchSize = MAX_TARGETS) {
  assert.ok(Number.isInteger(batchSize) && batchSize >= 1 && batchSize <= MAX_TARGETS, "Batch size must be 1 through 50");
  assert.ok(items.length, "Cannot create an empty qualification plan");
  const seen = new Set();
  const records = items.map(item => {
    assert.ok(["example", "baseline", "audit"].includes(item.kind), "Unknown layer");
    const id = caseId(item); assert.ok(!seen.has(id), "Duplicate planned target"); seen.add(id);
    return {...item, id};
  }).sort((a,b) => {
    const x = canonical([a.kind, a.file ?? "", a.action ?? "", a.id]);
    const y = canonical([b.kind, b.file ?? "", b.action ?? "", b.id]);
    return x < y ? -1 : x > y ? 1 : 0;
  });
  const batches = [];
  let group = [];
  function flush() {
    if (!group.length) return;
    const ids = group.map(item => item.id), first = group[0];
    batches.push({id: `b-${String(batches.length + 1).padStart(5, "0")}-${digest(ids).slice(0, 10)}`,
      kind: first.kind, file: first.kind === "baseline" ? null : first.file, targets: ids});
    group = [];
  }
  for (const item of records) {
    if (group.length && (group.length === batchSize || item.kind !== group[0].kind
      || (item.kind !== "baseline" && item.file !== group[0].file) || item.kind === "audit")) flush();
    group.push(item);
  }
  flush();
  const plan = {schemaVersion: 1, ...metadata, maxDurationMs: LIMIT_MS, batchSize, items: records, batches};
  return {...plan, planId: digest(plan)};
}

export function validatePlan(plan) {
  const {planId, ...body} = plan;
  assert.equal(plan.schemaVersion, 1); assert.equal(planId, digest(body), "Plan content changed");
  assert.equal(plan.maxDurationMs, LIMIT_MS, "Batch deadline cannot be raised");
  assert.ok(Number.isInteger(plan.batchSize) && plan.batchSize >= 1 && plan.batchSize <= MAX_TARGETS);
  assert.ok(plan.items.length && plan.batches.length, "Empty plan");
  const items = new Map();
  for (const item of plan.items) {
    assert.ok(["example", "baseline", "audit"].includes(item.kind));
    assert.equal(item.id, caseId(item), "Target identity changed");
    assert.ok(!items.has(item.id), "Duplicate target identity"); items.set(item.id, item);
  }
  const covered = new Set(), batches = new Set();
  for (const batch of plan.batches) {
    assert.match(batch.id, /^b-[0-9]{5,}-[a-f0-9]{10}$/);
    assert.ok(!batches.has(batch.id)); batches.add(batch.id);
    assert.ok(batch.targets.length && batch.targets.length <= plan.batchSize);
    for (const id of batch.targets) {
      assert.ok(items.has(id) && !covered.has(id), "Missing or duplicate batch target"); covered.add(id);
      assert.equal(items.get(id).kind, batch.kind, "Mixed batch layer");
      if (batch.kind !== "baseline") assert.equal(items.get(id).file, batch.file);
    }
    if (batch.kind === "audit") assert.equal(batch.targets.length, 1);
  }
  assert.equal(covered.size, items.size, "Plan omits targets");
  return plan;
}

export function evaluateBatch(items, raw, rows) {
  const errors = [], tests = (raw?.testResults ?? []).flatMap(file => file.assertionResults ?? []);
  const counts = {passed: 0, failed: 0, excluded: 0, unresolved: 0, unexecuted: 0};
  const results = [], byId = new Map();
  for (const row of rows ?? []) {
    if (byId.has(row.id)) errors.push(`Duplicate ledger target: ${row.id}`);
    byId.set(row.id, row);
  }
  const expected = new Set(items.map(item => item.id));
  for (const row of rows ?? []) if (!expected.has(row.id)) errors.push(`Unknown ledger target: ${row.id}`);
  const audit = items.length === 1 && items[0].kind === "audit";
  for (const item of items) {
    let outcome = "unexecuted";
    if (audit) outcome = tests.length && tests.every(test => test.status === "passed") ? "passed" : "failed";
    else {
      const row = byId.get(item.id), matches = tests.filter(test => test.fullName === titleFor(item));
      if (matches.length !== 1) errors.push(`Missing or duplicate test: ${item.id}`);
      if (row) {
        if (row.status === "excluded") outcome = item.planningStatus === "excluded" && row.reason?.trim()
          && row.reason === item.reason && row.exclusionKind === "not_applicable" && matches[0]?.status === "passed" ? "excluded" : "failed";
        else if (row.status === "unresolved") outcome = "unresolved";
        else if (row.status === "passed") outcome = !["excluded", "unresolved"].includes(item.planningStatus) && matches[0]?.status === "passed"
          && (item.kind !== "baseline" || (row.actual === item.expected && row.expected === item.expected && row.requirement === item.requirement)) ? "passed" : "failed";
        else if (row.status === "failed") outcome = "failed";
      }
    }
    counts[outcome]++; results.push({id: item.id, kind: item.kind, requirement: item.requirement ?? null, outcome});
  }
  if (!audit && tests.length !== items.length) errors.push("Unexpected test count");
  if (!tests.length || raw?.success !== true || raw?.numFailedTests !== 0 || raw?.numPendingTests !== 0
    || raw?.numPassedTests !== tests.length || raw?.numTotalTests !== tests.length || tests.some(test => test.status !== "passed")) errors.push("Incomplete or failing raw test report");
  return {state: !errors.length && !counts.failed && !counts.unresolved && !counts.unexecuted ? "passed" : "failed",
    counts, caseResults: results, errors, exclusionsCountAsPassed: false};
}

export function aggregate(plan, batches, bindingErrors = []) {
  const layers = Object.fromEntries(["baseline", "example", "audit"].map(kind => [kind,
    {passed: 0, failed: 0, excluded: 0, unresolved: 0, unexecuted: 0}]));
  const items = new Map(plan.items.map(item => [item.id, item])), requirements = Object.create(null), states = Object.create(null);
  const blocked = [];
  for (const batch of plan.batches) {
    const saved = batches.get(batch.id), state = saved?.state ?? "pending";
    states[state] = (states[state] ?? 0) + 1;
    if (state !== "passed" || !saved?.verified) blocked.push(batch.id);
    for (const id of batch.targets) {
      const item = items.get(id);
      const result = saved?.verified && saved.caseResults?.find(row => row.id === id);
      const outcome = result && ["passed", "failed"].includes(state) ? result.outcome : "unexecuted";
      layers[item.kind][outcome]++;
      if (item.requirement) {
        requirements[item.requirement] ??= {passed: 0, failed: 0, excluded: 0, unresolved: 0, unexecuted: 0};
        requirements[item.requirement][outcome]++;
      }
    }
  }
  return {kind: "matrix-aggregation", planId: plan.planId, identity: plan.identity, environment: plan.environment,
    maxDurationMs: plan.maxDurationMs, batchSize: plan.batchSize, qualified: !bindingErrors.length && !blocked.length
    && Object.values(layers).every(counts => !counts.failed && !counts.unresolved && !counts.unexecuted)
    && !(plan.requirementGaps?.length), batchStates: states, blockedBatches: blocked, bindingErrors,
    requirementGaps: plan.requirementGaps ?? [], layers, requirements, additiveTotal: null, exclusionsCountAsPassed: false,
    scope: "Pinned fixture cases, example targets and auxiliary audits; not artifact/runtime or full release qualification."};
}
