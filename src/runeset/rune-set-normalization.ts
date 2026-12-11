// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import type {RuneSetJD} from "../core/interfaces.js";
import {assertFieldDefinition, assertRuneDefinition} from "./definition-validation.js";
import {assertRuneSetCounts} from "./rune-set-limits.js";
import {
  assertRuneSetGraph,
  assertRunesIdentity,
  finishRuneSetGraph,
  normalizeRuneReferences
} from "./rune-set-graph.js";

/** Validate and finalize a privately owned RuneSet definition in place. */
export function finalizeRuneSetDefinitions(definition: RuneSetJD): RuneSetJD {
  assertRuneSetCounts(definition);
  definition.fields = (definition.fields ?? []).filter((item) => item.id !== 0 && item.id !== 1);
  for (const item of definition.fields) {
    assertFieldDefinition(item);
  }
  definition.fields.sort((a, b) => a.id - b.id);
  // normalizeRuneReferences reads definition.runes, so an absent section is stored as empty first.
  const graph = definition.runes ?? [];
  definition.runes = graph;
  assertRunesIdentity(graph, definition.rtInfo.name);
  for (const rune of graph) {
    assertRuneDefinition(rune);
  }
  definition.runes = finishRuneSetGraph(normalizeRuneReferences(definition));
  assertRuneSetGraph(definition);
  return definition;
}
