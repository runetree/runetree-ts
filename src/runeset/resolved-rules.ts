// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze, getOwnPropertyDescriptor, getPrototypeOf, isArray, isFrozen} from "../core/aliases.js";
import {assertSchemaIdentity} from "../io/schema-identity.js";
import {STORAGE_ASSERT, STORAGE_SNAPSHOT} from "../core/internal.js";
import type {IRuneField, IRuneSet} from "../classes/class-interfaces.js";
import {fieldValidator} from "./rune-set-access.js";
import {type IFieldValidator, type RuneProps, type RuneSetJD} from "../core/interfaces.js";
import type {FieldConstraint} from "../core/constraints.js";
import {exportConstraint} from "../core/constraint-output.js";
import {RuneSet, StoredRuneSet, tryCreateRuneSet} from "../classes/rune-set.js";
import {tryCreatePortableRuneSet} from "../io/portable-rune-set.js";
import {type ChildKeys, VERSION} from "../core/statics.js";
import {freezeRuneSet} from "../util/std-funcs.js";
import {resultOk, RuneTreeErrorCode, ruleError} from "../util/error.js";
import {preflightRuneSet} from "../io/processing-limits.js";

/** One Item's effective rule, as plain data. */
export interface ResolvedStoredFieldRule {
  readonly id: number;
  readonly key: string;
  readonly type: string;
  readonly required: boolean;
  readonly constraint?: Readonly<FieldConstraint>;
}

/** One Entity's effective rule after inheritance, as plain data. */
export interface ResolvedStoredRuneRule {
  readonly id: number;
  readonly name: string;
  readonly minCount: number;
  readonly maxCount: number;
  readonly childKeys: ChildKeys;
  readonly dataInfo: boolean;
  readonly props: Readonly<RuneProps>;
  /** Every user Item ID the Entity's records may carry, including inherited Items, in ascending order. */
  readonly itemIds: readonly number[];
  /** The same Item IDs in the Entity's record field order (the order of its resolved `fieldRefs`). */
  readonly fieldIds: readonly number[];
  readonly parentIds: readonly number[];
  readonly childIds: readonly number[];
  readonly extendIds: readonly number[];
}

type MutableResolvedView<T> = {-readonly [K in keyof T]:
  K extends "constraint" ? FieldConstraint : K extends "props" ? RuneProps :
    T[K] extends ReadonlyArray<infer Entry> ? Entry[] : T[K]};

/** Caller-owned view data; editing it never changes core definitions or validators. */
export type MutableResolvedStoredFieldRule = MutableResolvedView<ResolvedStoredFieldRule>;
export type MutableResolvedStoredRuneRule = MutableResolvedView<ResolvedStoredRuneRule>;

export interface ResolveStoredRuneSetRulesOptions<FreezeViews extends boolean = boolean> {
  /** Freeze detached Item/Entity views recursively. Defaults to true. */
  freezeViews?: FreezeViews;
}

/**
 * Detached description of effective rules for downstream compilers. Views are frozen by default;
 * false selects caller-owned mutable data. The outer wrapper and its methods remain frozen.
 * (for example a fast-path store). A consumer decides what it supports from this data
 * and validates values through `validator(itemId)`. Rules have no global lifecycle.
 */
export interface ResolvedStoredRuneSetRules<FreezeViews extends boolean = true> {
  /** runetree runtime version that resolved these rules. */

  readonly libraryVersion: string;
  snapshot(): RuneSetJD;
  /** User fields (id > 1). */
  readonly items: FreezeViews extends true ? readonly ResolvedStoredFieldRule[] : MutableResolvedStoredFieldRule[];
  readonly runes: FreezeViews extends true ? readonly ResolvedStoredRuneRule[] : MutableResolvedStoredRuneRule[];
  /** The Item's runtime validator: ordinary-data `input`, then `isValue` (type and constraint check). */
  validator(itemId: number): IFieldValidator | undefined;
}

function freezeDeep<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) {
      freezeDeep(child);
    }
    freeze(value);
  }
  return value;
}

/**
 * Check RuneSet JD shape and limits without building a RuneSet; these are the first checks
 * `resolveStoredRuneSetRules` (and every RuneSet construction) runs. Throws an RuneTreeError.
 */
export function assertStoredRuneSet(input: RuneSetJD): void {
  preflightRuneSet(input);
  assertSchemaIdentity(input, "RuneSet");
  RuneSet[STORAGE_ASSERT](structuredClone(input));
}

/**
 * Resolve the effective rules of a RuneSet. Accepts RuneSet JD (resolved on the
 * fixed built-in semantics, detached from the caller's object) or an existing runtime RuneSet.
 */
export function resolveStoredRuneSetRules(input: RuneSetJD | IRuneSet,
  options: ResolveStoredRuneSetRulesOptions<false> & {freezeViews: false}): ResolvedStoredRuneSetRules<false>;
export function resolveStoredRuneSetRules(input: RuneSetJD | IRuneSet,
  options?: ResolveStoredRuneSetRulesOptions<true>): ResolvedStoredRuneSetRules;
export function resolveStoredRuneSetRules(input: RuneSetJD | IRuneSet,
  options: ResolveStoredRuneSetRulesOptions | undefined): ResolvedStoredRuneSetRules<boolean>;
export function resolveStoredRuneSetRules(input: RuneSetJD | IRuneSet,
  options?: ResolveStoredRuneSetRulesOptions): ResolvedStoredRuneSetRules<boolean> {
  let freezeViews = true;
  if (options !== undefined) {
    if (!options || getPrototypeOf(options) !== Object.prototype || Reflect.ownKeys(options).some((key) => {
      const descriptor = getOwnPropertyDescriptor(options, key);
      return key !== "freezeViews" || !descriptor?.enumerable || !("value" in descriptor) ||
        (descriptor.value !== undefined && typeof descriptor.value !== "boolean");
    })) {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, "options.resolved-rules", undefined, {operation: "resolveStoredRuneSetRules"});
    }
    freezeViews = options.freezeViews !== false;
  }
  let description: RuneSet;
  if (input instanceof RuneSet) {
    if (isFrozen(input)) {
      description = input;
    } else {
      const snapshot = input[STORAGE_SNAPSHOT]();
      assertStoredRuneSet(snapshot);
      description = new StoredRuneSet(snapshot);
      freezeRuneSet(description);
    }
  } else if (input && typeof input === "object" && !isArray(input)) {
    description = new StoredRuneSet(<RuneSetJD>input);
    freezeRuneSet(description);
  } else {
    throw ruleError(RuneTreeErrorCode.INVALID_JD, "resolved-rules.input", undefined, {operation: "resolveStoredRuneSetRules"});
  }
  const byId = new Map<number, IRuneField>();
  // A frozen fixed RuneSet has a stable export, captured lazily on first use.
  let snapshot = isFrozen(description) ? undefined : description[STORAGE_SNAPSHOT]();
  for (const item of description.fields) {
    if (item.id > 1) {
      byId.set(item.id, item);
    }
  }
  const items = [...byId.values()].map((item): ResolvedStoredFieldRule => {
      const rule: {-readonly [K in keyof ResolvedStoredFieldRule]: ResolvedStoredFieldRule[K]} = {id: item.id,
          key: item.key,
          type: item.type,
          required: item.required},
        constraint = exportConstraint(item.constraint);
      if (constraint !== undefined) {
        rule.constraint = constraint;
      }
      return rule;
    }),
    runes = description.runes.filter((rune) => rune.id > 0).map((rune): ResolvedStoredRuneRule => {
      const fieldIds = Object.values(rune.fieldRefs).map((item) => item.id).filter((id) => id > 1);
      return {
        id: rune.id,
        name: rune.name,
        minCount: rune.minCount,
        maxCount: rune.maxCount,
        childKeys: rune.childKeys,
        dataInfo: rune.dataInfo === true,
        props: {...(rune.props ?? {})},
        itemIds: [...fieldIds].sort((a, b) => a - b),
        fieldIds,
        parentIds: [...rune.parentIds],
        childIds: [...(rune.childIds ?? [])],
        extendIds: [...(rune.extendIds ?? [])]
      };
    });
  if (freezeViews) {
    freezeDeep(items);
    freezeDeep(runes);
  }
  return <ResolvedStoredRuneSetRules<boolean>>freeze({

    libraryVersion: VERSION,
    snapshot: () => structuredClone(snapshot ??= description[STORAGE_SNAPSHOT]()),
    items,
    runes,
    validator: (itemId: number) => {
      const field = byId.get(itemId);
      return field && fieldValidator(field, false);
    }
  });
}


export type ResolvedFieldRule = Readonly<{
  id: number;
  key: string;
  type: string;
  required: boolean;
  constraint?: Readonly<FieldConstraint>;
}>;

export type ResolvedRuneRule = Readonly<{
  id: number;
  name: string;
  minCount: number;
  maxCount: number;
  childKeys: ChildKeys;
  dataInfo: boolean;
  props: Readonly<RuneProps>;
  fieldIds: readonly number[];
  fieldOrder: readonly number[];
  parentIds: readonly number[];
  childIds: readonly number[];
  extendIds: readonly number[];
}>;

export type MutableResolvedFieldRule = MutableResolvedView<ResolvedFieldRule>;
export type MutableResolvedRuneRule = Omit<MutableResolvedView<ResolvedRuneRule>, "props"> & {props: RuneProps};
export type ResolveRuneSetRulesOptions<FreezeViews extends boolean = boolean> = ResolveStoredRuneSetRulesOptions<FreezeViews>;

export interface ResolvedRuneSetRules<FreezeViews extends boolean = true> {

  readonly libraryVersion: string;
  snapshot(): RuneSetJD;
  readonly fields: FreezeViews extends true ? readonly ResolvedFieldRule[] : MutableResolvedFieldRule[];
  readonly runes: FreezeViews extends true ? readonly ResolvedRuneRule[] : MutableResolvedRuneRule[];
  validator(fieldId: number): IFieldValidator | undefined;
}

/** Assert a strict portable standalone RuneSet, including metadata and graph validity. */
export function assertRuneSetJD(input: RuneSetJD): void {
  tryCreatePortableRuneSet(input).unwrap();
}

export function resolveRuneSetRules(input: RuneSetJD | IRuneSet,
  options: ResolveRuneSetRulesOptions<false> & {freezeViews: false}): ResolvedRuneSetRules<false>;
export function resolveRuneSetRules(input: RuneSetJD | IRuneSet,
  options?: ResolveRuneSetRulesOptions<true>): ResolvedRuneSetRules;
export function resolveRuneSetRules(input: RuneSetJD | IRuneSet,
  options: ResolveRuneSetRulesOptions | undefined): ResolvedRuneSetRules<boolean>;
export function resolveRuneSetRules(input: RuneSetJD | IRuneSet,
  options?: ResolveRuneSetRulesOptions): ResolvedRuneSetRules<boolean> {
  const checked = input instanceof RuneSet
    ? resultOk(input)
    : tryCreateRuneSet(input);
  if (!checked.ok) {
    throw checked.error;
  }
  const definition = checked.value, rules = resolveStoredRuneSetRules(definition, options),
    snapshot = definition.toRTJ(),
    fields = rules.items.map(({id: id, key: key, type, required, constraint}) => {
      return {
        id, key, type, required, ...(constraint !== undefined && {constraint})
      };
    }),
    runes = rules.runes.map(({id: id, name: name, minCount, maxCount, childKeys, props: props, dataInfo,
      itemIds: fieldIds, fieldIds: fieldOrder, parentIds, childIds, extendIds}) => {
      return {
        id, name, minCount, maxCount, childKeys, props, dataInfo, fieldIds, fieldOrder, parentIds, childIds, extendIds
      };
    });
  if (options?.freezeViews !== false) {
    freezeDeep(fields);
    freezeDeep(runes);
  }
  return <ResolvedRuneSetRules<boolean>>freeze({

    libraryVersion: rules.libraryVersion,
    snapshot: () => structuredClone(snapshot),
    fields,
    runes,
    validator: rules.validator
  });
}
