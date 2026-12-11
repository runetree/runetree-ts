// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {hasOwn, isArray, objectKeys} from "./aliases.js";
import type {FuncJsonValueValidator, IFieldValidator, JDPrimitive, JDRecord, JDValue} from "./interfaces.js";
import {isConstraintObj} from "./restrict.js";
import {createValidError} from "../util/error.js";
import {RuneFieldType} from "./statics.js";
import {fieldTypeChecks, fixedEnumChoices, uint32Max} from "./field-types.js";


/*
  Limiters govern RuneTree structure and presence.
  Constraints validate individual stored values using supported JSON Schema-style keywords.


    | Item | Presence and other supported RuneTree rules | Validation of its stored value |
    | Rune | Presence, cardinality, indexing, and supported structural rules | Not supported |
*/

export const AllowedFieldConstraints: string[] = <const>["minimum", "maximum", "exclusiveMinimum",
  "exclusiveMaximum", "minLength", "maxLength", "enum", "const", "minItems",
  "maxItems", "uniqueItems", "minProperties", "maxProperties", "multipleOf"];

/** A supplied field constraint must contain at least one keyword. Omit it when unconstrained. */
export interface FieldConstraint extends JDRecord {
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;

  minLength?: number;
  maxLength?: number;

  // RuneTree policy: enum entries and const are strings, booleans, or finite numbers only.
  // enum remains an array of choices; nested arrays, objects, and null are forbidden.
  enum?: JDPrimitive[];
  const?: JDPrimitive;

  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;

  minProperties?: number;
  maxProperties?: number;

  multipleOf?: number;
}

export type FieldConstraintKeyword = "minimum" | "maximum" | "exclusiveMinimum" | "exclusiveMaximum"
  | "multipleOf" | "minLength" | "maxLength" | "enum" | "const"
  | "minItems" | "maxItems" | "uniqueItems" | "minProperties" | "maxProperties";

/** Internal result: undefined means every applicable constraint passed. */
export type ConstraintEvaluator = (value: JDValue | undefined) => FieldConstraintKeyword | undefined;

/** Canonical JSON equality: object order is ignored, array order and primitive types are retained. */
function canonicalValue(value: JDValue): string {
  if (isArray(value)) {
    return "[" + value.map(canonicalValue).join(",") + "]";
  }
  if (typeof value === "object") {
    const record = <JDRecord>value;
    return "{" + objectKeys(record).sort().map((key) =>
      JSON.stringify(key) + ":" + canonicalValue(<JDValue>record[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

/**
 * Scale-to-integer multipleOf check (unified RuneTree multipleOf policy).
 *
 * Counts fractional decimal digits in each operand, multiplies both by 10^(max digits),
 * rounds to the nearest integer, and checks exact integer divisibility.  Both scaled
 * values must be safe integers; returns false (constraint violated) when they are not.
 *
 * This is the adopted RTJ policy, not general exact decimal divisibility. In particular,
 * sub-threshold operands have zero counted digits and can round to zero; scaled unsafe integers reject.
 * The ECMAScript formatter equivalence and independent binary64 oracle are documented in
 * docs/reference/multipleof-equivalence.md. Do not generalize this shortcut to another language's formatter.
 */
function fractionalDigits(n: number): number {
  if (!Number.isFinite(n) || Number.isInteger(n)) {
    return 0;
  }
  const s = String(n),
    dot = s.indexOf(".");
  if (dot < 0) {
    return 0;
  }
  const ePos = s.indexOf("e");
  return ePos >= 0 ? 0 : s.length - dot - 1;
}

function isMultipleOf(value: number, divisor: number): boolean {
  if (!Number.isFinite(value)) {
    return false;
  }
  if (Number.isSafeInteger(value) && Number.isSafeInteger(divisor)) {
    return value % divisor === 0;
  }
  const digits = Math.max(fractionalDigits(value), fractionalDigits(divisor)),
    scale = 10 ** digits,
    scaledValue = Math.round(value * scale),
    scaledDivisor = Math.round(divisor * scale);
  if (!Number.isSafeInteger(scaledValue) || !Number.isSafeInteger(scaledDivisor) || scaledDivisor === 0) {
    return false;
  }
  return scaledValue % scaledDivisor === 0;
}

type EnumIncludes = (entry: JDValue | undefined) => boolean | undefined;

function matchesEnum(value: JDValue, includes: EnumIncludes): boolean | undefined {
  if (isArray(value)) {
    return value.every(includes);
  }
  if (typeof value === "object") {
    return Object.values(value).every(includes);
  }
  return includes(value);
}

function evaluateNumber(value: number, constraint: FieldConstraint, divisor: number | undefined): FieldConstraintKeyword | undefined {
  if (constraint.minimum !== undefined && value < constraint.minimum) {
    return "minimum";
  }
  if (constraint.maximum !== undefined && value > constraint.maximum) {
    return "maximum";
  }
  if (constraint.exclusiveMinimum !== undefined && value <= constraint.exclusiveMinimum) {
    return "exclusiveMinimum";
  }
  if (constraint.exclusiveMaximum !== undefined && value >= constraint.exclusiveMaximum) {
    return "exclusiveMaximum";
  }
  if (divisor !== undefined && !isMultipleOf(value, divisor)) {
    return "multipleOf";
  }
  return undefined;
}

function evaluateString(value: string, constraint: FieldConstraint): FieldConstraintKeyword | undefined {
  if (constraint.minLength !== undefined || constraint.maxLength !== undefined) {
    const length = Array.from(value).length;
    if (constraint.minLength !== undefined && length < constraint.minLength) {
      return "minLength";
    }
    if (constraint.maxLength !== undefined && length > constraint.maxLength) {
      return "maxLength";
    }
  }
  return undefined;
}

function evaluateArray(value: JDValue[], constraint: FieldConstraint): FieldConstraintKeyword | undefined {
  if (constraint.minItems !== undefined && value.length < constraint.minItems) {
    return "minItems";
  }
  if (constraint.maxItems !== undefined && value.length > constraint.maxItems) {
    return "maxItems";
  }
  if (constraint.uniqueItems === true) {
    const seen = new Set<string>();
    for (const entry of value) {
      const canonical = canonicalValue(entry);
      if (seen.has(canonical)) {
        return "uniqueItems";
      }
      seen.add(canonical);
    }
  }
  return undefined;
}

function evaluateRecord(value: JDRecord, constraint: FieldConstraint): FieldConstraintKeyword | undefined {
  const length = objectKeys(value).length;
  if (constraint.minProperties !== undefined && length < constraint.minProperties) {
    return "minProperties";
  }
  if (constraint.maxProperties !== undefined && length > constraint.maxProperties) {
    return "maxProperties";
  }
  return undefined;
}

function evaluateValue(value: JDValue | undefined, constraint: FieldConstraint, divisor: number | undefined,
  includes: EnumIncludes): FieldConstraintKeyword | undefined {
  if (value === undefined) {
    return undefined;
  }
  // Preserve first-failure precedence across families: enum, const, then the value's kind.
  if (constraint.enum !== undefined && !matchesEnum(value, includes)) {
    return "enum";
  }
  if (constraint.const !== undefined && constraint.const !== value) {
    return "const";
  }
  if (typeof value === "number") {
    return evaluateNumber(value, constraint, divisor);
  }
  if (typeof value === "string") {
    return evaluateString(value, constraint);
  }
  if (isArray(value)) {
    return evaluateArray(value, constraint);
  }
  if (typeof value === "object") {
    return evaluateRecord(<JDRecord>value, constraint);
  }
  return undefined;
}

/**
 * Compile a detached definition once for repeated evaluation of ordinary stored JSON values.
 * Storage/type validation is the caller's responsibility. Absence is governed by limiters.
 * Enum checks each collection member (record values, not keys), or the scalar itself.
 * Field definition validation rejects collection const and boolean/vector collection enum.
 * MultipleOf follows the adopted binary64 Scale-to-Integer evaluator, including its rounding and safe guards.
 */
export function compileConstraints(definition?: FieldConstraint): ConstraintEvaluator {
  if (definition === undefined) {
    return () => undefined;
  }
  if (!isConstraintObj(definition)) {
    throw createValidError("constraint.malformed", undefined, "compileConstraints");
  }
  const constraint = structuredClone(definition),
    divisor = constraint.multipleOf,
    enumLookup = constraint.enum && constraint.enum.length >= 8 ? new Set<JDValue | undefined>(constraint.enum) : undefined,
    includes = (entry: JDValue | undefined) => enumLookup?.has(entry) ?? constraint.enum?.some((choice) => choice === entry);

  return (value) => evaluateValue(value, constraint, divisor, includes);
}

function withConstraints(check: FuncJsonValueValidator, constraint?: FieldConstraint): FuncJsonValueValidator {
  if (!constraint || objectKeys(constraint).length === 0) {
    return check;
  }
  const evaluate = compileConstraints(constraint);
  return (value) => check(value) && evaluate(value) === undefined;
}

export function compileFixedType(validator: IFieldValidator, constraint?: FieldConstraint): FuncJsonValueValidator | undefined {
  if (!hasOwn(fieldTypeChecks, validator.type)) {
    return undefined;
  }
  const check = fieldTypeChecks[<keyof typeof fieldTypeChecks>validator.type];
  if (check !== validator.isValue) {
    return undefined;
  }
  if (validator.type === RuneFieldType.ENUM_INT) {
    const choices = fixedEnumChoices(constraint),
      {enum: _choices, ...remaining}: FieldConstraint = {...constraint},
      members = new Set(choices),
      minimum = Math.min(...choices), maximum = Math.max(...choices),
      includes: FuncJsonValueValidator = Number.isSafeInteger(minimum) && Number.isSafeInteger(maximum)
            && maximum - minimum === members.size - 1
        ? (value) => typeof value === "number" && Number.isInteger(value) && value >= minimum && value <= maximum
        : (value) => typeof value === "number" && members.has(value);
    return withConstraints(includes, remaining);
  }
  if (validator.type === RuneFieldType.UINT32 || validator.type === RuneFieldType.SAFE_INT) {
    const {minimum, maximum, ...remaining} = constraint ?? {},
      lower = Math.max(minimum ?? -Infinity, validator.type === RuneFieldType.UINT32 ? 0 : Number.MIN_SAFE_INTEGER),
      upper = Math.min(maximum ?? Infinity, validator.type === RuneFieldType.UINT32 ? uint32Max : Number.MAX_SAFE_INTEGER);
    return withConstraints((value) => typeof value === "number" && Number.isInteger(value) && value >= lower && value <= upper,
      remaining);
  }
  return withConstraints(check, constraint);
}
