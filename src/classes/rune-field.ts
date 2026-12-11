// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze, getOwnPropertyDescriptor} from "../core/aliases.js";
import {assertFieldDefinition} from "../runeset/definition-validation.js";
import {exportConstraint} from "../core/constraint-output.js";
import {detachPreflighted, preflightRuneSet} from "../io/processing-limits.js";
import {assertRTJField} from "../io/rtj-rune-set.js";
import {hasOwnInputKeys, STORAGE_ASSERT, STORAGE_SNAPSHOT, storageConstructor, STORED_INPUT} from "../core/internal.js";
import {isRuneSetInstance, assertRuneSetInstance} from "../runeset/rune-set-identity.js";
import {assertInstance} from "../core/instance-checks.js";
import type {FuncJsonValueValidator, IFieldValidator, JDValue, RuneFieldJD} from "../core/interfaces.js";
import {cloneJson, isNil} from "../util/std-funcs.js";
import {autoFailValidator, isRuneStoreValue} from "../core/validators.js";
import type {IRuneField, IRuneSet} from "./class-interfaces.js";

import {cloneJsonExact} from "../util/verify.js";
import {RuneTreeErrorCode, ruleError} from "../util/error.js";
import {
  compileConstraints,
  compileFixedType,
  type ConstraintEvaluator,
  type FieldConstraint
} from "../core/constraints.js";
import {getBuiltinValidator} from "../core/builtin-types.js";

import {ownedRuneSetInput, registerFieldAccess, registerRuneSetSurface} from "../runeset/rune-set-access.js";

let itemValidatorGetter: (() => unknown) | undefined;

export function normalizeFieldInput(input: unknown): RuneFieldJD {
  return <RuneFieldJD>input;
}

export class RuneField implements IRuneField {
  readonly #id: number;
  readonly #key: string;
  readonly #constraint: FieldConstraint | undefined;
  readonly #evaluateConstraint: ConstraintEvaluator;
  readonly #required: boolean;

  #validator: IFieldValidator = autoFailValidator;
  #type: string;
  #description?: IRuneSet;
  #runtimeValidator: IFieldValidator | undefined;
  #fixedCheck: FuncJsonValueValidator | undefined;

  constructor(input: RuneFieldJD, runeSet?: IRuneSet);
  constructor(inItem: RuneFieldJD | RuneFieldJD, description?: IRuneSet | undefined,
    ownership?: typeof ownedRuneSetInput, storage?: typeof STORED_INPUT) {
    if (storage !== STORED_INPUT && !hasOwnInputKeys(inItem, "id", "key")) {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, "field.identity.missing");
    }
    if (storage !== STORED_INPUT) {
      preflightRuneSet(inItem);
      inItem = detachPreflighted(inItem);
      assertRTJField(inItem);
    }
    const normalizedItem = normalizeFieldInput(inItem);
    let workJD: RuneFieldJD;
    try {
      if (ownership === ownedRuneSetInput) {
        // Native RuneSet resolution already checked the detached Field.
        workJD = normalizedItem;
      } else {
        RuneField[STORAGE_ASSERT](normalizedItem);
        workJD = cloneJsonExact(normalizedItem, "RuneFieldJD");
      }
      this.runeSet = description;
      if (this.#description) {
        assertInstance(workJD, RuneField, false);
      }
    } catch (cause: unknown) {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, "field.init", {key: normalizedItem?.key}, {jdType: "RuneField", operation: "new"},
        cause);
    }

    this.#id = workJD.id;
    this.#key = workJD.key;
    this.#type = workJD.type;

    this.#constraint = workJD.constraint || undefined;
    this.#evaluateConstraint = compileConstraints(this.#constraint);
    this.#required = workJD.required || false;
    if (this.#description) {
      this.#initRuneSet();
    }
    registerFieldAccess(this, {prototype: RuneField.prototype,
      getter: itemValidatorGetter,
      validator: () => {
        this.#runtimeValidator ??= freeze(this.#createValidator());
        return this.#runtimeValidator;
      }});
  }

  get id(): number {
    return this.#id;
  }

  get key(): string {
    return this.#key;
  }

  get required(): boolean {
    return this.#required;
  }

  get type() {
    return this.#type;
  }

  get constraint(): FieldConstraint | undefined {
    return cloneJson(this.#constraint);
  }

  get validator(): IFieldValidator {
    return this.#createValidator();
  }

  get runeSet(): IRuneSet {
    if (!this.#description) {
      throw ruleError(RuneTreeErrorCode.MISSING_REFERENCE, "field.runeset.missing", {key: this.key},
        {jdType: "Rune", operation: "$refreshRefs"});
    }
    return this.#description;
  }

  set runeSet(inDesc:IRuneSet | undefined) {
    if (!isNil(inDesc)) {
      if (!this.#description) {
        /*        if (Object.isFrozen(inDesc)) {
          throw new TypeError(ruleMessage("field.runeset.frozen"));
        }*/
        if (isRuneSetInstance(inDesc)) {
          assertRuneSetInstance(inDesc);
          this.#description = inDesc;
          if (this.#type) {
            this.#initRuneSet();
          }
        } else {
          throw ruleError(RuneTreeErrorCode.MISSING_REFERENCE, "field.runeset.unconfirmed", {key: this.key},
            {jdType: "RuneField", operation: "set runeSet"});
        }
      } else {
        throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "field.runeset.override", {key: this.key},
          {jdType: "RuneField", operation: "set runeSet"});

      }
    }
  }

  [STORAGE_SNAPSHOT](): RuneFieldJD {
    return this.#snapshot(true);
  }

  toRTJ(): RuneFieldJD {
    return this.#snapshot();
  }

  toJSON(): RuneFieldJD {
    return this.toRTJ();
  }

  #snapshot(storage = false): RuneFieldJD {
    const rtnFieldJD: RuneFieldJD = {
      id: this.id,
      key: this.key,
      type: this.#type
    };

    if (this.required) {
      rtnFieldJD.required = true;
    }

    const constraint = storage ? this.#constraint : exportConstraint(this.#constraint);
    if (constraint) {
      rtnFieldJD.constraint = cloneJson(constraint);
    }

    return rtnFieldJD;
  }

  #createValidator(): IFieldValidator {
    return {
      type: this.#type,
      input: (inputVal: JDValue | undefined):JDValue | undefined => this.#validator.input(inputVal),
      isValue: this.#fixedCheck ?? ((value: JDValue): boolean => this.#validator.isValue(value)
        && (this.#constraint === undefined || (isRuneStoreValue(value)
          && this.#evaluateConstraint(value) === undefined))),
    };
  }

  #initRuneSet() {
    this.#runtimeValidator = undefined;
    if (this.#description) {
      this.#validator = getBuiltinValidator(this.#type);
      this.#fixedCheck = compileFixedType(this.#validator, this.#constraint);
    }
  }

  static [STORAGE_ASSERT](inField: RuneFieldJD) {
    assertFieldDefinition(inField);
  }
}

itemValidatorGetter = getOwnPropertyDescriptor(RuneField.prototype, "validator")?.get;

registerRuneSetSurface(RuneField.prototype);

export const StoredRuneField = <typeof RuneField & (new(input: RuneFieldJD | RuneFieldJD, runeSet?: IRuneSet,
  ownership?: typeof ownedRuneSetInput) => RuneField)><unknown>storageConstructor(RuneField, 3);

export function buildStoredField(input: RuneFieldJD, runeSet: IRuneSet, owned?: typeof ownedRuneSetInput): RuneField {
  return <RuneField>Reflect.construct(RuneField, [input, runeSet, owned, STORED_INPUT]);
}
export type StoredRuneField = RuneField;
