// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {restorationOwners} from "./restoration-state.js";
import type {RuneData} from "../classes/data.js";
import type {RuneTree} from "../classes/runetree.js";
import {attachedTree, type BudgetCommit, prepareBudget, type ProcessingUsage} from "../io/processing-limits.js";
import type {FuncBoolean, FuncResult, Info, RuneTreeJD} from "../core/interfaces.js";
import type {MetadataChange, PreparedMutation, StoredMutationDetails} from "./mutations.js";
import {resultError, RuneTreeError, RuneTreeErrorCode, ruleError} from "../util/error.js";

import {captureMutationObservation, inTreeObservationScope} from "./observation.js";


interface CommitEntry<Value> {
  /** The node or document the plan was prepared for. */
  readonly owner: WeakKey;
  readonly budget?: BudgetCommit | undefined;
  readonly guard: FuncBoolean;
  readonly apply: FuncResult<Value>;
}

interface DocumentMetadataHooks {
  readonly snapshot: () => Info;
  readonly touch: (before: Info) => MetadataChange;
}

// Internal write authority keyed by each immutable plan; no data or executable callback escapes
// in a plan, and a copy of a plan carries no authority.
const capabilities = new WeakMap<PreparedMutation<unknown>, CommitEntry<unknown>>(),
  documentMetadata = new WeakMap<RuneTree, DocumentMetadataHooks>();

/** Register private document-level metadata hooks without exposing a public setter. */
export function registerDocumentMetadataHooks(tree: RuneTree, hooks: DocumentMetadataHooks): void {
  documentMetadata.set(tree, hooks);
}

/** Bind the immutable effect itself as the authority identity; no second token/map. */
export function registerMutationCommit<Value>(owner: WeakKey, plan: PreparedMutation<Value>,
  storage: StoredMutationDetails<Value>, guard: FuncBoolean,
  apply: FuncResult<Value>, target?: RuneTreeJD, usage?: {before?: ProcessingUsage; after?: ProcessingUsage}): void {
  if (capabilities.has(plan)) {
    throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "mutation.registered");
  }
  capabilities.set(plan, {owner, guard, apply, budget: prepareBudget(owner, storage, target, usage)});
}

/** Single use: authority is consumed before the guard and the write run. */
export function commitStorageMutation<Value>(plan: PreparedMutation<Value>): ReturnType<FuncResult<Value>> {
  const entry = capabilities.get(plan);
  if (!entry) {
    return resultError(ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "mutation.consumed", undefined, {operation: "commitMutation"}));
  }
  capabilities.delete(plan);
  if (!entry.guard()) {
    return resultError(ruleError(RuneTreeErrorCode.OPERATION_FAILED, "mutation.stale", undefined,
      {operation: plan.operation, path: [plan.path]}));
  }
  try {
    entry.budget?.check();
  } catch (cause: unknown) {
    return resultError(<RuneTreeError>cause);
  }
  const attached = attachedTree(entry.owner),
    tree = attached ?? restorationOwners.get(<RuneData>entry.owner),
    shouldTouchDoc = attached !== undefined && plan.changesData && !inTreeObservationScope(attached),
    docHooks = shouldTouchDoc ? documentMetadata.get(attached) : undefined,
    docInfoBefore = docHooks?.snapshot(),
    notify = captureMutationObservation(tree, attached !== undefined, entry.owner, plan),
    result = <ReturnType<FuncResult<Value>>>entry.apply();
  if (result.ok) {
    entry.budget?.commit();
    const docMeta = docHooks && docInfoBefore ? docHooks.touch(docInfoBefore) : undefined;
    notify?.(docMeta);
  }
  return result;
}
