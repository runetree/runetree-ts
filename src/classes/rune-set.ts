// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze, hasOwn, isArray, isFrozen} from "../core/aliases.js";
import {assertDefinitionJD as assertJD, assertRuneSetDefinition} from "../runeset/definition-validation.js";
import {assertSchemaIdentity} from "../io/schema-identity.js";
import {assertRTJRuneSet} from "../io/rtj-rune-set.js";
import {
  hasOwnInputKeys,
  STORAGE_ASSERT,
  STORAGE_EQUAL,
  STORAGE_SNAPSHOT,
  storageConstructor,
  STORED_INPUT
} from "../core/internal.js";
import {detachPreflighted, preflightRuneSet} from "../io/processing-limits.js";
import {assertInstance} from "../core/instance-checks.js";
import {initializeRuneSetIdentity} from "../runeset/rune-set-identity.js";
import {finalizeRuneSetDefinitions} from "../runeset/rune-set-normalization.js";
import type {
  Info,
  RuneFieldJD,
  RuneJD,
  RuneProps,
  RuneSetInput,
  RuneSetJD
} from "../core/interfaces.js";
import {cloneJsonExact, initInfo} from "../util/verify.js";
import {copyInfoJD, normEntityJD, normFieldJD} from "../util/immutables.js";
import {BASE_FIELDS, GRAPH_ZERO, RUNE_SET_SCHEMA, RuneClass, SYS_RESERVED} from "../core/statics.js";
import {
  cloneJson,
  freezeRuneSet,
  getFromCoreArray,
  isLanguage,
  jsonEqual,
  normalizeLanguage
} from "../util/std-funcs.js";
import {isArrayWithLen} from "../core/validators.js";
import {assertNoCycles, resolveRuneProps} from "../runeset/rune-set-graph.js";
import {newBaseFields} from "../core/builtin-types.js";
import type {IRune, IRuneField, IRuneSet} from "./class-interfaces.js";
import {
  markSharedRuneSet,
  ownedRuneSetInput,
  recordRuneSetSnapshot,
  registerRuneSetSurface,
  unchangedRuneSet
} from "../runeset/rune-set-access.js";
import {buildStoredRune, normalizeRuneInput, Rune, StoredRune} from "./rune.js";
import {buildStoredField, normalizeFieldInput, RuneField, StoredRuneField} from "./rune-field.js";
import type {RuneJDTypes} from "../global/global-interfaces.js";
import {isStave} from "../core/field-types.js";
import {createValidError, resultError, resultOk, RuneTreeError, RuneTreeErrorCode, validateCheck, ruleError,
  ruleMessage} from "../util/error.js";


function assertNotReserved(key: string, kind: "Field" | "Rune"): void {
  if (SYS_RESERVED.indexOf(key) !== -1) {
    throw ruleError(RuneTreeErrorCode.INVALID_JD, "runeset.name.reserved", {kind, key},
      {operation: "Verify", jdType: "RuneSet", path: [kind === "Field" ? "fields" : "runes", key]});
  }
}

export function normalizeRuneSetInput(input: unknown): RuneSetJD {
  if (input && typeof input === "object") {
    const rec = <Record<string, unknown>>input;
    if (("runes" in rec) || ("fields" in rec) || ("rtInfo" in rec)) {
      const copy: Record<string, unknown> = {...rec, $id: RUNE_SET_SCHEMA};

      let rawFields = copy["fields"],
        rawRunes = copy["runes"];

      if (rawFields || rawRunes) {

        const fieldsList = isArray(rawFields) ? rawFields.map((f) => {
            return {...(<Record<string, unknown>>f)};
          }) : [],
          runesList = isArray(rawRunes) ? rawRunes.map((r) => {
            return {...(<Record<string, unknown>>r)};
          }) : [],

          // Auto-slot fields:
          usedFieldIds = new Set<number>([0, 1]);
        for (const f of fieldsList) {
          const id = f["id"];
          if (typeof id === "number" && id > 1) {
            usedFieldIds.add(id);
          }
        }
        let nextFieldId = 2;
        const fieldNameToId = new Map<string, number>();
        for (const f of fieldsList) {
          let fieldId: number;
          const rawId = f["id"];
          if (typeof rawId !== "number") {
            // eslint-disable-next-line max-depth
            while (usedFieldIds.has(nextFieldId)) {
              nextFieldId += 1;
            }
            fieldId = nextFieldId;
            usedFieldIds.add(nextFieldId);
            f["id"] = fieldId;
          } else {
            fieldId = rawId;
          }
          const key = f["key"] ?? f["name"];
          if (f["key"] === undefined && typeof key === "string") {
            f["key"] = key;
            delete f["name"];
          }
          if (typeof key === "string") {
            fieldNameToId.set(key, fieldId);
          }
        }

        // Auto-slot runes:
        const usedRuneIds = new Set<number>([0]);
        for (const r of runesList) {
          const id = r["id"];
          if (typeof id === "number" && id > 0) {
            usedRuneIds.add(id);
          }
        }
        const unslottedRunes = runesList.filter((r) => typeof (r["id"]) !== "number");
        // Code-unit comparison: localeCompare depends on the host locale/ICU, which would let
        // the same input produce different auto-assigned rune IDs on different machines.
        unslottedRunes.sort((a, b) => {
          const nameA = String(a["name"] ?? a["key"] ?? ""),
            nameB = String(b["name"] ?? b["key"] ?? "");
          if (nameA === nameB) {
            return 0;
          }
          return nameA < nameB ? -1 : 1;
        });
        let nextRuneId = 1;
        for (const r of unslottedRunes) {
          while (usedRuneIds.has(nextRuneId)) {
            nextRuneId += 1;
          }
          r["id"] = nextRuneId;
          usedRuneIds.add(nextRuneId);
        }

        const runeNameToId = new Map<string, number>();
        runeNameToId.set("root", 0);
        for (const r of runesList) {
          const id = <number>(r["id"]),
            name = r["name"] ?? r["key"];
          if (typeof name === "string") {
            runeNameToId.set(name, id);
          }
        }

        // Resolve symbolic relations and field references on runes:
        for (const r of runesList) {
          const rawParents = r["parents"] ?? r["parentIds"];
          if (isArray(rawParents)) {
            r["parentIds"] = rawParents.map((p) => (typeof p === "string" ? (runeNameToId.get(p) ?? p) : p));
            delete r["parents"];
          }
          const rawChildren = r["branches"] ?? r["childIds"];
          if (isArray(rawChildren)) {
            r["childIds"] = rawChildren.map((c) => (typeof c === "string" ? (runeNameToId.get(c) ?? c) : c));
            delete r["branches"];
          }
          const rawExtends = r["extends"] ?? r["extendIds"];
          if (isArray(rawExtends)) {
            r["extendIds"] = rawExtends.map((e) => (typeof e === "string" ? (runeNameToId.get(e) ?? e) : e));
            delete r["extends"];
          }
          const rawFieldsRef = r["fields"];
          if (isArray(rawFieldsRef)) {
            r["fields"] = rawFieldsRef.map((f) => (typeof f === "string" ? (fieldNameToId.get(f) ?? f) : f));
          }
        }

        copy["fields"] = fieldsList.map((f) => normalizeFieldInput(f));
        copy["runes"] = runesList.map((r) => normalizeRuneInput(r));
        return <RuneSetJD><unknown>copy;
      }

      return <RuneSetJD><unknown>copy;
    }
  }
  return <RuneSetJD>input;
}

export class RuneSet implements IRuneSet {
  #runes: IRune[] = [];
  readonly #storedInput: boolean;
  #fields: IRuneField[] = [];

  #runeKeys: Map<string, IRune> | undefined;
  #fieldKeys: Map<string, IRuneField> | undefined;
  #effectiveFields: Map<IRune, IRuneField[]> | undefined;
  #rtInfo: Info;
  #version: number;
  #lang: string = "en";

  constructor(input: RuneSetJD | RuneSetInput);
  constructor(inDescJD: RuneSetJD | RuneSetJD | RuneSetInput, ownership?: typeof ownedRuneSetInput, storage?: typeof STORED_INPUT) {
    this.#storedInput = storage === STORED_INPUT;
    if (!this.#storedInput && !hasOwnInputKeys(inDescJD, "rtInfo", "fields", "runes")) {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, "runeset.shape");
    }
    const owned = ownership === ownedRuneSetInput;
    let workDescJD: RuneSetJD;
    try {
      preflightRuneSet(inDescJD);
      assertSchemaIdentity(inDescJD, "RuneSet", this.#storedInput || hasOwn(inDescJD, "$id"));
      if (!this.#storedInput && !owned) {
        inDescJD = detachPreflighted(inDescJD);
      }
      if (!this.#storedInput) {
        assertRTJRuneSet(inDescJD);
      }
      const normalizedJD = normalizeRuneSetInput(inDescJD);
      assertInstance(normalizedJD, RuneSet);
      workDescJD = owned ? normalizedJD : cloneJsonExact(normalizedJD, "RuneSetJD");
      RuneSet[STORAGE_ASSERT](workDescJD);
      workDescJD.rtInfo = initInfo(workDescJD.rtInfo);
      workDescJD = finalizeRuneSetDefinitions(workDescJD);
    } catch (cause: unknown) {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, "runeset.normalize", undefined, {jdType: "RuneSet", operation: "new"}, cause);
    }

    this.#rtInfo = workDescJD.rtInfo;
    this.#version = workDescJD.version ?? 1;
    this.lang = workDescJD.lang ? normalizeLanguage(workDescJD.lang) : "en";
    try {
      this.#buildRunesAndFields(workDescJD, owned);
      if (new.target === RuneSet && unchangedRuneSet(this)) {
        recordRuneSetSnapshot(this, RuneSet.prototype[STORAGE_SNAPSHOT].call(this));
      }
    } catch (cause: unknown) {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, "runeset.build", undefined, {jdType: "RuneSet", operation: "new"}, cause);
    }
  }

  get runes(): IRune[] {
    return [...this.#runes];
  }

  set runes(inRunes: Rune[]) {
    this.#assertEditable();
    if (!isArray(inRunes)) {
      throw createValidError("runeset.runes.not-array", undefined, "RuneSet.runes");
    }
    const detached = [...inRunes];
    this.#validateNewGraph(<IRune[]><unknown>detached);
    this.#clearIndexes();
    this.#runes = <IRune[]><unknown>detached;
  }

  set fields(inItems: IRuneField[]) {
    this.#assertEditable();
    if (!isArray(inItems)) {
      throw createValidError("runeset.fields.not-array", undefined, "RuneSet.fields");
    }
    const detached = [...inItems];
    this.#validateNewFields(detached);
    this.#clearIndexes();
    this.#fields = <RuneField[]>detached;
  }

  get fields(): RuneField[] {
    return [...<RuneField[]>this.#fields];
  }

  get rtInfo(): Info {
    return copyInfoJD(this.#rtInfo);
  }
  get name(): string {
    return this.#rtInfo.name;
  }

  set name(name: string) {
    this.#assertEditable();
    if (typeof name !== "string" || name.length < 4 || !isStave(name)) {
      throw createValidError("runeset.name.format", {name}, "RuneSet.name");
    }
    this.#rtInfo.name = name;
  }

  get lang() {
    return this.#lang;
  }

  set lang(inStr: string) {
    this.#assertEditable();
    if (!isLanguage(inStr)) {
      throw createValidError("runeset.lang", undefined, "RuneSet.lang");
    }
    if (inStr !== "") {
      this.#lang = normalizeLanguage(inStr);
    }
  }

  get version(): number {
    return this.#version;
  }

  getRune (entKeyNum: number | string): IRune | undefined {
    return (entKeyNum === 0) ? undefined : this.#lookupRune(entKeyNum);
  }

  getRuneRefs (entArray: number[] | string[]): IRune[] {
    const rtnAry: IRune[] = [];
    for (const theValue of entArray) {
      const entRef = this.#lookupRune(theValue);
      if (entRef && entRef.id !== 0) {
        rtnAry.push(entRef);
      }
    }
    return rtnAry;
  }
  resolveRuneProps(rune: IRune): RuneProps {
    // Confirm the Rune name and ID against the graph
    const localRune = (rune && this.#runes[rune.id]) ? this.#runes[rune.id] : undefined;
    if (!localRune || rune.name !== localRune.name || !rune.props) {
      return (rune.props) ? cloneJson(rune.props) : {}; // resolveRuneProps shouldn't be called on runes that don't have props
    }
    return resolveRuneProps(rune, this.#runes);
  }
  getField (itemKeyNum: number | string): IRuneField | undefined {
    return this.#lookupField(itemKeyNum);
  }

  getFieldRefs(itemArray: number[] | string[]): IRuneField[] {
    const rtnAry: IRuneField[] = [];
    for (const theValue of itemArray) {
      const fieldRef = this.#lookupField(theValue);
      if (fieldRef) {
        rtnAry.push(fieldRef);
      }
    }
    return rtnAry;
  }

  [STORAGE_SNAPSHOT](): RuneSetJD {
    return this.#snapshot(true);
  }

  toRTJ(): RuneSetJD {
    return this.#snapshot(false);
  }

  // Use searches for misses; use this function only for Verified Graphs
  // Internals should not be calling for things that don't exist
  getRuneRefById(entId: number): IRune | undefined {
    return (entId > 0) ? this.#runes[entId] : undefined;
  }

  getFieldsByRune(entKeyNum: string | number): IRuneField[] {
    const actualEnt = this.#lookupRune(entKeyNum);
    if (!actualEnt) {
      return [];
    }
    const prepared = this.#effectiveFields?.get(actualEnt);
    if (prepared) {
      return [...prepared];
    }
    let extendsList = (actualEnt.extendIds) ? [...actualEnt.extendIds] : [],
      fullItemList: number[] = cloneJson(actualEnt.fields),
      getEnts = (entRef: IRune) => {
        let rtnSdItems = cloneJson(entRef.fields);
        if (entRef.extendIds && isArrayWithLen(entRef.extendIds)) {
          for (const num of entRef.extendIds) {
            const subEntRef = <IRune>getFromCoreArray(num, this.#runes);
            if (subEntRef) {
              rtnSdItems = rtnSdItems.concat(getEnts(subEntRef));
            }
          }
        }
        return rtnSdItems;
      };

    for (const entNum of extendsList) {
      const topExtendRef = <IRune>getFromCoreArray(entNum, this.#runes);
      if (topExtendRef) {
        fullItemList = fullItemList.concat(getEnts(topExtendRef));
      }
    }

    fullItemList = [...new Set(fullItemList.sort((a, b) => a - b))];
    const items = this.getFieldRefs(fullItemList);
    this.#effectiveFields?.set(actualEnt, items);
    return this.#effectiveFields ? [...items] : items;
  }

  toJSON(): RuneSetJD {
    return this.toRTJ();
  }

  #snapshot(storage: boolean): RuneSetJD {
    const snapshot: RuneSetJD = {
      $id: RUNE_SET_SCHEMA,
      rtInfo: copyInfoJD(this.#rtInfo),
      fields: [],
      runes: [],
      version: this.version
    };
    // Internal snapshots retain the default language; portable exports omit it.
    if (storage || this.#lang !== "en") {
      snapshot.lang = storage ? this.lang : this.#lang;
    }
    for (const item of this.#fields) {
      if (item.id > 1) {
        snapshot.fields.push(storage ? item[STORAGE_SNAPSHOT]() : item.toRTJ());
      }
    }
    for (const rune of this.#runes) {
      if (rune.id !== 0) {
        snapshot.runes.push(storage ? rune[STORAGE_SNAPSHOT]() : rune.toRTJ());
      }
    }
    return snapshot;
  }

  #validateNewGraph(graph: IRune[]): void {
    if (!graph.length) {
      throw createValidError("runeset.runes.empty", undefined, "RuneSet.runes");
    }
    const keys = new Set<string>(), ids = new Set<number>();
    let hasZero = false;
    for (const ent of graph) {
      if (!ent || typeof ent !== "object" || typeof ent.id !== "number" || typeof ent.name !== "string") {
        throw createValidError("runeset.runes.element", undefined, "RuneSet.runes");
      }
      if (ent.id === 0) {
        hasZero = true;
      }
      if (ids.has(ent.id)) {
        throw createValidError("runeset.runes.duplicate-id", {id: ent.id}, "RuneSet.runes");
      }
      if (keys.has(ent.name)) {
        throw createValidError("runeset.runes.duplicate-name", {name: ent.name}, "RuneSet.runes");
      }
      ids.add(ent.id);
      keys.add(ent.name);
    }
    if (!hasZero) {
      throw createValidError("runeset.runes.root-missing", undefined, "RuneSet.runes");
    }
    assertNoCycles(graph);
  }

  #validateNewFields(items: IRuneField[]): void {
    if (!items.length) {
      throw createValidError("runeset.fields.empty", undefined, "RuneSet.fields");
    }
    const keys = new Set<string>(), ids = new Set<number>();
    for (const item of items) {
      if (!item || typeof item !== "object" || typeof item.id !== "number" || typeof item.key !== "string") {
        throw createValidError("runeset.fields.element", undefined, "RuneSet.fields");
      }
      if (ids.has(item.id)) {
        throw createValidError("runeset.fields.duplicate-id", {id: item.id}, "RuneSet.fields");
      }
      if (keys.has(item.key)) {
        throw createValidError("runeset.fields.duplicate-key", {key: item.key}, "RuneSet.fields");
      }
      ids.add(item.id);
      keys.add(item.key);
    }
  }

  #lookupRune(key: number | string): IRune | undefined {
    return typeof key === "string" && this.#runeKeys && isFrozen(this)
      ? this.#runeKeys.get(key) : <IRune>getFromCoreArray(key, this.#runes);
  }

  #lookupField(itemKeyNum: number | string): IRuneField | undefined {
    return typeof itemKeyNum === "string" && this.#fieldKeys && isFrozen(this)
      ? this.#fieldKeys.get(itemKeyNum) : <IRuneField>getFromCoreArray(itemKeyNum, this.#fields);
  }

  #buildRunesAndFields(inDescJD: RuneSetJD, indexOwnedDefinition: boolean) {
    const Field = this.#storedInput
        ? (input: RuneFieldJD, owned?: typeof ownedRuneSetInput) => new StoredRuneField(input, this, owned)
        : (input: RuneFieldJD, owned?: typeof ownedRuneSetInput) => buildStoredField(input, this, owned),
      buildRune = this.#storedInput ? (input: RuneJD) => new StoredRune(input, this)
        : (input: RuneJD) => buildStoredRune(input, this);
    this.#fields = newBaseFields().map((field) => Field(field));

    // Duplicate keys and IDs were rejected by assertRuneSetDefinition; reserved names are only rejected here.
    for (const itemJD of inDescJD.fields) {
      assertNotReserved(itemJD.key, "Field");
      const item = indexOwnedDefinition ? Field(itemJD, ownedRuneSetInput) : Field(normFieldJD(itemJD));
      this.#fields.push(item);
    }

    for (const runeJD of inDescJD.runes) {
      assertNotReserved(runeJD.name, "Rune");
      let defItemIds = Array.from({length: BASE_FIELDS.length}, (_entry, idx) => idx);
      if (runeJD.fields && isArray(runeJD.fields)) {
        defItemIds = defItemIds.concat(runeJD.fields);
      }
      runeJD.fields = defItemIds;
      this.#runes.push(buildRune(normEntityJD(runeJD)));
    }
    const rootGraphJD = normEntityJD(GRAPH_ZERO);
    // Graph zero contains every rune that permits the document as parent.
    rootGraphJD.childIds = this.#runes
      .filter((rune) => rune.parentIds.includes(0))
      .map((rune) => rune.id);
    this.#runes.unshift(buildRune(rootGraphJD));

    for (const [idx, itemJD] of this.#fields.entries()) {
      // Fields are sorted by ID but only checked for gaps here: ID must equal its index.
      if (idx !== itemJD.id) {
        throw ruleError(RuneTreeErrorCode.INVALID_JD, "runeset.fields.id-gap", {key: itemJD.key, id: itemJD.id, expected: idx},
          {operation: "Verify", jdType: "RuneSet", path: ["fields", itemJD.key, "id"]});
      }
    }

    if (indexOwnedDefinition) {
      this.#runeKeys = new Map(this.#runes.map((rune) => [rune.name, rune]));
      this.#fieldKeys = new Map(this.#fields.map((item) => [item.key, item]));
      this.#effectiveFields = new Map();
    }
    // Rune IDs were checked for gaps (assertRunesIdentity) and sorted, so each ID equals its index.
    for (const rune of this.#runes) {
      (<Rune>rune).$refreshRefs();
    }
  }
  #clearIndexes() {
    this.#runeKeys = undefined;
    this.#fieldKeys = undefined;
    this.#effectiveFields = undefined;
  }

  #assertEditable() {
    if (isFrozen(this)) {
      throw new TypeError(ruleMessage("runeset.frozen"));
    }
  }

  static [STORAGE_ASSERT](inDesc: RuneSetJD) {
    assertRuneSetDefinition(inDesc);
  }

  static isEqual(left: RuneSet | RuneSetJD, right: RuneSet | RuneSetJD): boolean {
    const snapshot = (input: RuneSet | RuneSetJD) => (input instanceof RuneSet ? input.toRTJ() : new RuneSet(input).toRTJ());
    return jsonEqual(snapshot(left), snapshot(right));
  }

  static [STORAGE_EQUAL](alpha: RuneSet | RuneSetJD, beta: RuneSet | RuneSetJD) {
    const betaJD = (beta instanceof RuneSet) ? beta[STORAGE_SNAPSHOT]() : beta,
      alphaJD = (alpha instanceof RuneSet) ? alpha[STORAGE_SNAPSHOT]() : alpha;
    return jsonEqual(alphaJD, betaJD);
  }
}

export function finalizeRuneSet(runeSet: RuneSet, shared = true): RuneSet {
  freezeRuneSet(runeSet);
  if (shared && unchangedRuneSet(runeSet)) {
    recordRuneSetSnapshot(runeSet, RuneSet.prototype[STORAGE_SNAPSHOT].call(runeSet));
    for (const rune of runeSet.runes) {
      freeze(rune);
    }
    for (const item of runeSet.fields) {
      freeze(item);
    }
    markSharedRuneSet(runeSet);
  }
  return runeSet;
}
export function tryCreateRuneSet(input: unknown): import("../core/interfaces.js").Result<IRuneSet> {
  try {
    return resultOk(finalizeRuneSet(new RuneSet(<RuneSetJD | RuneSetInput>input)));
  } catch (cause: unknown) {
    return resultError(cause instanceof RuneTreeError ? cause : ruleError(RuneTreeErrorCode.INVALID_JD, "runeset.create", undefined,
      {operation: "tryCreateRuneSet"}, cause));
  }
}
export function tryCreateStoredRuneSet(input: unknown): import("../core/interfaces.js").Result<IRuneSet> {
  try {
    // eslint-disable-next-line no-use-before-define
    return resultOk(finalizeRuneSet(new StoredRuneSet(<RuneSetJD>input)));
  } catch (cause: unknown) {
    return resultError(cause instanceof RuneTreeError ? cause :
      ruleError(RuneTreeErrorCode.INVALID_JD, "runeset.create.stored", undefined, undefined, cause));
  }
}

initializeRuneSetIdentity(RuneSet);
registerRuneSetSurface(RuneSet.prototype);

export const StoredRuneSet =
    <typeof RuneSet & (new(input: RuneSetJD | RuneSetInput, ownership?: typeof ownedRuneSetInput)
    => RuneSet)><unknown>storageConstructor(RuneSet, 2, (value) => {
      const validate = (input: RuneJDTypes, kind: RuneClass) => validateCheck(() => assertJD(input, kind));
      Object.defineProperties(value, {
        validateJD: {value: validate},
        isJD: {value: (input: RuneJDTypes, kind: RuneClass) => {
          const result = validate(input, kind);
          return result.ok && result.value;
        }},
        assertJD: {value: assertJD}
      });
    });
export type StoredRuneSet = RuneSet;
