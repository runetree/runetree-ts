// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze, getOwnPropertyDescriptor, getPrototypeOf, isArray} from "../core/aliases.js";
import {PROTOTYPE_NAMES} from "../core/statics.js";
import {isArrayIndex, isContainerPrototype, isDataDescriptor, isOrdinaryPrimitive} from "../core/value-checks.js";
import {RuneTreeErrorCode, ruleError} from "../util/error.js";
import {checkTotals, processingRefusal, type ProcessingUsage, type RuneTreeProcessingLimits} from "./processing-policy.js";

export type ProcessingKind = "document" | "records" | "record" | "metadata" | "value";
interface Frame {
  value: unknown;
  kind: ProcessingKind;
  depth: number;
  nesting?: number;
  exit?: boolean;
}

function assertEntryBudget(entries: number, kind: ProcessingKind, usage: ProcessingUsage,
  limits: RuneTreeProcessingLimits): void {
  if (entries > limits.maxValueNodes - usage.nodes) {
    processingRefusal("limit.values", undefined);
  }
  if (kind === "value" && entries > limits.maxCollectionEntries) {
    processingRefusal("limit.field-collection", undefined);
  }
  if (kind === "records" && entries > limits.maxRecords) {
    processingRefusal("limit.record-collection", undefined);
  }
}
type Container = Record<PropertyKey, unknown> | unknown[];

interface Traversal {
  limits: RuneTreeProcessingLimits;
  usage: ProcessingUsage;
  frames: Frame[];
  ancestors: WeakSet<WeakKey>;
  allowUndefined: boolean;
}

function chargeString(text: string, {limits, usage}: Traversal): void {
  if (text.length > limits.maxStringCodeUnits) {
    processingRefusal("limit.string", undefined);
  }
  usage.strings += text.length;
  checkTotals(usage, limits);
}

function childFrame(frame: Frame, key: string, value: unknown): Frame {
  let kind: ProcessingKind = "value", depth = frame.depth;
  if (frame.kind === "records") {
    kind = "record";
    depth += 1;
  } else if ((frame.kind === "record" && key === "branches") || (frame.kind === "document" && key === "data")) {
    kind = "records";
  } else if ((frame.kind === "record" || frame.kind === "document") && key === "rtInfo") {
    kind = "metadata";
  }
  return {value, kind, depth, nesting: (frame.nesting ?? 0) + 1};
}

function queueProperties(current: Container, names: Array<string | symbol>, array: boolean,
  frame: Frame, traversal: Traversal): void {
  for (const key of names) {
    if (array && key === "length") {
      continue;
    }
    const descriptor = getOwnPropertyDescriptor(current, key);
    if (typeof key !== "string" || !isDataDescriptor(descriptor) || key === "toJSON"
        || (!array && (PROTOTYPE_NAMES.includes(key) || !key.isWellFormed()))
        || (array && !isArrayIndex(key, (<unknown[]>current).length))) {
      throw ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "value.accessor", undefined, {path: []});
    }
    if (frame.kind === "document" && key === "runeSet") {
      continue;
    }
    if (!array) {
      chargeString(key, traversal);
    }
    traversal.frames.push(childFrame(frame, key, descriptor.value));
  }
}

function queueContainer(current: Container, frame: Frame, traversal: Traversal): void {
  const {limits, usage, frames, ancestors} = traversal, array = isArray(current);
  if (!isContainerPrototype(getPrototypeOf(current), array) || ancestors.has(current)) {
    throw ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "value.prototype-or-cycle", undefined, {path: []});
  }
  // Bound array reflection before allocating an own-key list.
  if (array) {
    assertEntryBudget(current.length, frame.kind, usage, limits);
  }
  const names = Reflect.ownKeys(current), entries = names.length - (array ? 1 : 0);
  if (array && entries !== current.length) {
    throw ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "value.collection.sparse", undefined, {path: []});
  }
  assertEntryBudget(entries, frame.kind, usage, limits);
  ancestors.add(current);
  frames.push({...frame, exit: true});
  queueProperties(current, names, array, frame, traversal);
}

function measureFrame(frame: Frame, traversal: Traversal): void {
  const {usage, limits, ancestors, allowUndefined} = traversal, current = frame.value;
  if (frame.exit) {
    ancestors.delete(<WeakKey>current);
    return;
  }
  if (current === undefined && allowUndefined) {
    return;
  }
  if ((frame.nesting ?? 0) > 2 * limits.maxDepth + 8) {
    processingRefusal("limit.depth", undefined);
  }
  usage.nodes += 1;
  if (frame.kind === "record") {
    usage.records += 1;
    usage.depth = Math.max(usage.depth, frame.depth);
    const levels = <number[]>usage.levels;
    levels[frame.depth] = (levels[frame.depth] ?? 0) + 1;
  }
  checkTotals(usage, limits);
  if (typeof current === "string") {
    chargeString(current, traversal);
  }
  if (isOrdinaryPrimitive(current)) {
    return;
  }
  if (!current || typeof current !== "object") {
    throw ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "value.ordinary", undefined, {path: []});
  }
  queueContainer(<Container>current, frame, traversal);
}

/** Descriptor-based bounded traversal. Shared references count per occurrence; ancestor cycles reject. */
export function measureProcessing(value: unknown, limits: RuneTreeProcessingLimits, kind: ProcessingKind = "value",
  depth = 0, allowUndefined = false): ProcessingUsage {
  const usage: ProcessingUsage = {records: 0, nodes: 0, strings: 0, depth: 0, levels: []},
    frames: Frame[] = [{value, kind, depth}],
    traversal: Traversal = {limits, usage, frames, ancestors: new WeakSet(), allowUndefined};
  while (frames.length) {
    measureFrame(<Frame>frames.pop(), traversal);
  }
  return usage;
}
export const DESCRIPTION_PROCESSING = freeze({maxRecords: 0,
  maxDepth: 12,
  maxCollectionEntries: 128,
  maxStringCodeUnits: 1024,
  maxTotalStringCodeUnits: 4194304,
  maxValueNodes: 100000});
// Brackets a valid document can nest: the traversal limit (2 * maxDepth + 8 containers above a value,
// plus the value's own bracket), or an embedded RuneSet at its own fixed limit below the document.
function textNestingLimit(limits: RuneTreeProcessingLimits): number {
  return Math.max(2 * limits.maxDepth + 9, 2 * DESCRIPTION_PROCESSING.maxDepth + 10);
}

/**
 * Linear scan of raw JSON text before JSON.parse allocates it. Rejects nesting and value counts that
 * the measured traversal would refuse anyway, so hostile text fails in time proportional to its size
 * without building the object graph. For valid JSON the value count is exact (1 + commas + nonempty
 * containers); the embedded RuneSet's separate budget is allowed on top of the document budget.
 * Malformed text is left to JSON.parse.
 */
export function preflightJsonText(text: string, limits: RuneTreeProcessingLimits): void {
  const maxNesting = textNestingLimit(limits),
    maxNodes = limits.maxValueNodes + DESCRIPTION_PROCESSING.maxValueNodes;
  let depth = 0, nodes = 1, opened = false;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === 32 || code === 9 || code === 10 || code === 13) {
      continue;
    }
    if (opened && code !== 93 && code !== 125) {
      nodes += 1;
    }
    opened = false;
    if (code === 34) {
      // Skip the string body; a backslash escapes the next code unit.
      for (index += 1; index < text.length; index += 1) {
        const inner = text.charCodeAt(index);
        if (inner === 92) {
          index += 1;
        } else if (inner === 34) {
          break;
        }
      }
    } else if (code === 91 || code === 123) {
      depth += 1;
      opened = true;
      if (depth > maxNesting) {
        processingRefusal("limit.depth", undefined);
      }
    } else if (code === 93 || code === 125) {
      depth -= 1;
    } else if (code === 44) {
      nodes += 1;
    }
    if (nodes > maxNodes) {
      processingRefusal("limit.values", undefined);
    }
  }
}

