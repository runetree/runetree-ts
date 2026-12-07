// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze} from "../core/aliases.js";
import type {RuneData} from "../classes/data.js";
import type {RuneTree} from "../classes/runetree.js";
import {INTERNAL_CHILDREN} from "../core/internal.js";
import type {RuneDataJD} from "../core/interfaces.js";
import {jsonEqual} from "../util/std-funcs.js";
import type {NodeLocation} from "./mutations.js";
import {attachLazySnapshot} from "./mutation-snapshot.js";
import {captureSubtree, hasTreeListeners, locationOf, route,
  type Routes, type RuneTreeCommitEffect, type Signal} from "./observation-state.js";
import {commitObservation} from "./observation-delivery.js";

interface Position {
  parent: RuneData | undefined;
  children: readonly RuneData[];
  location: NodeLocation;
  data: RuneDataJD;
}

function positions(tree: RuneTree): Map<RuneData, Position> {
  const result = new Map<RuneData, Position>(),
    walk = (nodes: readonly RuneData[], parent?: RuneData) => {
      nodes.forEach((node, index) => {
        const children = node[INTERNAL_CHILDREN]?.slice() ?? [];
        result.set(node, {parent, children, data: node[captureSubtree](false), location: locationOf(node, parent, index)});
        walk(children, node);
      });
    };
  walk(<RuneData[]>tree.data);
  return result;
}

function freezeRecord<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) {
      freezeRecord(child);
    }
    freeze(value);
  }
  return value;
}

function routeRestoredNode(routes: Routes, node: RuneData, first: Position | undefined,
  last: Position | undefined, own: boolean): void {
  if (own) {
    route(routes, node, true);
    route(routes, first?.parent, false);
    route(routes, last?.parent, false);
  }
  if (first && last && first.location.path !== last.location.path) {
    route(routes, node, true);
  }
  if (first && last && (first.children.length !== last.children.length ||
      first.children.some((child, index) => child !== last.children[index]))) {
    route(routes, node, false);
  }
}

function restoredNodeEffect(node: RuneData, first: Position | undefined, last: Position | undefined,
  origin: unknown): RuneTreeCommitEffect {
  const effect = <const>{operation: "restore",
    ...(origin === undefined ? {} : {origin}),
    node,
    nodes: freeze([node]),
    ...(first ? {from: first.location} : {}),
    ...(last ? {to: last.location} : {})};
  if (first) {
    attachLazySnapshot(effect, "before", () => structuredClone(first.data));
  }
  if (last) {
    attachLazySnapshot(effect, "after", () => structuredClone(last.data));
  }

  return freeze(effect);
}

function collectRestoredNodes(before: Map<RuneData, Position>, after: Map<RuneData, Position>,
  record: boolean, origin: unknown) {
  const effects: RuneTreeCommitEffect[] = [], routes: Routes = new Map();
  let committed = false;
  // Visit retained identities in their original order, then newly attached identities.
  for (const node of new Set([...before.keys(), ...after.keys()])) {
    const first = before.get(node), last = after.get(node),
      own = !first || !last || !jsonEqual(first.data, last.data),
      moved = !first || !last || first.parent !== last.parent || first.location.index !== last.location.index;
    routeRestoredNode(routes, node, first, last, own);
    committed ||= own || moved;
    if (record && (own || moved)) {
      effects.push(restoredNodeEffect(node, first, last, origin));
    }
  }
  return {effects, routes, committed};
}

function documentEffect(tree: RuneTree, info: RuneTree["rtInfo"], lang: RuneTree["lang"],
  origin: unknown): RuneTreeCommitEffect {
  return freeze({operation: "restore",
    ...(origin === undefined ? {} : {origin}),
    nodes: freeze([]),
    before: freezeRecord({...info, lang}),
    after: freezeRecord({...tree.rtInfo, lang: tree.lang})});
}

export function captureRestorationObservation(tree: RuneTree, origin: unknown): Signal {
  const before = positions(tree), info = tree.rtInfo, lang = tree.lang;
  return () => {
    const record = hasTreeListeners(tree), after = positions(tree),
      changes = collectRestoredNodes(before, after, record, origin);
    if (!jsonEqual(info, tree.rtInfo) || lang !== tree.lang) {
      changes.committed = true;
      if (record) {
        changes.effects.push(documentEffect(tree, info, lang, origin));
      }
    }
    commitObservation(tree, "restoration", changes.effects, changes.routes, origin, changes.committed);
  };
}
