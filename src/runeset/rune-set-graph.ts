// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {objectEntries} from "../core/aliases.js";
import type {RuneFieldJD, RuneJD, RuneProps, RuneSetJD} from "../core/interfaces.js";
import {RUNESET_LIMITS} from "../core/statics.js";
import type {IRune} from "../classes/class-interfaces.js";
import {createValidError, RuneTreeErrorCode, ruleError} from "../util/error.js";
import {assertPropertyBounds} from "./rune-set-limits.js";
import {isEmptyValue} from "../util/std-funcs.js";
import {hasSeqIds, hasUniqKeys} from "../util/verify.js";
import {normKeyProps} from "../util/immutables.js";

/** Identity checks precede reference filtering, so malformed definitions cannot disappear. */
export function assertRunesIdentity(runeSet: RuneJD[], name: string): void {
  if (!hasUniqKeys(runeSet)) {
    throw ruleError(RuneTreeErrorCode.INVALID_JD, "runeset.runes.duplicate-key", {runeset: name},
      {operation: "resolveRunes", jdType: "RuneSet"});
  } else if (!hasSeqIds(runeSet)) {
    throw ruleError(RuneTreeErrorCode.INVALID_JD, "runeset.runes.id-gap", {runeset: name},
      {operation: "resolveRunes", jdType: "RuneSet"});
  }
}

/** Every rune and item id a graph mentions must be defined. */
export function normalizeRuneFieldReferences(inDescJD: RuneSetJD) {
  const graph: RuneJD[] = (inDescJD.runes) ? inDescJD.runes : [],
    items: RuneFieldJD[] = inDescJD.fields || [],
    definedEnts: number[] = [0],
    definedItems: number[] = items.map((entry) => entry.id);
  let mentionedEnts: number[] = [],
    mentionedItems: number[] = [];

  for (const rune of graph) {
    definedEnts.push(rune.id);
    if (rune.parentIds) {
      mentionedEnts = mentionedEnts.concat(rune.parentIds);
    }
    if (rune.fields) {
      mentionedItems = mentionedItems.concat(rune.fields);
    }
    if (rune.childIds) {
      mentionedEnts = mentionedEnts.concat(rune.childIds);
    }
    if (rune.extendIds) {
      mentionedEnts = mentionedEnts.concat(rune.extendIds);
    }
  }
  mentionedEnts = [...new Set(mentionedEnts)];
  for (const entId of mentionedEnts) {
    if (definedEnts.indexOf(entId) === -1) {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, "runeset.ref.rune", {id: entId},
        {jdType: "RuneSet", operation: "normalizeRuneFieldReferences"});
    }
  }
  mentionedItems = [...new Set(mentionedItems)];
  for (const fieldId of mentionedItems) {
    if (definedItems.indexOf(fieldId) === -1) {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, "runeset.ref.field", {id: fieldId},
        {jdType: "RuneSet", operation: "normalizeRuneFieldReferences"});
    }
  }
}

/** Reject circular or repeated extendIds ancestry. */
export function assertNoCycles(graph: ReadonlyArray<{id: number; extendIds?: readonly number[] | undefined}>): void {
  const runes = new Map(graph.map((rune) => [rune.id, rune]));
  for (const root of graph) {
    const seen = new Set<number>(), visiting = new Set<number>([root.id]),
      visit = (rune: typeof root): void => {
        for (const id of rune.extendIds ?? []) {
          if (visiting.has(id)) {
            throw ruleError(RuneTreeErrorCode.INVALID_JD, "rune.extend.cycle");
          }
          if (seen.has(id)) {
            throw ruleError(RuneTreeErrorCode.INVALID_JD, "rune.extend.repeat");
          }
          seen.add(id);
          const base = runes.get(id);
          if (!base) {
            throw ruleError(RuneTreeErrorCode.MISSING_REFERENCE, "rune.extend.base-missing");
          }
          visiting.add(id); visit(base); visiting.delete(id);
        }
      };
    visit(root);
  }
}

/** Replace each Rune's props with its effective (inherited, then own) properties. */
export function extendRuneKeys(graph: RuneJD[]): RuneJD[] {
  const runes = new Map(graph.map((rune) => [rune.id, rune])),
    resolved = new Map<number, RuneProps>(),
    depths = new Map<number, number>(),
    visiting = new Set<number>(),
    resolve = (id: number): RuneProps => {
      const cached = resolved.get(id);
      if (cached) {
        return cached;
      }
      const rune = runes.get(id);
      if (!rune || visiting.has(id)) {
        throw createValidError("rune.extend.unresolved", {id}, "resolveRunes");
      }
      visiting.add(id);
      const properties: RuneProps = {};
      let depth = 0;
      for (const base of [...(rune.extendIds ?? [])].sort((a, b) => a - b)) {
        Object.assign(properties, resolve(base));
        depth = Math.max(depth, (depths.get(base) ?? 0) + 1);
        if (depth > RUNESET_LIMITS.maxInheritanceDepth) {
          throw createValidError("rune.extend.depth", {max: RUNESET_LIMITS.maxInheritanceDepth}, "resolveRunes");
        }
      }
      Object.assign(properties, rune.props ?? {});
      assertPropertyBounds(properties);
      visiting.delete(id);
      depths.set(id, depth);
      resolved.set(id, properties);
      return properties;
    };
  // Resolve against declared definitions before replacing any with effective properties.
  for (const rune of graph) {
    resolve(rune.id);
  }
  for (const rune of graph) {
    const properties = resolved.get(rune.id);
    if (properties && !isEmptyValue(properties)) {
      rune.props = {...properties};
    }
  }
  return graph;
}

/** Properties of the base Runes, in extendIds order. */
export function getParentProps(rune: RuneJD | IRune, graph: Array<RuneJD | IRune>): RuneProps[] {
  let parentProps: RuneProps[] = [];
  if (rune.extendIds) {
    for (const parentId of rune.extendIds) {
      const found = graph.find((entry) => entry.id === parentId),
        props = found && found.props;
      if (props) {
        parentProps.push({...props});
      }
    }
  }

  return parentProps;
}

/** Merge property sets left to right. */
export function assignSdProps(parentFlats: RuneProps[]): RuneProps {
  let rtnFV: RuneProps = {};
  for (const pFlat of parentFlats) {
    Object.assign(rtnFV, pFlat);
  }
  return rtnFV;
}

/** Deduplicate and sort an rune's id lists in place. */
export function sortUniqueRuneReferences(runeJD: RuneJD): RuneJD {
  if (runeJD.childIds) {
    runeJD.childIds = [...new Set([...runeJD.childIds])];
    runeJD.childIds.sort((a, b) => a - b);
  }
  if (runeJD.fields) {
    runeJD.fields = [...new Set([...runeJD.fields])];
    runeJD.fields.sort((a, b) => a - b);
  }
  if (runeJD.extendIds) {
    runeJD.extendIds = [...new Set([...runeJD.extendIds])];
    runeJD.extendIds.sort((a, b) => a - b);
  }
  if (runeJD.parentIds) {
    runeJD.parentIds = [...new Set([...runeJD.parentIds])];
    runeJD.parentIds.sort((a, b) => a - b);
  }
  return runeJD;
}

/** Normalize already shape-checked, privately owned definitions against the full ancestry. */
export function normalizeRuneReferences(definition: RuneSetJD): RuneJD[] {
  const graph = definition.runes,
    byId = new Map(graph.map((rune) => [rune.id, rune]));
  for (const rune of graph) {
    if (rune.fields) {
      rune.fields = rune.fields.filter((id) => id !== 0 && id !== 1);
    }
    sortUniqueRuneReferences(rune);
  }
  for (const rune of graph) {
    for (const base of rune.extendIds ?? []) {
      if (!byId.has(base)) {
        throw ruleError(RuneTreeErrorCode.INVALID_JD, "rune.extend.missing", {rune: base, base: rune.name},
          {jdType: "RuneSet", operation: "normalizeRuneReferences"});
      }
    }
  }
  // Validate before filtering can erase references, and before recursively resolving ancestry.
  normalizeRuneFieldReferences(definition);
  assertNoCycles(graph);
  const effective = new Map<number, Set<number>>(),
    resolve = (id: number): Set<number> => {
      const cached = effective.get(id);
      if (cached) {
        return cached;
      }
      const rune = byId.get(id);
      if (!rune) {
        throw createValidError("rune.extend.unresolved", {id}, "normalizeRuneReferences");
      }
      const fields = new Set(rune.fields ?? []);
      for (const base of rune.extendIds ?? []) {
        for (const field of resolve(base)) {
          fields.add(field);
        }
      }
      effective.set(id, fields);
      return fields;
    };
  // Resolve every union before changing any own field lists; input order must not matter.
  for (const rune of graph) {
    resolve(rune.id);
  }
  for (const rune of graph) {
    const inherited = new Set<number>();
    for (const base of rune.extendIds ?? []) {
      for (const field of resolve(base)) {
        inherited.add(field);
      }
    }
    if (rune.fields) {
      rune.fields = rune.fields.filter((id) => !inherited.has(id));
    }
  }
  return graph.filter((rune) => rune.id !== 0);
}

/** Final normalization follows raw definition validation and reference filtering. */
export function finishRuneSetGraph(graph: RuneJD[]): RuneJD[] {
  graph.forEach(sortUniqueRuneReferences);
  return extendRuneKeys(graph.sort((a, b) => a.id - b.id));
}

/** Reject any mandatory expansion that cannot terminate, including unused definitions. */
export function assertNoRequiredCycles(graph: readonly RuneJD[]): void {
  const byId = new Map(graph.map((rune) => [rune.id, rune])),
    done = new Set<number>(), stack: number[] = [],
    visit = (rune: RuneJD): void => {
      const cycleAt = stack.indexOf(rune.id);
      if (cycleAt !== -1) {
        const cycle = [...stack.slice(cycleAt), rune.id].map((id) => (byId.get(id)?.name ?? "") + "(" + id + ")").join(" -> ");
        throw ruleError(RuneTreeErrorCode.INVALID_JD, "rune.children.required-cycle", {cycle},
          {jdType: "RuneSet", operation: "requiredCycles"});
      }
      if (done.has(rune.id)) {
        return;
      }
      stack.push(rune.id);
      for (const id of [...(rune.childIds ?? [])].sort((a,b) => a-b)) {
        const child = byId.get(id);
        if (child && (child.minCount ?? 0) > 0 && child.parentIds?.includes(rune.id)) {
          visit(child);
        }
      }
      stack.pop();
      done.add(rune.id);
    };
  for (const rune of [...graph].sort((a,b) => a.id-b.id)) {
    visit(rune);
  }
}

/** Mandatory reference/cycle checks, independent of optional extension checks. */
export function assertRuneSetGraph(input: RuneSetJD): void {
  normalizeRuneFieldReferences(input);
  if (input.runes) {
    assertNoCycles(input.runes);
    assertNoRequiredCycles(input.runes);
  }
}

/** Export only own properties differing from inherited properties. */
export function resolveRuneProps(rune: IRune, graph: IRune[]): RuneProps {
  const current = rune.props, parents = getParentProps(rune, graph);
  if (!current || isEmptyValue(current)) {
    return {};
  }
  if (parents.length === 0) {
    return normKeyProps(current);
  }
  const inherited = assignSdProps(parents), result: RuneProps = {};
  for (const [key, value] of objectEntries(current)) {
    if (value !== inherited[key]) {
      result[key] = value;
    }
  }
  return result;
}

