// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {defineProperty, freeze, getOwnPropertyDescriptor, getPrototypeOf} from "../core/aliases.js";
import type {FuncBoolean, FuncResult, Info, Result, RuneDataJD, RuneTreeJD} from "../core/interfaces.js";
import {isStorageInstance} from "../core/internal.js";
import {dataToRTJD} from "../io/rtj-data.js";
import type {ProcessingUsage} from "../io/processing-limits.js";
import type {RuneData} from "../classes/data.js";
import type {RuneTree} from "../classes/runetree.js";
import {commitStorageMutation, registerMutationCommit} from "./storage-commit.js";
import {attachLazySnapshot, freezeSnapshot} from "./mutation-snapshot.js";

// Preserve the existing internal import path without pulling dispatch into leaf consumers.
export {attachLazySnapshot} from "./mutation-snapshot.js";

// Static Consts (pseudo ENUMs)
export const RuneMutation = freeze(<const>{
  SET_KEY: "setKey",
  DELETE_KEY: "deleteKey",
  UPDATE_KEYS: "updateKeys",
  UPDATE_CHILD: "updateChild",
  ADD_CHILD: "addChild",
  DELETE_CHILD: "deleteChild",
  SET_NAME_LANG: "setNameLang",
  RENAME_BRANCH: "renameBranch",
  MOVE_BRANCH: "moveBranch",
});

export declare type RuneMutation = typeof RuneMutation[keyof typeof RuneMutation];

export interface MetadataChange {
  readonly path: string;
  readonly before: Info;
  readonly after: Info;
}
export interface ReindexedChild {
  readonly before: {readonly path: string; readonly key: string; readonly index: number};
  readonly after: {readonly path: string; readonly key: string; readonly index: number};
}
export interface NodeLocation {
  readonly path: string;
  /** "/" identifies the document root collection. */
  readonly parentPath: string;
  readonly key: string;
  readonly index: number;
}
export interface NodeRelocation {
  readonly before: NodeLocation;
  readonly after: NodeLocation;
}
export interface StructuralChange extends NodeRelocation {
  /** Every node whose path, key or sibling index changes, including descendants. */
  readonly relocations: readonly NodeRelocation[];
}
export interface PreparedMutation<Value> {
  readonly operation: RuneMutation;
  readonly path: string;
  readonly key?: string;
  readonly index?: number;
  /** Surviving direct children renamed by an indexed deletion; descendant paths follow these prefixes. */
  readonly reindexed?: readonly ReindexedChild[];
  /** Atomic rename/move; locations describe the pre-edit and final trees respectively. */
  readonly structural?: StructuralChange;
  /** Field/structure equality only; metadata may still advance on an equal assignment. */
  readonly changesData: boolean;
  /** Detached normalized state affected by the operation, not a document snapshot. */
  readonly before?: RuneDataJD | {name: string; lang: string};
  readonly after?: RuneDataJD | {name: string; lang: string};
  readonly metadata: readonly MetadataChange[];
  /** Type marker only; successful values are delivered by commit. */
  readonly resultType?: Value;
}

export type StoredMutationDetails<Value> = Omit<PreparedMutation<Value>, "before" | "after" | "resultType"> & {
  readonly before?: RuneDataJD | {name: string; lang: string};
  readonly after?: RuneDataJD | {name: string; lang: string};
};

// Internal capability registry: plans never expose storage or executable commits.
const versions = new WeakMap<RuneData | RuneTree, number>();

export function advanceMutationVersion(target: RuneData | RuneTree): void {
  versions.set(target, (versions.get(target) ?? 0) + 1);
}

export function mutationGuard(targets: ReadonlyArray<RuneData | RuneTree>): FuncBoolean {
  const captured = targets.map((target) => versions.get(target) ?? 0);
  return () => targets.every((target, index) => (versions.get(target) ?? 0) === captured[index]);
}

// eslint-disable-next-line @typescript-eslint/no-restricted-types
function hasAccessor(obj: object): boolean {
  for (const desc of Object.values(Object.getOwnPropertyDescriptors(obj))) {
    if (desc.get) {
      return true;
    }
  }
  return false;
}

/** Publish the immutable effect without changing the storage records used for budget accounting. */
export function publishMutation<Value>(owner: WeakKey, detached: StoredMutationDetails<Value>): PreparedMutation<Value> {
  if (!isStorageInstance(owner) && detached.operation !== "setNameLang") {
    for (const property of <const>["before", "after"]) {
      const descriptor = getOwnPropertyDescriptor(detached, property);
      if (descriptor?.get) {
        const read = descriptor.get;
        attachLazySnapshot(detached, property, () => dataToRTJD(read.call(detached)));
      } else if (descriptor?.value !== undefined) {
        defineProperty(detached, property, {...descriptor, value: dataToRTJD(descriptor.value)});
      }
    }
  }
  freezeSnapshot(detached);
  return <PreparedMutation<Value>><unknown>detached;
}

export function prepareOwnedMutation<Value>(owner: WeakKey, details: StoredMutationDetails<Value>,
  guard: FuncBoolean, apply: FuncResult<Value>, target?: RuneTreeJD,
  usage?: {before?: ProcessingUsage; after?: ProcessingUsage}): PreparedMutation<Value> {
  const detached = hasAccessor(details)
      ? Object.create(getPrototypeOf(details), Object.getOwnPropertyDescriptors(details))
      : structuredClone(details),
    plan = publishMutation<Value>(owner, detached);
  registerMutationCommit(owner, plan, details, guard, apply, target, usage);
  return plan;
}

export function commitMutation<Value>(plan: PreparedMutation<Value>): Result<Value> {
  return commitStorageMutation(plan);
}
