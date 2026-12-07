// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze} from "../core/aliases.js";
import type {RuneTree} from "../classes/runetree.js";
import {
  handlers,
  hasTreeListeners,
  recorders,
  revisions,
  route,
  scopes,
  staves,
  trees,
  type Delivery,
  type Routes,
  type RuneTreeCommitBatch,
  type RuneTreeCommitEffect,
  type Scope,
  type Signal
} from "./observation-state.js";

// One shared synchronous queue, including commits made by recorders and observers.
let pending: Array<() => void> | undefined;

function reportError(tree: RuneTree | undefined, cause: unknown): void {
  try {
    const handler = tree && handlers.get(tree);
    if (handler) {
      handler(cause);
    } else if (typeof globalThis.reportError === "function") {
      globalThis.reportError(cause);
    } else {
      // eslint-disable-next-line no-console
      console.error("RuneTree subscriber error:", cause);
    }
  } catch {
    // Error reporting cannot interrupt committed delivery.
  }
}

function invokeSignal(tree: RuneTree | undefined, listener: Signal): void {
  try {
    listener();
  } catch (cause: unknown) {
    reportError(tree, cause);
  }
}

function collectStaveListeners(routes: Routes): Set<Signal> {
  const listeners = new Set<Signal>();
  for (const [node, own] of routes) {
    const entry = staves.get(node);
    if (entry) {
      for (const listener of entry.children) {
        listeners.add(listener);
      }
      if (own) {
        for (const listener of entry.own) {
          listeners.add(listener);
        }
      }
    }
  }
  return listeners;
}

function deliverObservation(tree: RuneTree | undefined, delivery: Delivery): void {
  // Resolve registrations at delivery time, then preserve the current snapshot.
  const batch = delivery.batch,
    treeListeners = batch && tree ? [...trees.get(tree) ?? []] : [],
    staveListeners = collectStaveListeners(delivery.routes);
  if (batch) {
    for (const listener of treeListeners) {
      invokeSignal(tree, () => listener(batch));
    }
  }
  for (const listener of staveListeners) {
    invokeSignal(tree, listener);
  }
}

function mergeObservationScope(scope: Scope, effects: RuneTreeCommitEffect[], routes: Routes,
  committed: boolean, effectiveChange: boolean): void {
  scope.committed ||= committed;
  scope.effectiveChange ||= effectiveChange;
  for (const effect of effects) {
    scope.effects.push(effect);
  }
  for (const [node, own] of routes) {
    route(scope.routes, node, own);
  }
}

function createDelivery(tree: RuneTree | undefined, kind: RuneTreeCommitBatch["kind"],
  effects: RuneTreeCommitEffect[], routes: Routes, origin: unknown, committed: boolean): Delivery {
  const delivery: Delivery = {routes};
  if (tree && committed) {
    const revision = (revisions.get(tree) ?? 0) + 1;
    revisions.set(tree, revision);
    if (effects.length && hasTreeListeners(tree)) {
      delivery.batch = freeze({revision,
        kind,
        effects: freeze(effects),
        ...(origin === undefined ? {} : {origin})});
    }
  }
  return delivery;
}

function publishRecorder(tree: RuneTree | undefined, delivery: Delivery): void {
  if (tree && delivery.batch) {
    try {
      recorders.get(tree)?.(delivery.batch);
    } catch (cause: unknown) {
      reportError(tree, cause);
    }
  }
}

function enqueueDelivery(tree: RuneTree | undefined, delivery: Delivery): void {
  const outer = pending, queue = pending ??= [];
  queue.push(() => deliverObservation(tree, delivery));
  try {
    // Enqueue before publishing: recorder reentrancy must retain commit order.
    publishRecorder(tree, delivery);
    if (!outer) {
      for (const deliver of queue) {
        deliver();
      }
    }
  } finally {
    if (!outer) {
      pending = undefined;
    }
  }
}

export function commitObservation(tree: RuneTree | undefined, kind: RuneTreeCommitBatch["kind"],
  effects: RuneTreeCommitEffect[], routes: Routes, origin?: unknown, committed = effects.length > 0,
  effectiveChange = false): void {
  const scope = tree && scopes.get(tree)?.at(-1);
  if (scope) {
    mergeObservationScope(scope, effects, routes, committed, effectiveChange);
    return;
  }
  const delivery = createDelivery(tree, kind, effects, routes, origin, committed);
  if (!delivery.batch && !routes.size) {
    return;
  }
  enqueueDelivery(tree, delivery);
}
