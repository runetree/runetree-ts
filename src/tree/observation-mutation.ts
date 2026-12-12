// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze} from "../core/aliases.js";
import type {RuneData} from "../classes/data.js";
import type {RuneTree} from "../classes/runetree.js";
import {INTERNAL_CHILDREN, INTERNAL_PARENT_REF, liveChildList} from "../core/internal.js";
import type {RuneDataJD} from "../core/interfaces.js";
import {jsonEqual} from "../util/std-funcs.js";
import type {MetadataChange, PreparedMutation} from "./mutations.js";
import {attachLazySnapshot} from "./mutation-snapshot.js";
import {
  advanceRevision,
  captureSubtree,
  changed,
  hasTreeListeners,
  locationOf,
  lookup,
  route,
  staves,
  type Routes,
  type RuneTreeCommitEffect
} from "./observation-state.js";
import {commitObservation} from "./observation-delivery.js";

function sourceHasListeners(tree: RuneTree | undefined, owner: WeakKey, plan: PreparedMutation<unknown>): boolean {
  // Structural edits can involve multiple branches; the commit resolves their affected identities.
  if (owner === tree || plan.structural || plan.operation === "addChild" || plan.operation === "deleteChild") {
    return true;
  }
  for (let node: RuneData | undefined = <RuneData>owner; node; node = node[INTERNAL_PARENT_REF]) {
    if (staves.has(node)) {
      return true;
    }
  }
  return false;
}

type Capture = ReturnType<typeof createCapture>;

// Keep collection access live across the write; retain pre-write node identities separately.
function createCapture(tree: RuneTree | undefined, attached: boolean, owner: WeakKey, plan: PreparedMutation<unknown>) {
  const record = attached && hasTreeListeners(tree),
    source = owner === tree ? undefined : <RuneData>owner,
    structural = plan.structural,
    parent = source ?? lookup(tree, structural?.before.parentPath ?? "/"),
    childOp = plan.operation === "addChild" || plan.operation === "deleteChild",
    collection = (): readonly RuneData[] | undefined => (source ? liveChildList<RuneData>(source) : <RuneData[] | undefined>tree?.data),
    currentChild = childOp ? <RuneData | undefined>collection()?.[plan.index ?? 0] : source,
    target = structural ? lookup(tree, structural.before.path) : currentChild,
    routes: Routes = new Map(), nodes = new Set<RuneData>();
  return {tree, attached, plan, record, source, structural, parent, childOp, collection, target, routes, nodes};
}

function captureInitialRoutes(capture: Capture): void {
  const {plan, structural, parent, childOp, target, routes, nodes} = capture;
  if (target && plan.operation !== "addChild") {
    nodes.add(target);
  }
  if (childOp || structural) {
    route(routes, parent, false);
  }
  if (childOp && parent) {
    nodes.add(parent);
  }
  if (plan.operation === "deleteChild" || (!childOp && !structural) ||
      (structural && structural.before.key !== structural.after.key)) {
    changed(routes, target);
  }
}

/** Resolves relocated paths against one key index per parent, so moving among n siblings is not n path walks. */
function relocationLookup(tree: RuneTree | undefined): (path: string) => RuneData | undefined {
  const byParent = new Map<string, Map<string, RuneData>>();
  return (path) => {
    const cut = path.lastIndexOf("/");
    if (cut <= 0) {
      return lookup(tree, path);
    }
    const parentPath = path.slice(0, cut);
    let children = byParent.get(parentPath);
    if (!children) {
      const parentNode = lookup(tree, parentPath);
      children = new Map((parentNode?.[INTERNAL_CHILDREN] ?? []).map((child) => [child.stave, child]));
      byParent.set(parentPath, children);
    }
    return children.get(path.slice(cut + 1));
  };
}

function captureRelocations(capture: Capture): void {
  const {tree, plan, structural, target, routes, nodes} = capture, find = relocationLookup(tree);
  for (const relocation of structural?.relocations ?? []) {
    const node = find(relocation.before.path);
    if (relocation.before.path !== relocation.after.path) {
      route(routes, node, true);
    }
    if (node && relocation.before.key !== relocation.after.key &&
        (node !== target || plan.operation === "renameBranch")) {
      nodes.add(node);
      changed(routes, node);
    }
  }
}

function captureReindexed(capture: Capture): void {
  const {plan, collection, routes, nodes} = capture,
    // Read the child list once rather than once per reindexed sibling.
    children = plan.reindexed?.length ? collection() : undefined;
  for (const relocation of plan.reindexed ?? []) {
    const node = <RuneData | undefined>children?.[relocation.before.index];
    if (node) {
      nodes.add(node);
      changed(routes, node);
    }
  }
}

function captureMetadata(capture: Capture): void {
  const {tree, attached, plan, source, routes, nodes} = capture;
  for (const change of plan.metadata) {
    if (jsonEqual(change.before, change.after)) {
      continue;
    }
    let node = source;
    while (node && node.path !== change.path) {
      node = node[INTERNAL_PARENT_REF];
    }
    node ??= attached ? lookup(tree, change.path) : undefined;
    if (node) {
      nodes.add(node);
      changed(routes, node);
    }
  }
}

function captureBefore(capture: Capture) {
  const {plan, record, structural, parent, target} = capture,
    from = structural?.before ?? (record && plan.operation === "deleteChild" && target
      ? locationOf(target, parent, plan.index ?? 0) : undefined),
    deleted = record && plan.operation === "deleteChild" ? target?.[captureSubtree]() : undefined;
  return {from, deleted};
}

function captureAfter(capture: Capture) {
  const {tree, plan, record, structural, parent, collection, routes, nodes} = capture;
  if (structural) {
    const nextParent = lookup(tree, structural.after.parentPath);
    route(routes, nextParent, false);
    if (parent) {
      nodes.add(parent);
    }
    if (nextParent) {
      nodes.add(nextParent);
    }
  }
  let to = structural?.after,
    addedSnapshot: RuneDataJD | undefined;
  if (plan.operation === "addChild") {
    const added = <RuneData | undefined>collection()?.[plan.index ?? 0];
    if (added) {
      nodes.add(added);
      changed(routes, added);
      if (record) {
        to = locationOf(added, parent, plan.index ?? 0);
        addedSnapshot = added[captureSubtree]();
      }
    }
  }
  return {to, addedSnapshot};
}

function captureEffects(capture: Capture, before: ReturnType<typeof captureBefore>, 
  after: ReturnType<typeof captureAfter>, docMeta?: MetadataChange): RuneTreeCommitEffect[] {
  const {plan, nodes} = capture, {from, deleted} = before, {to, addedSnapshot} = after,
    effects: RuneTreeCommitEffect[] = [];
  if (capture.record) {
    // Copy descriptors without evaluating prepared mutation snapshot getters.
    const descriptors: PropertyDescriptorMap = Object.getOwnPropertyDescriptors(plan);
    if (deleted) {
      delete descriptors["before"];
    }
    if (addedSnapshot) {
      delete descriptors["after"];
    }
    if (docMeta) {
      descriptors["metadata"] = {
        value: freeze([...plan.metadata, docMeta]),
        enumerable: true,
        writable: false,
        configurable: false
      };
    }
    const effect = Object.defineProperties({nodes: freeze([...nodes]),
      ...(from ? {from} : {}),
      ...(to ? {to} : {})}, descriptors);
    if (deleted) {
      attachLazySnapshot(effect, "before", () => structuredClone(deleted));
    }
    if (addedSnapshot) {
      attachLazySnapshot(effect, "after", () => structuredClone(addedSnapshot));
    }
    effects.push(<RuneTreeCommitEffect>freeze(effect));
  }
  return effects;
}

export function captureMutationObservation(tree: RuneTree | undefined, attached: boolean, owner: WeakKey,
  plan: PreparedMutation<unknown>): ((docMeta?: MetadataChange) => void) | undefined {
  if (!plan.changesData && !plan.metadata.some((change) => !jsonEqual(change.before, change.after))) {
    return;
  }
  if (!sourceHasListeners(tree, owner, plan) && !(attached && hasTreeListeners(tree))) {
    return attached && tree ? () => advanceRevision(tree, plan.changesData) : undefined;
  }
  const capture = createCapture(tree, attached, owner, plan);
  captureInitialRoutes(capture);
  captureRelocations(capture);
  captureReindexed(capture);
  captureMetadata(capture);
  const before = captureBefore(capture);
  return (docMeta?: MetadataChange) => {
    const after = captureAfter(capture), effects = captureEffects(capture, before, after, docMeta);
    commitObservation(tree, "mutation", effects, capture.routes, undefined, attached, attached && plan.changesData);
  };
}
