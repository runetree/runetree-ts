// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {RuneTreeErrorCode, ruleError, ruleMessage} from "../util/error.js";
import {defineProperty, getOwnPropertyDescriptor, getPrototypeOf, isArray, objectKeys} from "../core/aliases.js";
import {PROTOTYPE_NAMES} from "../core/statics.js";
import {isArrayIndex, isContainerPrototype, isOrdinaryPrimitive} from "../core/value-checks.js";
import {processingRefusal, type RuneTreeProcessingLimits} from "./processing-policy.js";
import {measureProcessing, type ProcessingKind} from "./processing-traversal.js";

type Container = Record<PropertyKey, unknown> | unknown[];

interface Submission {
  limits: RuneTreeProcessingLimits;
  nodes: number;
  strings: number;
  records: number;
  ancestors: WeakSet<WeakKey>;
}

function chargeString(value: string, submission: Submission): void {
  submission.strings += value.length;
  if (value.length > submission.limits.maxStringCodeUnits || submission.strings > submission.limits.maxTotalStringCodeUnits) {
    processingRefusal("limit.submitted.string", undefined);
  }
}

function assertSubmittedEntries(count: number, kind: ProcessingKind, submission: Submission): void {
  const {limits} = submission;
  if (count > limits.maxValueNodes - submission.nodes) {
    processingRefusal("limit.submitted.collection", undefined);
  }
  if ((kind === "value" && count > limits.maxCollectionEntries) || (kind === "records" && count > limits.maxRecords)) {
    processingRefusal("limit.collection", undefined);
  }
}

function submittedNames(value: Container, depth: number, kind: ProcessingKind, submission: Submission): Array<string | symbol> {
  const {limits, ancestors} = submission, array = isArray(value);
  if (!isContainerPrototype(getPrototypeOf(value), array) || ancestors.has(value)) {
    throw new TypeError(ruleMessage("value.submitted.prototype"));
  }
  if (array) {
    assertSubmittedEntries(value.length, kind, submission);
  }
  const names = depth === 0 ? objectKeys(value) : Reflect.ownKeys(value), count = names.length - (array ? 1 : 0);
  if (array && count !== value.length) {
    throw ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "value.collection.sparse", undefined, {path: []});
  }
  assertSubmittedEntries(count, kind, submission);
  if (kind === "record" && depth > 0) {
    submission.records += 1;
  }
  if (submission.records > limits.maxRecords) {
    processingRefusal("limit.submitted.records", undefined);
  }
  return names;
}

function childKind(kind: ProcessingKind, key: string): ProcessingKind {
  if (kind === "records") {
    return "record";
  }
  if (kind === "record" && key === "branches") {
    return "records";
  }
  if (kind === "record" && key === "rtInfo") {
    return "metadata";
  }
  return "value";
}

function copyProperties(value: Container, names: Array<string | symbol>, output: Container, depth: number,
  kind: ProcessingKind, submission: Submission, visit: typeof visitSubmitted): void {
  const array = isArray(value);
  for (const key of names) {
    if (array && key === "length") {
      continue;
    }
    const descriptor = getOwnPropertyDescriptor(value, key);
    if (typeof key !== "string" || !descriptor?.enumerable || key === "toJSON" || PROTOTYPE_NAMES.includes(key)
        || !key.isWellFormed() || (array && !isArrayIndex(key, (<unknown[]>value).length))) {
      throw new TypeError(ruleMessage("value.submitted.property"));
    }
    if (!array) {
      chargeString(key, submission);
    }
    const child = "value" in descriptor ? descriptor.value : Reflect.get(value, key);
    defineProperty(output, key, {value: visit(child, depth + 1, childKind(kind, key), submission),
      enumerable: true,
      writable: true,
      configurable: true});
  }
}

function visitSubmitted(value: unknown, depth: number, kind: ProcessingKind, submission: Submission): unknown {
  const {limits} = submission;
  submission.nodes += 1;
  if (submission.nodes > limits.maxValueNodes || depth > 2 * limits.maxDepth + 8) {
    processingRefusal("limit.submitted.values", undefined);
  }
  if (typeof value === "string") {
    chargeString(value, submission);
  }
  if (value === undefined || isOrdinaryPrimitive(value)) {
    return value;
  }
  if (!value || typeof value !== "object") {
    throw new TypeError(ruleMessage("value.submitted.unsupported"));
  }
  const names = submittedNames(<Container>value, depth, kind, submission),
    output: Record<string, unknown> | unknown[] = isArray(value) ? [] : Object.create(null);
  submission.ancestors.add(value);
  copyProperties(<Container>value, names, output, depth, kind, submission, visitSubmitted);
  submission.ancestors.delete(value);
  return output;
}

/** Bound a batch's once-only getter evaluation and copy together, before ordinary normalization. */
export function snapshotSubmitted(input: unknown, limits: RuneTreeProcessingLimits): unknown {
  if (isArray(input)) {
    throw ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "value.submitted.record");
  }
  const submission: Submission = {limits, nodes: 0, strings: 0, records: 0, ancestors: new WeakSet()},
    snapshot = visitSubmitted(input, 0, "record", submission);
  measureProcessing(snapshot, limits, "record", 0, true);
  return snapshot;
}
