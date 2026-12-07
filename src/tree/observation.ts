// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze} from "../core/aliases.js";
import type {RuneData} from "../classes/data.js";
import type {RuneTree} from "../classes/runetree.js";
import type {MetadataChange} from "./mutations.js";

import {
  trees,
  staves,
  scopes,
  recorders,
  handlers,
  type Listener,
  type Signal,
  type Scope,
  type RuneTreeCommitEffect
} from "./observation-state.js";
import {commitObservation} from "./observation-delivery.js";

export type {RuneTreeCommitEffect, RuneTreeCommitBatch} from "./observation-state.js";
export {captureSubtree, hasTreeListeners} from "./observation-state.js";
export {commitObservation} from "./observation-delivery.js";
export {captureRestorationObservation} from "./observation-restoration.js";
export {captureMutationObservation} from "./observation-mutation.js";

function subscribe<T>(listeners: Set<T>, listener: T, cleanup: () => void): () => void {
  listeners.add(listener);
  return () => {
    if (listeners.delete(listener) && !listeners.size) {
      cleanup();
    }
  };
}

export function setCommitRecorder(tree: RuneTree, recorder: Listener): void {
  recorders.set(tree, recorder);
}

export function subscribeTree(tree: RuneTree, listener: Listener): Signal {
  let listeners = trees.get(tree);
  if (!listeners) {
    listeners = new Set();
    trees.set(tree, listeners);
  }
  return subscribe(listeners, (batch) => listener(batch), () => trees.delete(tree));
}

export function subscribeStave(node: RuneData, listener: Signal, children: boolean): Signal {
  let entry = staves.get(node);
  if (!entry) {
    entry = {own: new Set(), children: new Set()};
    staves.set(node, entry);
  }
  const registration = entry;
  return subscribe(children ? entry.children : entry.own, () => listener(), () => {
    if (!registration.own.size && !registration.children.size) {
      staves.delete(node);
    }
  });
}

export function setObservationErrorHandler(tree: RuneTree, handler?: (cause: unknown) => void): void {
  if (handler) {
    handlers.set(tree, handler);
  } else {
    handlers.delete(tree);
  }
}

export function pendingTransactionEffects(tree: RuneTree): readonly RuneTreeCommitEffect[] | undefined {
  const stack = scopes.get(tree);
  return stack?.length === 1 && stack[0] ? freeze([...stack[0].effects]) : undefined;
}

export function inTreeObservationScope(tree: RuneTree): boolean {
  return (scopes.get(tree)?.length ?? 0) > 0;
}

export function hasPendingEffectiveChange(tree: RuneTree): boolean {
  const stack = scopes.get(tree);
  return stack?.length === 1 && Boolean(stack[0]?.effectiveChange);
}

function withDocumentMetadata(effect: RuneTreeCommitEffect, docMeta: MetadataChange): RuneTreeCommitEffect {
  if (effect.operation === "restore") {
    return effect;
  }
  const descriptors: PropertyDescriptorMap = Object.getOwnPropertyDescriptors(effect);
  descriptors["metadata"] = {
    value: freeze([...effect.metadata, docMeta]),
    enumerable: true,
    writable: false,
    configurable: false
  };
  return <RuneTreeCommitEffect>freeze(Object.defineProperties({}, descriptors));
}

function attachDocumentMetadata(effects: RuneTreeCommitEffect[], docMeta: MetadataChange): RuneTreeCommitEffect[] {
  // The only caller passes a non-empty list.
  return [...effects.slice(0, -1), withDocumentMetadata(<RuneTreeCommitEffect>effects.at(-1), docMeta)];
}

export function beginTreeObservation(tree: RuneTree): (success: boolean, docMeta?: MetadataChange) => void {
  const stack = scopes.get(tree) ?? [], scope: Scope = {effects: [], routes: new Map(), committed: false, effectiveChange: false};
  scopes.set(tree, stack);
  stack.push(scope);
  return (success, docMeta) => {
    stack.pop();
    if (!stack.length) {
      scopes.delete(tree);
    }
    if (success && (scope.committed || scope.routes.size)) {
      const effects = docMeta && scope.effects.length ? attachDocumentMetadata(scope.effects, docMeta) : scope.effects;
      commitObservation(tree, "transaction", effects, scope.routes, undefined, scope.committed, scope.effectiveChange);
    }
  };
}
