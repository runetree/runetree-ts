// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze} from "../core/aliases.js";
import type {RuneData} from "../classes/data.js";
import type {RuneTree} from "../classes/runetree.js";
import type {Result, RuneTreeJD} from "../core/interfaces.js";
import {captureRestorationObservation} from "./observation.js";
import {type BudgetCommit, prepareReplacementBudget} from "../io/processing-limits.js";
import {resultError, resultOk, RuneTreeError, RuneTreeErrorCode, ruleError} from "../util/error.js";

export interface RestorationBinding { readonly path: string; readonly node: RuneData; }
export interface PreparedRestoration { readonly kind: "restoration"; }
export type RestorationTargetBinding = {readonly path: string; readonly node: RuneData} |
  {readonly path: string; readonly create: true};
export interface PreparedDocumentRestoration {
  readonly plan: PreparedRestoration;
  readonly bindings: readonly RestorationBinding[];
}
// Preserve the existing internal import path and singleton registry identity.
export {nodeRestorers, restorationOwners} from "./restoration-state.js";
export type {NodeRestoration} from "./restoration-state.js";

interface RestorationEntry {owner: RuneTree; guard: () => boolean; apply: () => void; budget?: BudgetCommit | undefined;}
const capabilities = new WeakMap<PreparedRestoration, RestorationEntry>();

export function prepareRestoration(owner: RuneTree, guard: () => boolean, apply: () => void,
  target?: RuneTreeJD): PreparedRestoration {
  const plan: PreparedRestoration = freeze({kind: "restoration"});
  capabilities.set(plan, {owner, guard, apply, budget: target ? prepareReplacementBudget(owner, target) : undefined});
  return plan;
}
export function commitRestoration(owner: RuneTree, plan: PreparedRestoration, origin?: unknown, publish?: () => void): Result<boolean> {
  const entry = capabilities.get(plan);
  if (!entry || entry.owner !== owner) {
    return resultError(ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "restore.plan.invalid", undefined,
      {operation: "commitPreparedRestoration"}));
  }
  capabilities.delete(plan);
  if (!entry.guard()) {
    return resultError(ruleError(RuneTreeErrorCode.OPERATION_FAILED, "restore.stale", undefined, {operation: "commitPreparedRestoration"}));
  }
  try {
    entry.budget?.check();
  } catch (cause: unknown) {
    return resultError(<RuneTreeError>cause);
  }
  const notify = captureRestorationObservation(owner, origin);
  entry.apply();
  entry.budget?.commit();
  publish?.();
  notify();
  return resultOk(true);
}
