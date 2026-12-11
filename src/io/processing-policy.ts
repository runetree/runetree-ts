// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze, getOwnPropertyDescriptor, getPrototypeOf, objectKeys} from "../core/aliases.js";
import {isDataDescriptor} from "../core/value-checks.js";
import {RuneTreeErrorCode, ruleError, type ErrorArgs} from "../util/error.js";

export interface RuneTreeProcessingLimits {
  readonly maxRecords: number;
  readonly maxDepth: number;
  readonly maxCollectionEntries: number;
  readonly maxStringCodeUnits: number;
  readonly maxTotalStringCodeUnits: number;
  readonly maxValueNodes: number;
}
// Implementation processing budgets are independent of serialized format rules.
export const DEFAULT_PROCESSING_LIMITS: Readonly<RuneTreeProcessingLimits> = freeze({
  maxRecords: 45000,
  maxDepth: 62,
  maxCollectionEntries: 4096,
  maxStringCodeUnits: 1048576,
  maxTotalStringCodeUnits: 16777216,
  maxValueNodes: 500000
});
export const PROCESSING_LIMIT_CEILINGS: Readonly<RuneTreeProcessingLimits> = freeze({
  maxRecords: 75000,
  maxDepth: 62,
  maxCollectionEntries: 65536,
  maxStringCodeUnits: 16777216,
  maxTotalStringCodeUnits: 67108864,
  maxValueNodes: 2000000
});
const keys = <Array<keyof RuneTreeProcessingLimits>>objectKeys(DEFAULT_PROCESSING_LIMITS);
export function processingRefusal(rule: string, args?: ErrorArgs): never {
  throw ruleError(RuneTreeErrorCode.PROCESSING_LIMIT, rule, args, {operation: "processing limits"});
}
export function resolveProcessingLimits(input?: Partial<RuneTreeProcessingLimits>): Readonly<RuneTreeProcessingLimits> {
  if (input === undefined) {
    return DEFAULT_PROCESSING_LIMITS;
  }
  if (!input || typeof input !== "object" || getPrototypeOf(input) !== Object.prototype) {
    throw ruleError(RuneTreeErrorCode.CONFIG_ERROR, "options.limits.shape");
  }
  const result = {...DEFAULT_PROCESSING_LIMITS};
  for (const key of Reflect.ownKeys(input)) {
    const descriptor = getOwnPropertyDescriptor(input, key);
    if (typeof key !== "string" || !keys.includes(<keyof RuneTreeProcessingLimits>key) || !isDataDescriptor(descriptor)) {
      throw ruleError(RuneTreeErrorCode.CONFIG_ERROR, "options.limits.unknown");
    }
    const name = <keyof RuneTreeProcessingLimits>key, value: unknown = descriptor.value;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > PROCESSING_LIMIT_CEILINGS[name]) {
      throw ruleError(RuneTreeErrorCode.CONFIG_ERROR, "options.limits.range", {name});
    }
    result[name] = value;
  }
  return freeze(result);
}

export interface ProcessingUsage {
  records: number;
  nodes: number;
  strings: number;
  depth: number;
  levels?: number[];
}

export function checkTotals(usage: ProcessingUsage, limits: RuneTreeProcessingLimits): void {
  if (usage.records > limits.maxRecords || usage.nodes > limits.maxValueNodes
        || usage.strings > limits.maxTotalStringCodeUnits || usage.depth > limits.maxDepth) {
    processingRefusal("limit.totals", undefined);
  }
}
