// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Coarse guard against quadratic child edits returning (journal/addchild-incremental-plan.md).
// Measured on a Linux VM: about 0.1 ms per insert or delete at 5,000 children, against 2-3 ms
// before incremental checks. Allow concurrent suite load and slower CI hardware while
// keeping the bound below the former 2-3 seconds for 1,000 edits.

import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {RuneTree, RUNETREE_SCHEMA, createInfoJD} from "../../src/internal.ts";
import {INTERNAL_ASSERT_CHILD_INDEX} from "../../src/core/internal.ts";
import {setChildIndexChecks} from "../../src/classes/data.ts";

const CHILDREN = 5000, EDITS = 1000, BOUND_MS = 10000;
// Include fixture construction and coverage instrumentation in the runner timeout.
// The measured edit loop retains its independent 10-second performance bound.
const TEST_TIMEOUT_MS = BOUND_MS + 10000;

function wideDocument() {
  return new RuneTree({ $id: RUNETREE_SCHEMA[0], rtInfo: createInfoJD("wide.json"),
    runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", rtInfo: createInfoJD("wide_description"),
      fields: [{id: 2, key: "title", type: "str", required: true}],
      runes: [{id: 1, name: "node", fields: [2], parentIds: [0, 1], childIds: [1]}]},
    data: [{rune: 1, stave: "parent", title: "P",
      branches: Array.from({length: CHILDREN}, (_, i) => ({rune: 1, stave: `child_${i}`, title: `c${i}`}))}]});
}
const elapsedMs = (action) => {
  const begin = performance.now();
  action();
  return performance.now() - begin;
};

beforeEach(() => {
  // test/setup.mjs installs fake timers, which also replace performance.now and process.hrtime.
  vi.useRealTimers();

  // The self-checks re-walk the child list on every use, which is itself proportional to its length.
  setChildIndexChecks(false);
});
afterEach(() => {
  vi.useFakeTimers();
  setChildIndexChecks(true);

});

test(`${EDITS} inserts into a ${CHILDREN}-child parent stay within ${BOUND_MS} ms`, () => {
  const parent = wideDocument().getBranch("/parent").value;
  const ms = elapsedMs(() => {
    for (let i = 0; i < EDITS; i++) {
      expect(parent.addBranch({rune: 1, stave: `added_${i}`, title: "x"}).ok).toBe(true);
    }
  });
  expect(parent.branches).toHaveLength(CHILDREN + EDITS);
  expect(ms).toBeLessThan(BOUND_MS);
}, TEST_TIMEOUT_MS);

test(`${EDITS} deletions from a ${CHILDREN}-child parent stay within ${BOUND_MS} ms`, () => {
  const parent = wideDocument().getBranch("/parent").value;
  const ms = elapsedMs(() => {
    for (let i = 0; i < EDITS; i++) {
      expect(parent.deleteBranch(`child_${i * 2}`).ok).toBe(true);
    }
  });
  expect(parent.branches).toHaveLength(CHILDREN - EDITS);
  parent[INTERNAL_ASSERT_CHILD_INDEX]();
  expect(ms).toBeLessThan(BOUND_MS);
}, TEST_TIMEOUT_MS);
