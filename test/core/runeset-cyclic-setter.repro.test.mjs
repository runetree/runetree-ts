// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {RuneSet, createInfoJD} from "../../src/index.ts";
import {Rune} from "../../src/extend.ts";

class UnfrozenRuneSet extends RuneSet {}

function makeCyclicPair(set) {
  const root = set.runes.find(r => r.id === 0);
  const runeA = new Rune({id: 1, name: "rune_a", fields: [2], extendIds: [2], parentIds: [0]});
  const runeB = new Rune({id: 2, name: "rune_b", fields: [], extendIds: [1], parentIds: [0]});
  return [root, runeA, runeB];
}

test("unfrozen RuneSet.runes setter rejects mutually-cyclic extendIds", () => {
  const set = new UnfrozenRuneSet({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
    rtInfo: createInfoJD("cyclic_setter_repro"),
    fields: [{id: 2, key: "title", type: "str"}],
    runes: [{id: 1, name: "entry", fields: [2]}]
  });
  expect(Object.isFrozen(set)).toBe(false);

  const cyclicRunes = makeCyclicPair(set);
  expect(() => {
    set.runes = cyclicRunes;
  }).toThrow();
});

test("getFieldsByRune does not crash with RangeError after setting runes", () => {
  const set = new UnfrozenRuneSet({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
    rtInfo: createInfoJD("cyclic_setter_repro"),
    fields: [{id: 2, key: "title", type: "str"}],
    runes: [{id: 1, name: "entry", fields: [2]}]
  });
  const cyclicRunes = makeCyclicPair(set);
  try {
    set.runes = cyclicRunes;
  } catch {
    // Expected once fixed.
  }
  expect(() => set.getFieldsByRune(1)).not.toThrow();
});
