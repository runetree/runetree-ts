// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import type {RuneData} from "../classes/data.js";
import type {WalkContext} from "../core/interfaces.js";

/** A walk bound to its owner, so subclass overrides of `walk` still apply. */
export type NodeWalk = (visitor: (node: RuneData, context: WalkContext) => void | false) => void;

/** Shared body of `RuneTree.filter` and `RuneData.filter`. */
export function filterNodes(walk: NodeWalk, predicate: (node: RuneData) => boolean): RuneData[] {
  const results: RuneData[] = [];
  walk((node) => {
    if (predicate(node)) {
      results.push(node);
    }
  });
  return results;
}

/**
 * Shared body of `RuneTree.find` and `RuneData.find`: the first match in pre-order, the order `filter` uses.
 * `walk` has no early exit, so after a match every remaining node is skipped without calling the predicate.
 */
export function findNode(walk: NodeWalk, predicate: (node: RuneData) => boolean): RuneData | undefined {
  let found: RuneData | undefined;
  walk((node, ctx) => {
    if (found === undefined && !predicate(node)) {
      return undefined;
    }
    found ??= node;
    ctx.skip();
    return false;
  });
  return found;
}
