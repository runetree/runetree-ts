// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
// Representation checks shared by portable validation and live loading.
import {hasOwn, isArray, objectEntries, objectKeys} from "../core/aliases.js";
import type {JDValue, RuneFieldJD, RuneJD, RuneSetJD, RuneTreeJD} from "../core/interfaces.js";
import {RUNESET_LIMITS, TIMESTAMP_MS_MAX} from "../core/statics.js";
import {
  countsConflict, FIELD_KEYS, isChildKeys, MAX_COUNT_VALUE, MAX_FIELD_ID, MAX_RUNE_ID, RUNE_KEYS, RUNE_REFERENCE_LIMITS, RUNE_SET_KEYS
} from "../core/definition-rules.js";
import {assertSchemaIdentity} from "./schema-identity.js";
import {resolveBuiltinType} from "../core/builtin-types.js";
import {isInfoName, isRuneStoreValue} from "../core/validators.js";
import {isConstraintObj} from "../core/restrict.js";
import {hasCodePointLength} from "../core/value-checks.js";
import {isNodeStave} from "../core/field-types.js";
import {assertFieldDefinition, assertRuneDefinition} from "../runeset/definition-validation.js";
import {UUID, isLanguage} from "../util/std-funcs.js";
import {getRegEx} from "../util/regex.js";
import {RuneTreeErrorCode, ruleError} from "../util/error.js";
import {preflightDocument, preflightRuneSet, type RuneTreeProcessingLimits} from "./processing-limits.js";

type Path = Array<string | number>;
function reject(path: Path): never {
  throw ruleError(RuneTreeErrorCode.INVALID_JD, "portable.shape", undefined, {operation: "portable representation", path});
}
function object(value: unknown, path: Path, keys?: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || isArray(value)) {
    reject(path); 
  }
  const record = <Record<string, unknown>>value;
  if (keys && objectKeys(record).some((key) => !keys.includes(key))) {
    reject(path); 
  }
  return record;
}
function array(value: unknown, path: Path): unknown[] {
  if (!isArray(value)) {
    reject(path); 
  }
  return value;
}
function integer(value: unknown, path: Path, max = Number.MAX_SAFE_INTEGER, min = 0): void {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    reject(path); 
  }
}
function key(value: unknown, path: Path, min = 2): void {
  // Shared portable/core ASCII grammar: 2 through 64 characters.
  if (typeof value !== "string" || value.length < min || !getRegEx("key").test(value)
      || getRegEx("lineBreak").test(value)) {
    reject(path); 
  }
}
function metadata(value: unknown, path: Path, compact = false): Record<string, unknown> {
  const info = object(value, path, ["name", "uniqId", "created", "modified"]);
  // Record names are staves; document names are display labels. RuneSets add their own identifier rules.
  if (compact) {
    key(info["name"], [...path, "name"]);
    if (!isNodeStave(info["name"])) {
      reject([...path, "name"]);
    }
  } else if (!isInfoName(<JDValue>info["name"])) {
    reject([...path, "name"]);
  }
  const id = info["uniqId"];
  if (typeof id !== "string" || !(compact ? UUID.isDataId(id) : UUID.isId(id))
      || id === UUID.GetEmpty(compact)) {
    reject([...path, "uniqId"]); 
  }
  for (const name of ["created", "modified"]) {
    integer(info[name], [...path, name], TIMESTAMP_MS_MAX, -TIMESTAMP_MS_MAX);
  }
  return info;
}
function language(record: Record<string, unknown>, path: Path): void {
  if (hasOwn(record, "lang") && !isLanguage(record["lang"])) {
    reject([...path, "lang"]); 
  }
}
function optionalBoolean(record: Record<string, unknown>, name: string, path: Path): void {
  if (hasOwn(record, name) && typeof record[name] !== "boolean") {
    reject([...path, name]); 
  }
}
function value(input: unknown, path: Path, depth = 0): void {
  if (input && typeof input === "object") {
    const children = Object.values(input);
    if (depth >= 1) {
      reject(path); 
    }
    for (const child of children) {
      value(child, path, depth + 1); 
    }
  }
}
function dataField(name: string, path: Path): void {
  key(name, path, 2);
  if (["$id", "rtIdx", "rtRootBase", "branches", "rune", "stave", "rtInfo", "toJSON"].includes(name)) {
    reject(path); 
  }
}
/** Records of these rune IDs (`dataInfo: true`) must carry stored metadata; readers never generate it. */
type TrackedRunes = ReadonlySet<number>;
function trackedRunes(runeSet: unknown): TrackedRunes {
  const runes = (<{runes: Array<{id: number; dataInfo?: boolean}>}>runeSet).runes;
  return new Set(runes.filter((rune) => rune.dataInfo === true).map((rune) => rune.id));
}
function records(input: unknown, path: Path, depth: number, maxDepth: number, tracked: TrackedRunes): void {
  const nodes = array(input, path);
  if (nodes.length && depth > maxDepth) {
    reject(path); 
  }
  for (const [index, inputNode] of nodes.entries()) {
    const at = [...path, index], node = object(inputNode, at);
    integer(node["rune"], [...at, "rune"], MAX_RUNE_ID, 1);
    key(node["stave"], [...at, "stave"]);
    if (!isNodeStave(node["stave"])) {
      reject([...at, "stave"]);
    }
    if (hasOwn(node, "rtInfo")) {
      const info = metadata(node["rtInfo"], [...at, "rtInfo"], true);
      if (info["name"] !== node["stave"]) {
        reject([...at, "rtInfo", "name"]);
      }
    } else if (tracked.has(<number>node["rune"])) {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, "record.info.required", {stave: <string>node["stave"]},
        {operation: "portable representation", path: [...at, "rtInfo"]});
    }
    if (hasOwn(node, "branches")) {
      records(node["branches"], [...at, "branches"], depth + 1, maxDepth, tracked);
    }
    for (const name of objectKeys(node)) {
      if (!["rune", "stave", "rtInfo", "branches"].includes(name)) {
        dataField(name, [...at, name]);
        value(node[name], [...at, name]);
      }
    }
  }
}

function assertPortableField(inputField: unknown, at: Path): void {
  const field = object(inputField, at, FIELD_KEYS);
  integer(field["id"], [...at, "id"], MAX_FIELD_ID, 2);
  key(field["key"], [...at, "key"], 2);
  const type = field["type"];
  // Retain the existing portable core's canonical built-in-only policy.
  if (typeof type !== "string" || resolveBuiltinType(type) === undefined) {
    reject([...at, "type"]);
  }
  optionalBoolean(field, "required", at);
  if (hasOwn(field, "constraint") && !isConstraintObj(field["constraint"])) {
    reject([...at, "constraint"]);
  }
  assertFieldDefinition(<RuneFieldJD><unknown>field);
}

function assertPortableRune(inputRune: unknown, at: Path): void {
  const rune = object(inputRune, at, RUNE_KEYS);
  integer(rune["id"], [...at, "id"], MAX_RUNE_ID, 1);
  key(rune["name"], [...at, "name"]);
  optionalBoolean(rune, "dataInfo", at);
  for (const key of <const>["minCount", "maxCount"]) {
    if (hasOwn(rune, key)) {
      integer(rune[key], [...at, key], MAX_COUNT_VALUE, 0);
    }
  }
  // Both counts are absent or valid integers here.
  if (countsConflict(<number | undefined>rune["minCount"], <number | undefined>rune["maxCount"])) {
    reject(at);
  }
  if (hasOwn(rune, "childKeys") && !isChildKeys(rune["childKeys"])) {
    reject([...at, "childKeys"]);
  }
  for (const [name, max, min, count] of RUNE_REFERENCE_LIMITS) {
    if (hasOwn(rune, name)) {
      const refs = array(rune[name], [...at, name]);
      if (refs.length > count || new Set(refs).size !== refs.length) {
        reject([...at, name]);
      }
      for (const id of refs) {
        integer(id, [...at, name], max, min);
      }
    }
  }
  if (hasOwn(rune, "props")) {
    const props = object(rune["props"], [...at, "props"]);
    if (objectKeys(props).length > RUNESET_LIMITS.maxProps) {
      reject([...at, "props"]);
    }
    for (const [name, item] of objectEntries(props)) {
      key(name, [...at, "props", name]);
      dataField(name, [...at, "props", name]);
      if (typeof item === "object" || (typeof item === "string" && !hasCodePointLength(item, RUNESET_LIMITS.maxPropStringLength))) {
        reject([...at, "props", name]);
      }
    }
  }
  assertRuneDefinition(<RuneJD><unknown>rune);
}

function assertPortableRuneSet(input: unknown, rsPath: Path): void {
  const rs = object(input, rsPath, RUNE_SET_KEYS);
  assertSchemaIdentity(rs, "RuneSet");
  key(metadata(rs["rtInfo"], [...rsPath, "rtInfo"])["name"], [...rsPath, "rtInfo", "name"], 4);
  language(rs, rsPath);
  if (hasOwn(rs, "version")) {
    integer(rs["version"], [...rsPath, "version"], Number.MAX_SAFE_INTEGER, 1);
  }
  const fields = array(rs["fields"], [...rsPath, "fields"]), runes = array(rs["runes"], [...rsPath, "runes"]);
  if (fields.length > RUNESET_LIMITS.maxFields || runes.length > RUNESET_LIMITS.maxRunes) {
    reject(rsPath);
  }
  for (const [index, inputField] of fields.entries()) {
    assertPortableField(inputField, [...rsPath, "fields", index]);
  }
  for (const [index, inputRune] of runes.entries()) {
    assertPortableRune(inputRune, [...rsPath, "runes", index]);
  }
}

/** Own strict standalone representation; graph execution belongs to the RuneSet loader. */
export function portableRuneSetRepresentation(input: unknown): RuneSetJD {
  preflightRuneSet(input);
  if (!isRuneStoreValue(<JDValue>input)) {
    reject([]);
  }
  const snapshot: unknown = structuredClone(input);
  assertPortableRuneSet(snapshot, []);
  return <RuneSetJD>snapshot;
}

/** Own and validate representation/declarations without resolving graphs or executing stored field rules. */
export function portableRepresentation(input: unknown, limits: RuneTreeProcessingLimits,
  resolveTracked?: () => TrackedRunes): RuneTreeJD {
  preflightDocument(input, limits);
  if (!isRuneStoreValue(<JDValue>input)) {
    reject([]);
  }
  const snapshot: unknown = structuredClone(input),
    doc = object(snapshot, [], ["$id", "rtInfo", "runeSet", "data", "lang"]);
  assertSchemaIdentity(doc, "RuneTree");
  metadata(doc["rtInfo"], ["rtInfo"]);
  language(doc, []);
  assertPortableRuneSet(doc["runeSet"], ["runeSet"]);
  // RTJ v1: a record of a rune with `dataInfo: true` in the embedded RuneSet must carry `rtInfo`, whatever the
  // application expects. An enforced expectation can add tracked runes (readers never generate metadata) but never removes them.
  const embedded = trackedRunes(doc["runeSet"]),
    tracked = resolveTracked ? new Set([...embedded, ...resolveTracked()]) : embedded;
  records(doc["data"], ["data"], 1, limits.maxDepth, tracked);
  return <RuneTreeJD><unknown>snapshot;
}
