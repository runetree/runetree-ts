// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {INTERNAL_CHILD_INDEX} from "../core/internal.js";
import type {Result} from "../core/interfaces.js";
import type {RuneData} from "./data.js";
import {runWithStructuralAuthority} from "../core/structural-authority.js";
import {resultError, resultOk, RuneTreeErrorCode, ruleError, ruleMessage} from "../util/error.js";

/*
  Sibling bookkeeping for RuneData children: positions, the key and per-rune count indexes,
  and the cardinality check for removals. RuneData owns the child list and its indexes; these are
  the parts that need none of its private state.
*/

/** Sibling indexes: key -> child, and rune id -> number of children of that rune. */
export interface ChildIndex {
  readonly byKey: Map<string, RuneData>;
  readonly counts: Map<number, number>;
}

/** Lists at or below this length are scanned for read-only lookups rather than indexed. */
export const SCAN_LOOKUP_MAX = 8;

// Child-index self-checks: when enabled (tests), every use of a node's sibling indexes is verified
// against its child list, so a missed update fails at once instead of producing a wrong decision.
let childIndexChecks = false;

/** Internal test hook; not part of the package exports. */
export function setChildIndexChecks(enabled: boolean): void {
  childIndexChecks = enabled;
}

export function childIndexChecksEnabled(): boolean {
  return childIndexChecks;
}

// Index update: Reassign sibling runtime indexes after structural changes; include these consequences in the parent operation.
export function reIndexRuneData(dataList: RuneData[]) {
  runWithStructuralAuthority(() => {
    for (const [newIdx, childRef] of dataList.entries()) {
      childRef[INTERNAL_CHILD_INDEX] = newIdx;
    }
  });
}

// Validation: Check required-child cardinality before a deletion can commit.
export function validateDelete(checkChild: RuneData, dataGroup: readonly RuneData[],
  sameRuneCount?: number): Result<boolean> {
  // sameRuneCount: siblings of the child's rune including the child, when an index already knows it.
  const limiter = checkChild.runeDefinition,
    remaining = sameRuneCount === undefined
      ? dataGroup.filter((node) => node !== checkChild && node.runeId === checkChild.runeId).length
      : sameRuneCount - 1;
  if (checkChild.runeId === 0) {
    return resultError(ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "record.delete.system", {stave: checkChild.stave}));
  }
  if (remaining < limiter.minCount) {
    return resultError(ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "record.delete.count", {stave: checkChild.stave}));
  }
  return resultOk(true);
}

/** Build both indexes from a child list. */
export function buildChildIndex(children: readonly RuneData[]): ChildIndex {
  const byKey = new Map<string, RuneData>(), counts = new Map<number, number>();
  for (const child of children) {
    byKey.set(child.stave, child);
    counts.set(child.runeId, (counts.get(child.runeId) ?? 0) + 1);
  }
  return {byKey, counts};
}

/**
 * Consistency check: positions must be 0..n-1, and indexes (when built) must describe the child list
 * exactly. Throws on the first mismatch; `path` names the parent in the message.
 */
export function verifyChildIndex(children: readonly RuneData[], index: ChildIndex | undefined, path: string): void {
  children.forEach((child, position) => {
    if (child[INTERNAL_CHILD_INDEX] !== position) {
      throw new Error(ruleMessage("internal.child-index.position",
        {stave: child.stave, index: child[INTERNAL_CHILD_INDEX], expected: position}));
    }
  });
  if (!index) {
    return;
  }
  const expected = buildChildIndex(children);
  for (const child of children) {
    if (index.byKey.get(child.stave) !== child) {
      throw new Error(ruleMessage("internal.child-index.key", {stave: child.stave}));
    }
  }
  if (index.byKey.size !== children.length || index.counts.size !== expected.counts.size
    || [...expected.counts].some(([runeId, count]) => index.counts.get(runeId) !== count)) {
    throw new Error(ruleMessage("internal.child-index.mismatch", {path}));
  }
}
