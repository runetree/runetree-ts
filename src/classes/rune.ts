// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze, getOwnPropertyDescriptor, hasOwn, isFrozen, objectKeys} from "../core/aliases.js";
import {assertRuneDefinition} from "../runeset/definition-validation.js";
import {detachPreflighted, preflightRuneSet} from "../io/processing-limits.js";
import {assertRTJRune} from "../io/rtj-rune-set.js";
import {hasOwnInputKeys, STORAGE_ASSERT, STORAGE_SNAPSHOT, storageConstructor, STORED_INPUT} from "../core/internal.js";
import {normalizeDataInput} from "../io/rtj-data.js";
import {isArrayWithLen, isRuneStoreValue} from "../core/validators.js";
import {isRuneSetInstance, assertRuneSetInstance} from "../runeset/rune-set-identity.js";
import {assertInstance} from "../core/instance-checks.js";
import type {RuneDataJD, RuneJD, RuneProps} from "../core/interfaces.js";
import {DATAJD_WORDS, ROOT_RUNE_NAME, type ChildKeys} from "../core/statics.js";
import {registerRuneAccess, registerRuneInternalHooks, registerRuneSetSurface} from "../runeset/rune-set-access.js";
import {normKeyProps} from "../util/immutables.js";
import type {IRune, IRuneField, IRuneSet} from "./class-interfaces.js";

import {cloneJsonExact} from "../util/verify.js";
import {createValidError, RuneTreeErrorCode, validateCheck, ruleError, ruleMessage} from "../util/error.js";
import {builtinStructure, builtinStructureCurrent, RuneStructure} from "../tree/structure.js";
import {isEmptyValue, isNil, isObjectOrFunction} from "../util/std-funcs.js";


let runeFieldRefsGetter: (() => unknown) | undefined,
  runeStructAssertion: IRune["assertStruct"] | undefined, runeStructValidation: IRune["validateStruct"] | undefined;

export function normalizeRuneInput(input: unknown): RuneJD {
  return <RuneJD>input;
}

function toValidationRecord(input: RuneDataJD | RuneDataJD): RuneDataJD {
  if (hasOwnInputKeys(input, "stave", "rune")) {
    if (!isRuneStoreValue(input)) {
      throw createValidError("rune.validate.ordinary", undefined, "Rune");
    }
    return normalizeDataInput(input);
  }
  return <RuneDataJD>input;
}

export class Rune implements IRune {
  readonly #id: number;
  readonly #name: string;

  readonly #parentIds: number[];
  readonly #fieldIds: number[];
  readonly #extendIds: number[] | undefined;
  readonly #childIds: number[] | undefined;
  readonly #dataInfo: boolean | undefined;

  readonly #minCount: number;
  readonly #maxCount: number;
  readonly #childKeys: ChildKeys;
  readonly #props: RuneProps | undefined;

  #runeSet: IRuneSet | undefined;
  #branchRefs?: Record<number | string, IRune>;
  #fieldRefs?: Record<string, IRuneField>;
  #editableKeys: readonly string[] | undefined;

  constructor(input: RuneJD, runeSet?: IRuneSet);
  constructor(inRune: RuneJD, runeSet?: IRuneSet | undefined, storage?: typeof STORED_INPUT) {
    if (storage !== STORED_INPUT && !hasOwnInputKeys(inRune, "id", "name")) {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, "rune.identity.missing");
    }
    if (storage !== STORED_INPUT) {
      preflightRuneSet(inRune);
      inRune = detachPreflighted(inRune);
      assertRTJRune(inRune);
    }
    const normalizeRune = normalizeRuneInput(inRune);
    try {
      Rune[STORAGE_ASSERT](normalizeRune);
      this.#runeSet = this.#confirmDescript(runeSet);
      if (this.#runeSet) {
        assertInstance(normalizeRune, Rune, false);
      }
    } catch (cause: unknown) {
      throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "rune.definition", {name: normalizeRune?.name},
        {jdType: "Rune", operation: "new"}, cause);
    }

    let workEnt: RuneJD;
    try {
      workEnt = cloneJsonExact(normalizeRune, "RuneJD");
      this.#graphZeroLockout(workEnt);
    } catch (cause: unknown) {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, "rune.init", {name: normalizeRune?.name}, {jdType: "Rune", operation: "new"}, cause);
    }

    this.#id = workEnt.id;
    this.#name = workEnt.name;
    registerRuneAccess(this, {prototype: Rune.prototype,
      getter: runeFieldRefsGetter,
      field: (key) => (this.#fieldRefs && hasOwn(this.#fieldRefs, key) ? this.#fieldRefs[key] : undefined),
      keys: () => {
        this.#editableKeys ??= freeze(objectKeys(this.#fieldRefs ?? {}).filter((key) => !DATAJD_WORDS.includes(key)));
        return this.#editableKeys;
      }});
    registerRuneInternalHooks(this, () => this.#refreshRefs(), () => this.#incrementalStructure());
    if (isArrayWithLen(workEnt.extendIds)) {
      this.#extendIds = [...new Set([...<number[]>workEnt.extendIds])].sort((a, b) => a - b);
    }
    if (isArrayWithLen(workEnt.parentIds)) {
      this.#parentIds = [...new Set([...<number[]>workEnt.parentIds])].sort((a, b) => a - b);
    } else {
      this.#parentIds = [0];
    }
    if (isArrayWithLen(workEnt.childIds)) {
      this.#childIds = [...new Set([...<number[]>workEnt.childIds])].sort((a, b) => a - b);
    }
    if (isArrayWithLen(workEnt.fields)) {
      const workEntItems =[...<number[]>workEnt.fields];
      this.#fieldIds = [...new Set([0, 1].concat(workEntItems))].sort((a, b) => a - b);
    } else {
      this.#fieldIds = [0, 1];
    }
    if (typeof workEnt.dataInfo === "boolean") {
      this.#dataInfo = workEnt.dataInfo;
    }

    if (workEnt.props) {
      this.#props = normKeyProps(workEnt.props);
    }
    this.#minCount = workEnt.minCount ?? 0;
    this.#maxCount = workEnt.maxCount ?? 0;
    this.#childKeys = workEnt.childKeys ?? "named";
  }

  get id(): number {
    return this.#id;
  }

  get name(): string {
    return this.#name;
  }

  get minCount(): number {
    return this.#minCount;
  }

  get maxCount(): number {
    return this.#maxCount;
  }

  get childKeys(): ChildKeys {
    return this.#childKeys;
  }

  get fields(): number[] {
    return [...this.#fieldIds];
  }

  get props(): RuneProps | undefined {
    return (this.#props) ? {...this.#props} : undefined;
  }
  get parentIds(): number[] {
    return [...this.#parentIds];
  }

  get extendIds(): number[] | undefined {
    return (this.#extendIds) ? [...this.#extendIds] : undefined;
  }

  get childIds(): number[] | undefined {
    return (this.#childIds) ? [...this.#childIds]: undefined;
  }

  get branchRefs(): Record<number | string, IRune> {
    return (this.#branchRefs) ? {...this.#branchRefs} : {};
  }

  get fieldRefs(): Record<string, IRuneField> {
    return (this.#fieldRefs) ? {...this.#fieldRefs} : {};
  }

  get runeSet(): IRuneSet {
    if (!this.#runeSet) {
      throw ruleError(RuneTreeErrorCode.MISSING_REFERENCE, "rune.runeset.missing", undefined, {jdType: "Rune", operation: "get runeSet"});
    }
    return this.#runeSet;
  }

  set runeSet(inDesc: IRuneSet | undefined) {
    if (!this.#runeSet) {
      if (isFrozen(inDesc)) {
        throw new TypeError(ruleMessage("rune.runeset.frozen"));
      }
      this.#runeSet = this.#confirmDescript(inDesc);
      if (this.#runeSet) {
        this.#refreshRefs();
      } else {
        throw ruleError(RuneTreeErrorCode.MISSING_REFERENCE, "rune.runeset.unconfirmed", {name: this.name},
          {jdType: "Rune", operation: "set runeSet"});

      }
    } else {
      throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "rune.runeset.override", {name: this.name},
        {jdType: "Rune", operation: "set runeSet"});
    }
  }

  get dataInfo(): boolean | undefined{
    return this.#dataInfo;
  }

  isStruct(data: RuneDataJD, parent?: RuneDataJD): boolean;
  isStruct(record: RuneDataJD | RuneDataJD, parentRef?: RuneDataJD | RuneDataJD): boolean {
    const result = this.validateStruct(<RuneDataJD>record, <RuneDataJD | undefined>parentRef);
    return result.ok && result.value;
  }

  assertStruct(data: RuneDataJD, parent?: RuneDataJD): boolean;
  assertStruct(record: RuneDataJD | RuneDataJD, parentRef?: RuneDataJD | RuneDataJD): boolean {
    const result = this.validateStruct(<RuneDataJD>record, <RuneDataJD | undefined>parentRef);
    if (!result.ok) {
      throw result.error;
    }
    if (!result.value) {
      throw createValidError("rune.struct.check", undefined, "assertStruct");
    }
    return true;
  }

  validateStruct(data: RuneDataJD, parent?: RuneDataJD): import("../core/interfaces.js").Result<boolean>;
  validateStruct(record: RuneDataJD | RuneDataJD, parentRef?: RuneDataJD | RuneDataJD): import("../core/interfaces.js").Result<boolean> {
    return validateCheck(() => this.#validStruct(toValidationRecord(record), parentRef && toValidationRecord(parentRef)));
  }

  isData(data: RuneDataJD): boolean;
  isData(record: RuneDataJD | RuneDataJD): boolean {
    const result = this.validateData(<RuneDataJD>record);
    return result.ok && result.value;
  }

  assertData(data: RuneDataJD): boolean;
  assertData(record: RuneDataJD | RuneDataJD): boolean {
    const result = this.validateData(<RuneDataJD>record);
    if (!result.ok) {
      throw result.error;
    }
    if (!result.value) {
      throw createValidError("rune.data.check", undefined, "assertData");
    }
    return true;
  }

  validateData(data: RuneDataJD): import("../core/interfaces.js").Result<boolean>;
  validateData(record: RuneDataJD | RuneDataJD): import("../core/interfaces.js").Result<boolean> {
    return validateCheck(() => this.#validData(toValidationRecord(record)));
  }

  [STORAGE_SNAPSHOT](): RuneJD {
    return this.#snapshot();
  }

  toRTJ(): RuneJD {
    return this.#snapshot();
  }

  toJSON(): RuneJD {
    return this.toRTJ();
  }

  #refreshRefs() {
    if (this.#runeSet && isFrozen(this.#runeSet)) {
      throw new TypeError(ruleMessage("rune.frozen"));
    }
    if (this.#runeSet) {
      this.#fieldRefs = {};
      this.#editableKeys = undefined;
      this.#branchRefs = {};
      for (const num of (this.#childIds ?? [])) {
        const childRef = this.#runeSet?.getRune(num);
        if (childRef && this.#branchRefs) {
          this.#branchRefs[num] = childRef;
        } else {
          throw ruleError(RuneTreeErrorCode.MISSING_REFERENCE, "rune.ref.missing", {id: num}, {jdType: "Rune", operation: "$refreshRefs"});
        }
      }

      for (const field of this.#runeSet.getFieldsByRune(this.#id)) {
        if (this.#fieldRefs) {
          this.#fieldRefs[field.key] = field;
        }
      }
    }
  }

  #snapshot(): RuneJD {
    const rtnEntJD: RuneJD = {
      id: this.#id,
      name: this.#name,
    };

    // parents will always be at least [0] and should only be eliminated when === [0]
    if (this.#parentIds.length > 1 || this.#parentIds[0] !== 0) {
      rtnEntJD.parentIds = [...this.#parentIds];
    }
    // Standalone Runes attached to a RuneSet also export only their own fields.
    const inherited = new Set<number>();
    if (this.#runeSet) {
      for (const base of this.#extendIds ?? []) {
        for (const field of this.#runeSet.getFieldsByRune(base)) {
          inherited.add(field.id);
        }
      }
    }
    for (const itemId of this.#fieldIds) {
      if (itemId !== 0 && itemId !== 1 && !inherited.has(itemId)) {
        if (!rtnEntJD.fields) {
          rtnEntJD.fields = [];
        }
        rtnEntJD.fields.push(itemId);
      }
    }

    if (isArrayWithLen(this.#extendIds)) {
      rtnEntJD.extendIds = [...<number[]>this.#extendIds];
    }
    if (isArrayWithLen(this.#childIds)) {
      rtnEntJD.childIds = [...<number[]>this.#childIds];
    }

    if (this.#dataInfo) {
      rtnEntJD.dataInfo = true;
    }

    if (this.props) {
      let rtnProps: RuneProps | undefined;
      if (this.#runeSet) {
        rtnProps = this.#runeSet.resolveRuneProps(this);
        if (!isEmptyValue(rtnProps)) {
          rtnEntJD.props = <RuneProps>rtnProps;
        }
      } else if (!isEmptyValue(this.props)) {
        rtnEntJD.props = normKeyProps(this.props);
      }
    }

    if (this.#minCount) {
      rtnEntJD.minCount = this.#minCount;
    }
    if (this.#maxCount) {
      rtnEntJD.maxCount = this.#maxCount;
    }
    if (this.#childKeys === "indexed") {
      rtnEntJD.childKeys = "indexed";
    }

    return rtnEntJD;
  }

  #incrementalStructure(): RuneStructure | undefined {
    const core = this.#runeSet ? builtinStructure : undefined;
    return core instanceof RuneStructure
      && this.assertStruct === runeStructAssertion
      && this.validateStruct === runeStructValidation
      && builtinStructureCurrent(core) ? core : undefined;
  }

  #validStruct(record: RuneDataJD, parentRef: RuneDataJD | undefined): boolean {
    if (!this.#runeSet) {
      return false;
    }
    return builtinStructure.assertStruct(this, record, parentRef);
  }

  #validData(record: RuneDataJD): boolean {
    if (!this.#runeSet) {
      return false;
    }
    return builtinStructure.assertData(this, record);
  }

  #confirmDescript(inDesc: IRuneSet | undefined): IRuneSet | undefined {
    let rtnVal = false;
    if (!isNil(inDesc)) {
      if (isRuneSetInstance(inDesc)) {
        assertRuneSetInstance(inDesc);
        rtnVal = true;
      } else if (isObjectOrFunction(inDesc)) {
        throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "rune.runeset.init", undefined,
          {jdType: "Rune", operation: "confirmRuneSet"});
      }
    }
    return (rtnVal) ? inDesc : undefined;
  }

  #graphZeroLockout(inEnt: RuneJD) {
    if (inEnt.id === 0 || inEnt.name === ROOT_RUNE_NAME) {
      if (this.#runeSet) {
        // An attached RuneSet may define its implicit root.
      } else {
        throw ruleError(RuneTreeErrorCode.MISSING_REFERENCE, "rune.root.reserved", undefined,
          {jdType: "Rune", operation: "rootRuneLockout"});
      }
    }
  }

  static [STORAGE_ASSERT](inEnt: RuneJD) {
    assertRuneDefinition(inEnt);
  }


}

runeFieldRefsGetter = getOwnPropertyDescriptor(Rune.prototype, "fieldRefs")?.get;

registerRuneSetSurface(Rune.prototype);

runeStructAssertion = Rune.prototype.assertStruct;
runeStructValidation = Rune.prototype.validateStruct;

export const StoredRune = <typeof Rune & (new(input: RuneJD | RuneJD, runeSet?: IRuneSet)
=> Rune)><unknown>storageConstructor(Rune, 2);

export function buildStoredRune(input: RuneJD, runeSet: IRuneSet): Rune {
  return <Rune>Reflect.construct(Rune, [input, runeSet, STORED_INPUT]);
}
export type StoredRune = Rune;
