// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze, getOwnPropertyDescriptor, hasOwn, objectKeys} from "../core/aliases.js";
import {INTERNAL_CHILDREN, liveChildList} from "../core/internal.js";
import type {RuneTreeJD} from "../core/interfaces.js";
import type {StoredMutationDetails} from "../tree/mutations.js";
import type {RuneData} from "../classes/data.js";
import type {RuneTree} from "../classes/runetree.js";
import {restorationOwners} from "../tree/restoration-state.js";
import {RUNESET_LIMITS} from "../core/statics.js";
import {RuneTreeErrorCode, ruleError, ruleMessage} from "../util/error.js";
import {DEFAULT_PROCESSING_LIMITS, checkTotals, processingRefusal,
  type RuneTreeProcessingLimits, type ProcessingUsage} from "./processing-policy.js";
import {DESCRIPTION_PROCESSING, measureProcessing, type ProcessingKind} from "./processing-traversal.js";

/**
 * Detach preflighted caller input so later reads see exactly what was measured. Ordinary data copies
 * as is; a Proxy or other exotic object cannot be structured-cloned and is refused here, before its
 * traps can return values that differ from the ones the preflight checked.
 */
export function detachPreflighted<T>(input: T): T {
  try {
    return structuredClone(input);
  } catch (cause: unknown) {
    throw ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "value.copy", undefined, {path: []}, cause);
  }
}

export {DEFAULT_PROCESSING_LIMITS, PROCESSING_LIMIT_CEILINGS, processingRefusal, resolveProcessingLimits,
  type RuneTreeProcessingLimits, type ProcessingUsage} from "./processing-policy.js";
export {measureProcessing, preflightJsonText, type ProcessingKind} from "./processing-traversal.js";
export {snapshotSubmitted} from "./processing-submitted.js";

export function preflightRuneSet(input: unknown): void {
  measureProcessing(input, DESCRIPTION_PROCESSING, "value", 0, true);
}

export function preflightDocument(input: unknown, limits: RuneTreeProcessingLimits): void {
  if (!input || typeof input !== "object") {
    measureProcessing(input, limits, "document");
    return;
  }
  const description = getOwnPropertyDescriptor(input, "runeSet");
  if (description && "value" in description) {
    preflightRuneSet(description.value);
    measureProcessing(input, limits, "document");
  } else if (hasOwn(input, "fields") || hasOwn(input, "runes")) {
    preflightRuneSet(input);
  } else {
    measureProcessing(input, limits, "document");
  }
}
interface State {
  limits: Readonly<RuneTreeProcessingLimits>;
  usage: ProcessingUsage;
  document: RuneTree;
}
const states = new WeakMap<WeakKey, State>(), activeNodes = new WeakMap<WeakKey, State>();
function stateFor(owner: WeakKey): State | undefined {
  return states.get(owner) ?? activeNodes.get(owner);
}
export function attachedTree(owner: WeakKey): RuneTree | undefined {
  return stateFor(owner)?.document;
}
export function limitsFor(owner: WeakKey): Readonly<RuneTreeProcessingLimits> {
  return (stateFor(owner) ?? states.get(<RuneTree>restorationOwners.get(<RuneData>owner)))?.limits ?? DEFAULT_PROCESSING_LIMITS;
}
const savepointMembers = new WeakMap<RuneTree, Array<Set<RuneData>>>();

export function trackSavepointMembers(owner: RuneTree, members: Set<RuneData>): () => void {
  const scopes = savepointMembers.get(owner) ?? [];
  savepointMembers.set(owner, scopes);
  scopes.push(members);
  return () => {
    scopes.pop();
    if (!scopes.length) {
      savepointMembers.delete(owner);
    }
  };
}

function membership(node: RuneData, state: State, active: boolean): void {
  if (active) {
    activeNodes.set(node, state);
    for (const members of savepointMembers.get(state.document) ?? []) {
      members.add(node);
    }
  } else {
    activeNodes.delete(node);
  }
  for (const child of node[INTERNAL_CHILDREN] ?? []) {
    membership(child, state, active);
  }
}
export function bindInitialLimits(owner: RuneTree, limits: Readonly<RuneTreeProcessingLimits>): void {
  states.set(owner, {limits, usage: {records: 0, nodes: 0, strings: 0, depth: 0}, document: owner});
}
export function bindProcessing(owner: RuneTree, limits: Readonly<RuneTreeProcessingLimits>, document: RuneTreeJD): void {
  const state = {limits, usage: measureProcessing(document, limits, "document"), document: owner};
  states.set(owner, state);
  for (const node of owner.data) {
    membership(<RuneData>node, state, true);
  }
}
export function processingUsage(owner: WeakKey): Readonly<ProcessingUsage> | undefined {
  const usage = stateFor(owner)?.usage;
  return usage && freeze({records: usage.records, nodes: usage.nodes, strings: usage.strings, depth: usage.depth});
}
export function captureProcessingSavepoint(owner: RuneTree): (restore: () => void) => void {
  const preState = states.get(owner);
  if (!preState) {
    throw new TypeError(ruleMessage("internal.savepoint"));
  }
  const state = preState, usage = {...state.usage};
  return (restore) => {
    for (const root of owner.data) {
      membership(<RuneData>root, state, false);
    }
    restore();
    state.usage = usage;
    for (const root of owner.data) {
      membership(<RuneData>root, state, true);
    }
  };
}
export interface BudgetCommit {
  check(): void;
  commit(): void;
}
function replacementBudget(state: State, target: RuneTreeJD): BudgetCommit {
  const usage = measureProcessing(target, state.limits, "document"), previous: RuneData[] = [],
    pending: RuneData[] = [...<RuneData[]>state.document.data];
  while (pending.length) {
    const node = <RuneData>pending.pop();
    previous.push(node); pending.push(...(node[INTERNAL_CHILDREN] ?? []));
  }
  return {check: () => checkTotals(usage, state.limits),
    commit: () => {
      for (const node of previous) {
        activeNodes.delete(node);
      }
      state.usage = usage;
      for (const node of state.document.data) {
        membership(<RuneData>node, state, true);
      }
    }};
}
function measureBudgetChange(owner: WeakKey, plan: StoredMutationDetails<unknown>, state: State,
  precomputedUsage?: {before?: ProcessingUsage; after?: ProcessingUsage}) {
  const limits = state.limits,
    measure = (value: unknown, kind: ProcessingKind = "record", depth = 1): ProcessingUsage =>
      (value === undefined ? {records: 0, nodes: 0, strings: 0, depth: 0} : measureProcessing(value, limits, kind, depth)),
    childOperation = plan.operation === "addChild" || plan.operation === "deleteChild", node = <RuneData>owner,
    isNodeTarget = plan.path !== "/",
    depth = childOperation && isNodeTarget ? node.depth + 2 : 1,
    before = precomputedUsage?.before ?? measure(plan.before, plan.operation === "setNameLang" ? "metadata" : "record", depth),
    after = precomputedUsage?.after ?? measure(plan.after, plan.operation === "setNameLang" ? "metadata" : "record", depth);
  return {limits, measure, childOperation, node, before, after};
}

function budgetDelta(plan: StoredMutationDetails<unknown>, state: State, measured: ReturnType<typeof measureBudgetChange>) {
  const {measure, childOperation, node, before, after} = measured;
  let deltaNodes = after.nodes - before.nodes, deltaStrings = after.strings - before.strings;
  const deltaRecords = childOperation ? after.records - before.records : 0,
    isNodeTarget = plan.path !== "/",
    collection = (): readonly RuneData[] => (isNodeTarget ? liveChildList<RuneData>(node) ?? [] : <RuneData[]>state.document.data),
    removed = plan.operation === "deleteChild" ? collection()[plan.index ?? 0] : undefined,
    childCount = isNodeTarget ? liveChildList(node)?.length ?? 0 : 0;
  if (childOperation && isNodeTarget && ((plan.operation === "addChild" && childCount === 0)
        || (plan.operation === "deleteChild" && childCount === 1))) {
    const direction = plan.operation === "addChild" ? 1 : -1;
    deltaNodes += direction;
    deltaStrings += direction * "branches".length;
  }
  for (const change of plan.metadata) {
    const first = measure(change.before, "metadata"), last = measure(change.after, "metadata");
    deltaNodes += last.nodes - first.nodes;
    deltaStrings += last.strings - first.strings;
  }
  for (const change of plan.reindexed ?? []) {
    deltaStrings += change.after.key.length - change.before.key.length;
  }
  return {deltaNodes, deltaStrings, deltaRecords, collection, removed};
}

function nextBudgetUsage(state: State, measured: ReturnType<typeof measureBudgetChange>, delta: ReturnType<typeof budgetDelta>) {
  const {before, after, childOperation} = measured, {deltaRecords, deltaNodes, deltaStrings} = delta,
    levels = [...(state.usage.levels ?? [])];
  if (childOperation) {
    for (let index = 0; index < Math.max(before.levels?.length ?? 0, after.levels?.length ?? 0); index += 1) {
      levels[index] = (levels[index] ?? 0) + (after.levels?.[index] ?? 0) - (before.levels?.[index] ?? 0);
    }
  }
  let maxDepth = levels.length - 1;
  while (maxDepth > 0 && !levels[maxDepth]) {
    maxDepth -= 1;
  }
  const next = {records: state.usage.records + deltaRecords,
    nodes: state.usage.nodes + deltaNodes,
    strings: state.usage.strings + deltaStrings,
    depth: Math.max(0, maxDepth),
    levels};
  return next;
}

/** Field edits charge only changed values and metadata; structural replacement may already visit the full target. */
export function prepareBudget(owner: WeakKey, plan: StoredMutationDetails<unknown>, target?: RuneTreeJD,
  precomputedUsage?: {before?: ProcessingUsage; after?: ProcessingUsage}): BudgetCommit | undefined {
  const state = stateFor(owner);
  if (!state) {
    return undefined;
  }
  if (target) {
    return replacementBudget(state, target);
  }
  const measured = measureBudgetChange(owner, plan, state, precomputedUsage), delta = budgetDelta(plan, state, measured);
  let next: ProcessingUsage;
  const check = (): void => {
    next = nextBudgetUsage(state, measured, delta);
    checkTotals(next, measured.limits);
  };
  check();
  return {check,
    commit: () => {
      state.usage = next;
      if (delta.removed) {
        membership(delta.removed, state, false);
      }
      if (plan.operation === "addChild") {
        const added = delta.collection()[plan.index ?? 0];
        if (added) {
          membership(added, state, true);
        }
      }
    }};
}
export function prepareReplacementBudget(owner: WeakKey, target: RuneTreeJD): BudgetCommit | undefined {
  const state = stateFor(owner);
  return state && replacementBudget(state, target);
}
/** Derived from fixed Item slots plus structural/system patch fields, not a seventh public limit. */
export const BATCH_INPUT_KEYS = RUNESET_LIMITS.fieldIdSlots + 4;
export function preflightBatch(input: unknown, owner?: WeakKey): void {
  if (!input || typeof input !== "object") {
    return;
  }
  const names = objectKeys(input);
  if (names.length > BATCH_INPUT_KEYS) {
    processingRefusal("limit.batch.fields", undefined);
  }
  const limits = owner ? limitsFor(owner) : DEFAULT_PROCESSING_LIMITS;
  // Getters retain the established once-only batch semantics; their returned values are bounded before copying.
  for (const name of names) {
    if (name.length > limits.maxStringCodeUnits) {
      processingRefusal("limit.batch.key", undefined);
    }
  }
}
