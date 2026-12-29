// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {defineProperty, getOwnPropertyDescriptor, getPrototypeOf, hasOwn, isArray, isFrozen, objectKeys} from "../core/aliases.js";
import {assertSchemaIdentity} from "../io/schema-identity.js";
import {hasStorageSnapshot, storageSnapshot} from "../core/internal.js";
import type {JDValue, Result, RuneSetJD, RuneTreeJD} from "../core/interfaces.js";
import type {IRuneSet, IRuneTree} from "../classes/class-interfaces.js";
import {RuneSet, tryCreateRuneSet, tryCreateStoredRuneSet} from "../classes/rune-set.js";
import {resultError, resultOk, RuneTreeError, RuneTreeErrorCode, ruleError, ruleMessage, type ErrorArgs} from "../util/error.js";
import {createInfoJD} from "../util/immutables.js";
import {isObjectOrFunction} from "../util/std-funcs.js";
import {cloneJsonExact} from "../util/verify.js";
import {assertInstance} from "../core/instance-checks.js";
import {RUNE_SET_SCHEMA, RUNETREE_SCHEMA} from "../core/statics.js";
import {exportConstraint} from "../core/constraint-output.js";

/*
  Expected RuneSet: pin the rules a loaded document must follow.

  A RuneTree lets its sender choose the rules. At a trust boundary the receiver pins
  its own RuneSet instead:
  - "exact" (default): load the input as usual, then require its RuneSet to equal the
    expected one. Metadata (rtInfo) and the RuneSet language are not part of the comparison.
  - "enforce": validate the input's records against the expected RuneSet instead of an
    embedded one. An embedded RuneSet must still be valid on its own (RTJ v1), and node
    metadata stays required wherever it sets dataInfo: true. Accepts a full document or a records-only object ({data, rtInfo?, lang?}).
*/

export type RuneTreeExpectMode = "exact" | "enforce";

export type RuneSetVersionPolicy = "exact" | "ignore" | ((actual: number, expected: number) => boolean);

export interface RuneTreeExpectOptions<D extends RuneSetJD | IRuneSet = RuneSetJD | IRuneSet> {
  /** The RuneSet the document must follow. */
  readonly expect: D;
  /**
   * "exact" (default) requires an equal embedded RuneSet; "enforce" validates records against `expect`
   * (an embedded RuneSet must still be valid on its own).
   */
  readonly expectMode?: RuneTreeExpectMode;
  /** Version matching policy: "exact" (default), "ignore", or a predicate `(actual, expected) => boolean`. */
  readonly versionPolicy?: RuneSetVersionPolicy;
}

export type RuneSetComparison =
  | {readonly equal: true}
  | {readonly equal: false; readonly path: readonly string[]; readonly expected: string; readonly actual: string};

export interface RuneSetCompareOptions {
  readonly versionPolicy?: RuneSetVersionPolicy;
}

type Canonical = JDValue;
type ReferenceKind = "field" | "rune";
interface LabelMaps {
  readonly fields: ReadonlyMap<number, string>;
  readonly runes: ReadonlyMap<number, string>;
}
interface ComparisonMaps {
  readonly expected: LabelMaps;
  readonly actual: LabelMaps;
}

const EXPECT_KEYS = ["expect", "expectMode", "versionPolicy"],
  ENFORCE_INPUT_KEYS = ["$id", "runeSet", "rtInfo", "lang", "data"],
  ROOT_SECTION_ORDER: readonly string[] = ["runes", "fields"],
  RUNE_REFERENCE_FIELDS = new Set(["parentIds", "childIds", "extendIds"]),
  expectedCache = new WeakMap<WeakKey, {jd: RuneSetJD; description: IRuneSet; canonical: Canonical}>();

function failure(code: RuneTreeErrorCode, rule: string, args?: ErrorArgs, path?: readonly string[]): Result<never> {
  return resultError(ruleError(code, rule, args, {operation: "tryCreateRuneTree", jdType: "RuneSet", ...(path ? {path} : {})}));
}

function mismatch(comparison: Extract<RuneSetComparison, {equal: false}>): Result<never> {
  return failure(RuneTreeErrorCode.RUNESET_MISMATCH, "expect.mismatch",
    {expected: comparison.expected, actual: comparison.actual}, comparison.path);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || isArray(value)) {
    return false;
  }
  const proto = getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Read own enumerable data properties only; getters, symbols and unknown keys are rejected. */
function readDataProperties(value: unknown, allowed: readonly string[]): Record<string, unknown> | undefined {
  if (!isPlainRecord(value)) {
    return undefined;
  }
  const out: Record<string, unknown> = {};
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = getOwnPropertyDescriptor(value, key);
    if (typeof key !== "string" || !allowed.includes(key) || !descriptor?.enumerable || !("value" in descriptor)) {
      return undefined;
    }
    out[key] = descriptor.value;
  }
  return out;
}

function sortKeys(value: JDValue | undefined): Canonical {
  if (isArray(value)) {
    return value.map((entry) => sortKeys(entry));
  }
  if (value && typeof value === "object") {
    const out: Record<string, JDValue> = {};
    for (const key of objectKeys(value).sort()) {
      out[key] = sortKeys((<Record<string, JDValue>>value)[key]);
    }
    return out;
  }
  return <JDValue>value;
}

/** Rules-only canonical form: no metadata or language, definitions ordered by ID, keys sorted. */
function canonicalize(description: IRuneSet): Canonical {
  const jd = storageSnapshot<RuneSetJD>(description),
    byId = (a: {id: number}, b: {id: number}) => a.id - b.id;
  return sortKeys({
    fields: [...jd.fields].sort(byId).map(({constraint, ...field}) => {
      const exported = exportConstraint(constraint);
      return {...field, ...(exported ? {constraint: exported} : {})};
    }),
    runes: [...jd.runes].sort(byId)
  });
}

function buildLabelMaps(description: IRuneSet): LabelMaps {
  const fields = new Map<number, string>(),
    runes = new Map<number, string>();
  for (const field of description.fields) {
    fields.set(field.id, field.key);
  }
  for (const rune of description.runes) {
    runes.set(rune.id, rune.name);
  }
  return {fields, runes};
}

function asRecord(value: JDValue | undefined): Record<string, JDValue | undefined> | undefined {
  return value && typeof value === "object" && !isArray(value)
    ? <Record<string, JDValue | undefined>>value : undefined;
}

function label(entry: JDValue | undefined, index: number): string {
  const record = asRecord(entry), key = record?.["key"] ?? record?.["name"];
  return typeof key === "string" ? key : String(index);
}

function truncate(text: string): string {
  return text.length > 120 ? text.slice(0, 117) + "..." : text;
}

function show(value: JDValue | undefined): string {
  return truncate(value === undefined ? "(absent)" : JSON.stringify(value));
}

function referenceKind(path: readonly string[]): ReferenceKind | undefined {
  if (path.length !== 3 || path[0] !== "runes") {
    return undefined;
  }
  const property = path[2];
  if (property === "fields") {
    return "field";
  }
  return property && RUNE_REFERENCE_FIELDS.has(property) ? "rune" : undefined;
}

function labelsFor(maps: LabelMaps, kind: ReferenceKind): ReadonlyMap<number, string> {
  return kind === "field" ? maps.fields : maps.runes;
}

// References were validated against their own RuneSet, so every ID present has a label.
function formatReference(value: JDValue | undefined, kind: ReferenceKind, map: ReadonlyMap<number, string>): string {
  return value === undefined ? "(absent)" : truncate(`${kind} ${JSON.stringify(map.get(<number>value))} (id ${value})`);
}

function referenceSegment(expected: JDValue | undefined, actual: JDValue | undefined,
  kind: ReferenceKind, maps: ComparisonMaps): string {
  return <string>(expected === undefined ? labelsFor(maps.actual, kind).get(<number>actual)
    : labelsFor(maps.expected, kind).get(<number>expected));
}

function firstReferenceDifference(expected: readonly JDValue[], actual: readonly JDValue[],
  path: readonly string[], kind: ReferenceKind, maps: ComparisonMaps): RuneSetComparison {
  const expectedMap = labelsFor(maps.expected, kind),
    actualMap = labelsFor(maps.actual, kind),
    length = Math.max(expected.length, actual.length);
  for (let index = 0; index < length; index += 1) {
    const exp = expected[index], act = actual[index];
    if (exp !== act) {
      return {
        equal: false,
        path: [...path, referenceSegment(exp, act, kind, maps)],
        expected: formatReference(exp, kind, expectedMap),
        actual: formatReference(act, kind, actualMap)
      };
    }
  }
  return {equal: true};
}

function recordKeys(expRecord: Record<string, JDValue | undefined>,
  actRecord: Record<string, JDValue | undefined>, path: readonly string[]): string[] {
  const keys = [...new Set([...objectKeys(expRecord), ...objectKeys(actRecord)])].sort();
  if (path.length !== 0) {
    return keys;
  }
  const ordered = ROOT_SECTION_ORDER.filter((key) => keys.includes(key));
  return [...ordered, ...keys.filter((key) => !ROOT_SECTION_ORDER.includes(key))];
}

// eslint-disable-next-line complexity
function firstDifference(expected: JDValue | undefined, actual: JDValue | undefined,
  path: string[], maps: ComparisonMaps): RuneSetComparison {
  const refKind = referenceKind(path);
  if (refKind) {
    if (isArray(expected) && isArray(actual)) {
      return firstReferenceDifference(expected, actual, path, refKind, maps);
    }
    if ((isArray(expected) && expected.length > 0 && actual === undefined) ||
        (expected === undefined && isArray(actual) && actual.length > 0)) {
      return firstReferenceDifference(isArray(expected) ? expected : [], isArray(actual) ? actual : [],
        path, refKind, maps);
    }
  }
  if (isArray(expected) && isArray(actual)) {
    // Use the field key or Rune name to identify a definition.
    const keyed = path.length === 1, length = Math.max(expected.length, actual.length);
    for (let index = 0; index < length; index += 1) {
      const exp = expected[index], act = actual[index];
      if (keyed && exp !== undefined && act !== undefined && label(exp, index) !== label(act, index)) {
        return {equal: false, path: [...path, label(exp, index)], expected: show(exp), actual: show(act)};
      }
      const result = firstDifference(exp, act, [...path, label(exp ?? act, index)], maps);
      if (!result.equal) {
        return result;
      }
    }
    return {equal: true};
  }
  const expRecord = asRecord(expected), actRecord = asRecord(actual);
  if (expRecord && actRecord) {
    for (const key of recordKeys(expRecord, actRecord, path)) {
      const result = firstDifference(expRecord[key], actRecord[key], [...path, key], maps);
      if (!result.equal) {
        return result;
      }
    }
    return {equal: true};
  }
  // Definition IDs are contiguous and sorted, so an ID mismatch always surfaces first as a label difference.
  return expected === actual ? {equal: true} : {equal: false, path, expected: show(expected), actual: show(actual)};
}

/** Called after bounded JSON validation; a shallow freeze does not make nested rules immutable. */
function isDeeplyFrozen(value: unknown): boolean {
  const pending: unknown[] = [value], seen = new WeakSet<WeakKey>();
  while (pending.length) {
    const current = pending.pop();
    if (!current || typeof current !== "object" || seen.has(current)) {
      continue;
    }
    if (!isFrozen(current)) {
      return false;
    }
    seen.add(current);
    for (const key of Reflect.ownKeys(current)) {
      const descriptor = getOwnPropertyDescriptor(current, key);
      if (!descriptor || !("value" in descriptor)) {
        return false;
      }
      pending.push(descriptor.value);
    }
  }
  return true;
}

function resolveExpected(expect: unknown): Result<{jd: RuneSetJD; description: IRuneSet; canonical: Canonical}> {
  const cached = expect !== null && typeof expect === "object" ? expectedCache.get(expect) : undefined;
  if (cached) {
    return resultOk(cached);
  }
  let copy: RuneSetJD;
  try {
    if (expect instanceof RuneSet) {
      assertInstance(expect, RuneSet, true);
      copy = cloneJsonExact(storageSnapshot<RuneSetJD>(expect), "RuneSetJD");
    } else {
      if (!isPlainRecord(expect)) {
        throw new TypeError(ruleMessage("expect.type"));
      }
      copy = cloneJsonExact(<RuneSetJD>expect, "RuneSetJD");
      if (hasOwn(copy, "$id") && copy.$id !== RUNE_SET_SCHEMA) {
        throw new TypeError(ruleMessage("expect.schema"));
      }
      assertSchemaIdentity(copy, "RuneSet", hasOwn(copy, "$id"));
      copy.$id = RUNE_SET_SCHEMA;
    }
  } catch (cause: unknown) {
    return resultError(ruleError(RuneTreeErrorCode.CONFIG_ERROR, "expect.invalid", undefined,
      {operation: "tryCreateRuneTree", jdType: "RuneSet"}, cause));
  }
  const description = tryCreateStoredRuneSet(copy);
  if (!description.ok) {
    return resultError(ruleError(RuneTreeErrorCode.CONFIG_ERROR, "expect.invalid", undefined,
      {operation: "tryCreateRuneSet", jdType: "RuneSet"}, description.error));
  }
  const resolved = {
    jd: storageSnapshot<RuneSetJD>(description.value),
    description: description.value,
    canonical: canonicalize(description.value)
  };
  if (isDeeplyFrozen(expect)) {
    expectedCache.set(<WeakKey>expect, resolved);
  }
  return resultOk(resolved);
}

/** Resolve the Rune IDs whose stored records require `rtInfo` under an enforced expected RuneSet. */
export function resolveEnforcedTrackedRunes(expect: unknown, runeTree: boolean): Result<ReadonlySet<number>> {
  if (runeTree && !(expect instanceof RuneSet) && (!isPlainRecord(expect) || !hasOwn(expect, "fields") ||
    !hasOwn(expect, "runes") || !hasOwn(expect, "rtInfo"))) {
    return failure(RuneTreeErrorCode.CONFIG_ERROR, "options.expect.json", undefined);
  }
  const expected = resolveExpected(expect);
  if (!expected.ok) {
    return expected;
  }
  return resultOk(new Set(expected.value.jd.runes.filter((rune) => rune.dataInfo === true).map((rune) => rune.id)));
}

function toRuneSet(value: RuneSetJD | IRuneSet): Result<IRuneSet> {
  if (hasStorageSnapshot(value) && isArray((<IRuneSet>value).runes)) {
    return resultOk(<IRuneSet>value);
  }
  const copy = isPlainRecord(value) ? {...value} : value;
  if (isPlainRecord(copy)) {
    try {
      assertSchemaIdentity(copy, "RuneSet", hasOwn(copy, "$id")); 
    } catch (cause) {
      return resultError(<RuneTreeError>cause); 
    }
    copy.$id = RUNE_SET_SCHEMA;
  }
  return tryCreateStoredRuneSet(copy);
}

/** Internal comparison enforcing structural rules first, then applying version policy. */
function differenceWithPolicy(expected: IRuneSet, actual: IRuneSet,
  policy: RuneSetVersionPolicy = "exact"): RuneSetComparison {
  const maps: ComparisonMaps = {expected: buildLabelMaps(expected), actual: buildLabelMaps(actual)},
    rulesDiff = firstDifference(canonicalize(expected), canonicalize(actual), [], maps);
  if (!rulesDiff.equal) {
    return rulesDiff;
  }
  const expVer = expected.version, actVer = actual.version;
  if (expVer === actVer || policy === "ignore") {
    return {equal: true};
  }
  if (typeof policy === "function") {
    const accepted: unknown = policy(actVer, expVer);
    if (typeof accepted !== "boolean") {
      if (isObjectOrFunction(accepted) && typeof Reflect.get(accepted, "then") === "function") {
        void Promise.resolve(accepted).catch(() => undefined);
      }
      throw ruleError(RuneTreeErrorCode.CONFIG_ERROR, "options.version-policy.result");
    }
    if (accepted) {
      return {equal: true};
    }
  }
  return {equal: false, path: ["version"], expected: show(expVer), actual: show(actVer)};
}

/** Keep callback failures and invalid return values inside the Result boundary. */
function compareWithPolicy(expected: IRuneSet, actual: IRuneSet,
  policy?: RuneSetVersionPolicy): Result<RuneSetComparison> {
  try {
    return resultOk(differenceWithPolicy(expected, actual, policy));
  } catch (cause: unknown) {
    return resultError(cause instanceof RuneTreeError ? cause
      : ruleError(RuneTreeErrorCode.CONFIG_ERROR, "options.version-policy.failed", undefined, undefined, cause));
  }
}

export function compareStoredRuneSets(expected: RuneSetJD | IRuneSet,
  actual: RuneSetJD | IRuneSet,
  options?: RuneSetCompareOptions): Result<RuneSetComparison> {
  const left = toRuneSet(expected);
  if (!left.ok) {
    return left;
  }
  const right = toRuneSet(actual);
  if (!right.ok) {
    return right;
  }
  return compareWithPolicy(left.value, right.value, options?.versionPolicy);
}

/** Compare the effective rules of two RuneSets supplied as RTJ or runtime definitions. */
export function compareRuneSets(expected: RuneSetJD | IRuneSet,
  actual: RuneSetJD | IRuneSet, options?: RuneSetCompareOptions): Result<RuneSetComparison> {
  const left = expected instanceof RuneSet ? toRuneSet(expected) : tryCreateRuneSet(expected);
  if (!left.ok) {
    return left;
  }
  const right = actual instanceof RuneSet ? toRuneSet(actual) : tryCreateRuneSet(actual);
  if (!right.ok) {
    return right;
  }
  return compareWithPolicy(left.value, right.value, options?.versionPolicy);
}

/**
 * True when the options object carries an expect setting (checked without invoking getters). A key holding
 * undefined counts as not given, so callers can pass optional configuration through unchanged; an accessor
 * still counts as given and is rejected by the expected-document path.
 */
export function hasExpectOptions(options: unknown): boolean {
  return isPlainRecord(options) && EXPECT_KEYS.some((key) => {
    const descriptor = getOwnPropertyDescriptor(options, key);
    return descriptor !== undefined && (!("value" in descriptor) || descriptor.value !== undefined);
  });
}

/** Options without expectation keys that hold undefined; any other value or shape is returned unchanged. */
export function withoutUnsetExpectOptions<T>(options: T): T {
  if (!isPlainRecord(options) || !EXPECT_KEYS.some((key) => hasOwn(options, key))) {
    return options;
  }
  const out: Record<string, unknown> = {};
  for (const key of Reflect.ownKeys(options)) {
    const descriptor = getOwnPropertyDescriptor(options, key);
    if (typeof key === "string" && EXPECT_KEYS.includes(key) && descriptor && "value" in descriptor
        && descriptor.value === undefined) {
      continue;
    }
    if (descriptor) {
      defineProperty(out, key, descriptor);
    }
  }
  return <T>out;
}

/**
 * Compare the embedded RuneSet's rules before any record is built, so a document written for other rules is
 * refused at the cost of its RuneSet instead of its whole content. Versions are left to the final comparison, which
 * runs a version predicate exactly once. A missing or invalid RuneSet gives no verdict here: the loader reports it.
 */
function embeddedRuleMismatch(expected: IRuneSet, input: unknown): Result<never> | undefined {
  const embedded = input !== null && typeof input === "object" ? getOwnPropertyDescriptor(input, "runeSet")?.value : undefined,
    actual = isPlainRecord(embedded) ? tryCreateRuneSet(embedded) : undefined;
  if (!actual?.ok) {
    return undefined;
  }
  const comparison = differenceWithPolicy(expected, actual.value, "ignore");
  return comparison.equal ? undefined : mismatch(comparison);
}

export type DocumentFactory<Options> =
  (input: RuneTreeJD | RuneTreeJD, options: Options | undefined) => Result<IRuneTree>;

/**
 * RTJ v1: an embedded RuneSet must be valid on its own (references, inheritance, ID contiguity, mandatory cycles)
 * even when "enforce" validates the records against the expected rules instead.
 */
function embeddedRuneSetError(parts: Record<string, unknown>, runeTree: boolean): RuneTreeError | undefined {
  if (!hasOwn(parts, "runeSet")) {
    return undefined;
  }
  const embedded = parts["runeSet"],
    checked = runeTree ? tryCreateRuneSet(embedded) : tryCreateStoredRuneSet(embedded);
  if (checked.ok) {
    return undefined;
  }
  const name = (<{rtInfo?: {name?: unknown}} | undefined>embedded)?.rtInfo?.name;
  return ruleError(RuneTreeErrorCode.INVALID_JD, "doc.runeset.init", {name: typeof name === "string" ? name : ""},
    {jdType: "RuneTree", operation: "createExpectedDocument"}, checked.error);
}

export function createExpectedDocument<Options>(input: unknown, options: unknown,
  otherKeys: readonly string[], factory: DocumentFactory<Options>, runeTree = false): Result<IRuneTree> {
  const settings = readDataProperties(options, [...EXPECT_KEYS, ...otherKeys]);
  if (!settings) {
    return failure(RuneTreeErrorCode.CONFIG_ERROR, "options.document.properties", {allowed: [...otherKeys, ...EXPECT_KEYS].join(", ")});
  }
  const {expect, expectMode = "exact", versionPolicy = "exact", ...rest} = settings;
  if (expect === undefined) {
    // expectMode or versionPolicy without a RuneSet to pin would otherwise load unchecked.
    return failure(RuneTreeErrorCode.CONFIG_ERROR, "options.expect.required", undefined);
  }
  if (expectMode !== "exact" && expectMode !== "enforce") {
    return failure(RuneTreeErrorCode.CONFIG_ERROR, "options.expect-mode", undefined);
  }
  if (versionPolicy !== "exact" && versionPolicy !== "ignore" && typeof versionPolicy !== "function") {
    return failure(RuneTreeErrorCode.CONFIG_ERROR, "options.version-policy", undefined);
  }
  if (hasOwn(rest, "runeSet")) {
    return failure(RuneTreeErrorCode.CONFIG_ERROR, "options.expect.runeset", undefined);
  }
  if (runeTree && !(expect instanceof RuneSet) && (!isPlainRecord(expect) || !hasOwn(expect, "fields") ||
    !hasOwn(expect, "runes") || !hasOwn(expect, "rtInfo"))) {
    return failure(RuneTreeErrorCode.CONFIG_ERROR, "options.expect.json", undefined);
  }
  const expected = resolveExpected(expect);
  if (!expected.ok) {
    return expected;
  }
  const passOptions = objectKeys(rest).length > 0 ? <Options>rest : undefined;

  if (expectMode === "enforce") {
    const keys = runeTree ? ["$id", "runeSet", "rtInfo", "lang", "data"] : ENFORCE_INPUT_KEYS,
      parts = readDataProperties(input, keys);
    if (!parts) {
      return failure(RuneTreeErrorCode.INVALID_JD, "expect.enforce.input", {allowed: keys.join(", ")});
    }
    if (runeTree) {
      if (parts["$id"] !== undefined && parts["$id"] !== RUNETREE_SCHEMA) {
        return failure(RuneTreeErrorCode.INVALID_JD, "expect.enforce.schema", undefined);
      }
      try {
        assertSchemaIdentity(parts, "RuneTree", hasOwn(parts, "$id"));
        if (hasOwn(parts, "runeSet")) {
          assertSchemaIdentity(parts["runeSet"], "RuneSet", hasOwn(parts, "$id")); 
        }
      } catch (cause) {
        return resultError(<RuneTreeError>cause); 
      }
      const embeddedError = embeddedRuneSetError(parts, runeTree);
      if (embeddedError) {
        return resultError(embeddedError);
      }
      const definition = expected.value.description.toRTJ(),
        schema = RUNETREE_SCHEMA;
      return factory({

        $id: schema,
        rtInfo: <RuneTreeJD["rtInfo"]>(parts["rtInfo"] ?? createInfoJD(definition.rtInfo.name + ".rtj")),
        runeSet: definition,
        data: <NonNullable<RuneTreeJD["data"]>>(parts["data"] ?? []),
        ...(parts["lang"] !== undefined && {lang: <string>parts["lang"]})
      }, passOptions);
    }
    const composed: RuneTreeJD = {

      $id: RUNETREE_SCHEMA,
      rtInfo: <RuneTreeJD["rtInfo"]>(parts["rtInfo"] ?? createInfoJD(expected.value.jd.rtInfo.name + ".json")),
      runeSet: expected.value.jd,
      data: <NonNullable<RuneTreeJD["data"]>>(parts["data"] ?? [])
    };
    if (parts["lang"] !== undefined) {
      composed.lang = <string>parts["lang"];
    }
    return factory(composed, passOptions);
  }

  const refused = embeddedRuleMismatch(expected.value.description, input);
  if (refused) {
    return refused;
  }
  const loaded = factory(<RuneTreeJD>input, passOptions);
  if (!loaded.ok) {
    return loaded;
  }
  const compared = compareWithPolicy(expected.value.description, loaded.value.runeSet, <RuneSetVersionPolicy>versionPolicy);
  if (!compared.ok) {
    return compared;
  }
  const comparison = compared.value;
  return comparison.equal ? loaded : mismatch(comparison);
}
