// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze, isArray} from "../core/aliases.js";
import type {RuneData} from "../classes/data.js";
import type {RuneTree} from "../classes/runetree.js";
import {INTERNAL_PARENT_REF} from "../core/internal.js";
import type {Info, RuneDataJD} from "../core/interfaces.js";
import type {NodeLocation, PreparedMutation} from "./mutations.js";

export type RuneTreeCommitEffect = (PreparedMutation<unknown> & {readonly nodes: readonly RuneData[];
  readonly from?: NodeLocation; readonly to?: NodeLocation}) |
  {readonly operation: "restore"; readonly nodes: readonly RuneData[]; readonly node?: RuneData;
    readonly before?: RuneDataJD | Info; readonly after?: RuneDataJD | Info;
    readonly from?: NodeLocation; readonly to?: NodeLocation; readonly origin?: unknown};

export interface RuneTreeCommitBatch {
  readonly revision: number;
  readonly kind: "mutation" | "transaction" | "restoration";
  readonly effects: readonly RuneTreeCommitEffect[];
  readonly origin?: unknown;
}

export type Listener = (batch: RuneTreeCommitBatch) => void;
export type Signal = () => void;
export const captureSubtree = Symbol("captureSubtree");

export type Routes = Map<RuneData, boolean>;
export interface Delivery {
  batch?: RuneTreeCommitBatch;
  routes: Routes;
}
export interface Scope {
  effects: RuneTreeCommitEffect[];
  routes: Routes;
  committed: boolean;
  effectiveChange: boolean;
}

export const trees = new WeakMap<RuneTree, Set<Listener>>(),
  staves = new WeakMap<RuneData, {own: Set<Signal>; children: Set<Signal>}>(),
  scopes = new WeakMap<RuneTree, Scope[]>(),
  revisions = new WeakMap<RuneTree, number>(),
  recorders = new WeakMap<RuneTree, Listener>(),
  handlers = new WeakMap<RuneTree, (cause: unknown) => void>();

export function route(routes: Routes, node: RuneData | undefined, own: boolean): void {
  if (node && staves.has(node)) {
    routes.set(node, own || routes.get(node) === true);
  }
}

export function changed(routes: Routes, node: RuneData | undefined): void {
  route(routes, node, true);
  route(routes, node?.[INTERNAL_PARENT_REF], false);
}

export function hasTreeListeners(tree: RuneTree | undefined): boolean {
  return tree !== undefined && (trees.has(tree) || recorders.has(tree));
}

export function advanceRevision(tree: RuneTree, effectiveChange = false): void {
  const scope = scopes.get(tree)?.at(-1);
  if (scope) {
    scope.committed = true;
    scope.effectiveChange ||= effectiveChange;
  } else {
    revisions.set(tree, (revisions.get(tree) ?? 0) + 1);
  }
}

export function lookup(tree: RuneTree | undefined, path: string): RuneData | undefined {
  if (tree && path && path !== "/") {
    const found = tree.getBranch(path);
    if (found.ok && !isArray(found.value)) {
      return <RuneData>found.value;
    }
  }
  return undefined;
}

export function locationOf(node: RuneData, parent: RuneData | undefined, index: number): NodeLocation {
  return freeze({path: node.path, parentPath: parent?.path ?? "/", key: node.stave, index});
}
