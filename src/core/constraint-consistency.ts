// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze, hasOwn, objectEntries} from "./aliases.js";
import type {JDPrimitive} from "./interfaces.js";
import {compileConstraints, type FieldConstraint} from "./constraints.js";
import {getBuiltinValidator} from "./builtin-types.js";
import {uint32Max} from "./field-types.js";
import {RuneFieldType} from "./statics.js";
import {createValidError, type ErrorArgs} from "../util/error.js";

interface Bound {value: number; exclusive: boolean; label: string;}
interface MemberRule {check: (value: JDPrimitive) => boolean; count: "minItems" | "minProperties";}

const
  /** Built-in value ranges that bound numeric constraints. `numb`, `enum-int` and `rune` have none. */
  TYPE_RANGES: Readonly<Record<string, readonly [number, number]>> = freeze({
    [RuneFieldType.INT32]: [-2147483648, 2147483647],
    [RuneFieldType.UINT32]: [0, uint32Max],
    [RuneFieldType.SAFE_INT]: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
    [RuneFieldType.TIMESTAMP_MS]: [-8640000000000000, 8640000000000000]
  }),
  /** Text types whose stored values always have one length, in code points. */
  FIXED_LENGTHS: Readonly<Record<string, number>> = freeze({
    [RuneFieldType.UUID]: 36,
    [RuneFieldType.UUID_V7]: 36,
    [RuneFieldType.DATE]: 10
  }),
  NUMERIC_TYPES = new Set<string>([RuneFieldType.NUMBER, RuneFieldType.INT32, RuneFieldType.UINT32,
    RuneFieldType.SAFE_INT, RuneFieldType.ENUM_INT, RuneFieldType.TIMESTAMP_MS, "rune"]),
  isFiniteNumber = (value: JDPrimitive) => typeof value === "number" && Number.isFinite(value),
  isString = (value: JDPrimitive) => typeof value === "string",
  isSafeInteger = (value: JDPrimitive) => Number.isSafeInteger(value),
  /** Member checks for collections that allow `enum`. */
  COLLECTION_MEMBERS: Readonly<Record<string, MemberRule>> = freeze({
    "ary-num": {check: isFiniteNumber, count: "minItems"},
    "obj-num": {check: isFiniteNumber, count: "minProperties"},
    "ary-str": {check: isString, count: "minItems"},
    "obj-str": {check: isString, count: "minProperties"},
    "ary-safe-int": {check: isSafeInteger, count: "minItems"},
    "obj-safe-int": {check: isSafeInteger, count: "minProperties"}
  }),
  COUNT_PAIRS = <const>[["minLength", "maxLength"], ["minItems", "maxItems"], ["minProperties", "maxProperties"]];

/** Pick the tighter bound; on equal values an exclusive bound is tighter. */
function tighter(current: Bound | undefined, next: Bound, lower: boolean): Bound {
  if (!current || (lower ? next.value > current.value : next.value < current.value)
    || (next.value === current.value && next.exclusive && !current.exclusive)) {
    return next;
  }
  return current;
}

function bound(value: number | undefined, exclusive: boolean, keyword: string): Bound | undefined {
  return value === undefined ? undefined : {value, exclusive, label: `${keyword} ${value}`};
}

/** Why a field definition is contradictory: its rule ID and arguments. */
type Reason = readonly [rule: string, args: ErrorArgs];

function numericReason(type: string, constraint: FieldConstraint): Reason | undefined {
  const range = TYPE_RANGES[type],
    lowers = [range && {value: range[0], exclusive: false, label: `the ${type} range`},
      bound(constraint.minimum, false, "minimum"), bound(constraint.exclusiveMinimum, true, "exclusiveMinimum")],
    uppers = [range && {value: range[1], exclusive: false, label: `the ${type} range`},
      bound(constraint.maximum, false, "maximum"), bound(constraint.exclusiveMaximum, true, "exclusiveMaximum")],
    lower = lowers.reduce<Bound | undefined>((current, next) => (next ? tighter(current, next, true) : current), undefined),
    upper = uppers.reduce<Bound | undefined>((current, next) => (next ? tighter(current, next, false) : current), undefined);
  if (lower && upper && (lower.value > upper.value || (lower.value === upper.value && (lower.exclusive || upper.exclusive)))) {
    return ["constraint.range.empty", {type, lower: lower.label, upper: upper.label}];
  }
  return undefined;
}

function countReason(constraint: FieldConstraint): Reason | undefined {
  for (const [minKey, maxKey] of COUNT_PAIRS) {
    const min = constraint[minKey], max = constraint[maxKey];
    if (min !== undefined && max !== undefined && min > max) {
      return ["constraint.count.order", {minKey, min, maxKey, max}];
    }
  }
  return undefined;
}

function lengthReason(type: string, constraint: FieldConstraint): Reason | undefined {
  const fixedLength = FIXED_LENGTHS[type];
  if (fixedLength !== undefined && ((constraint.minLength ?? 0) > fixedLength
    || (constraint.maxLength !== undefined && constraint.maxLength < fixedLength))) {
    return ["constraint.length.fixed", {type, length: fixedLength}];
  }
  return undefined;
}

function withoutKeys(constraint: FieldConstraint, ...keys: string[]): FieldConstraint {
  return <FieldConstraint>Object.fromEntries(objectEntries(constraint).filter(([key]) => !keys.includes(key)));
}

function choiceReason(type: string, constraint: FieldConstraint): Reason | undefined {
  const members = COLLECTION_MEMBERS[type];
  if (members) {
    // Collections: count keywords are checked separately; enum restricts member values only.
    const minimum = constraint[members.count] ?? 0;
    return constraint.enum !== undefined && minimum > 0 && !constraint.enum.some((choice) => members.check(choice))
      ? ["constraint.enum.members", {type, count: members.count, min: minimum}] : undefined;
  }
  const isValue = getBuiltinValidator(type).isValue;
  if (hasOwn(constraint, "const")) {
    const value = <JDPrimitive>constraint.const;
    if (!isValue(value)) {
      return ["constraint.const.type", {value: JSON.stringify(value), type}];
    }
    const keyword = compileConstraints(withoutKeys(constraint, "const"))(value);
    if (keyword !== undefined) {
      return ["constraint.const.unsatisfied", {value: JSON.stringify(value), keyword}];
    }
  }
  if (constraint.enum !== undefined) {
    const others = compileConstraints(withoutKeys(constraint, "enum", "const"));
    if (!constraint.enum.some((choice) => isValue(choice) && others(choice) === undefined)) {
      return ["constraint.enum.none", {type}];
    }
  }
  return undefined;
}

/**
 * Reject field definitions that no stored value can satisfy because of a plain contradiction
 * (inverted count pairs, an empty numeric interval, a fixed-length type outside its length bounds,
 * an impossible `const`, or an `enum` with no usable choice).
 *
 * Empty ranges that need arithmetic to detect (no integer or `multipleOf` in range, `hex`/`base64url`
 * length windows, `uniqueItems` limits) remain valid but unusable definitions; see the field-type docs.
 * Callers must check keyword compatibility and shape first.
 */
export function assertConstraintSatisfiable(key: string, type: string, constraint: FieldConstraint | undefined): void {
  if (constraint === undefined) {
    return;
  }
  const reason = countReason(constraint)
    ?? (NUMERIC_TYPES.has(type) ? numericReason(type, constraint) : undefined)
    ?? lengthReason(type, constraint)
    ?? choiceReason(type, constraint);
  if (reason !== undefined) {
    throw createValidError(reason[0], {key, ...reason[1]}, "RuneField." + key);
  }
}
