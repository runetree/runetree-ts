// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Test-only fixture helper: a finalized RuneSet from canonical RTJ v1 parts (numeric IDs, explicit references, no
// shorthand, aliases or defaults). The shorthand builder moved to runetree-utils/builder in 0.9.5-beta.1; core tests
// that only need a RuneSet build it from canonical input. The literals were recorded from the pre-move builder output.
import {createInfoJD, RUNE_SET_SCHEMA, tryCreateRuneSet} from "../../src/index.ts";

export function canonicalRuneSet(name, fields, runes) {
  return tryCreateRuneSet({$id: RUNE_SET_SCHEMA, rtInfo: createInfoJD(name), fields, runes}).unwrap();
}
