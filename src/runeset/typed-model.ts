// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze, hasOwn, isFrozen} from "../core/aliases.js";
/*
  Typed RuneSets: compile-time field and record types inferred from a literal RuneSet.

  typedRuneSet(jd) validates a RuneSet written as a literal, returns a frozen copy, and
  brands it with an inferred model. Documents created from it, or loaded with {expect: it}, are
  typed views of the ordinary runtime objects. Every edit is still validated at runtime: the types
  are a convenience for application code, never a trust boundary.

  Inference follows the runtime rules:
  - Fields come from a Rune's fields plus those inherited through extendIds.
  - Fields with are required === true; all others are optional.
  - A child Rune is allowed under a parent when the parent lists it in childIds AND the child
    lists the parent in parentIds. Entities without parentIds (or with an empty list) are roots.
  - Field types must be canonical RuneFieldType names; aliases are not inferred.
*/

import type {Info, JDPrimitive, JDValue, Result, RuneSetJD} from "../core/interfaces.js";
import {assertSchemaIdentity} from "../io/schema-identity.js";
import {RUNE_SET_SCHEMA, type RuneFieldType, type ChildKeys} from "../core/statics.js";
import type {IRuneData, IRuneTree} from "../classes/class-interfaces.js";
import type {FieldConstraint, FieldConstraintKeyword} from "../core/constraints.js";
import {tryCreateRuneSet, tryCreateStoredRuneSet} from "../classes/rune-set.js";
import {cloneJsonExact} from "../util/verify.js";
import {createValidError} from "../util/error.js";

// ---------------------------------------------------------------------------------------------
// Stored value types

/** TypeScript type of each built-in Item type's stored value. */
export interface RuneFieldTypeMap {
  "stave": string;
  "rune": number;
  "numb": number;
  "bool": boolean;
  "str": string;
  "date": string;
  "uuid": string;
  "uuid-v7": string;
  "base64url": string;
  "hex": string;
  "timestamp-ms": number;
  "int32": number;
  "uint32": number;
  "safe-int": number;
  "enum-int": number;
  "vec2": [number, number];
  "vec3": [number, number, number];
  "vec4": [number, number, number, number];
  "ary-bool": boolean[];
  "ary-num": number[];
  "ary-str": string[];
  "ary-safe-int": number[];
  "obj-bool": Record<string, boolean>;
  "obj-num": Record<string, number>;
  "obj-str": Record<string, string>;
  "obj-safe-int": Record<string, number>;
}

// Compile-time guard: the map and RuneFieldType must list exactly the same names.
type AssertTrue<T extends true> = T;
export type RuneFieldTypeMapIsComplete = AssertTrue<
  [Exclude<RuneFieldType, keyof RuneFieldTypeMap>] extends [never]
    ? [Exclude<keyof RuneFieldTypeMap, RuneFieldType>] extends [never] ? true : false
    : false>;

type ValueOf<T> = T extends keyof RuneFieldTypeMap ? RuneFieldTypeMap[T] : JDValue;

// ---------------------------------------------------------------------------------------------
// Literal RuneSet input (readonly so `const` inference keeps literal ids and keys)

export type RuneConstraintLiteral = {
  readonly [K in FieldConstraintKeyword]?: K extends "enum" ? readonly JDPrimitive[] : FieldConstraint[K];
};

export interface RuneFieldLiteral {
  readonly id: number;
  readonly key: string;
  readonly type: RuneFieldType;
  readonly required?: boolean;
  readonly constraint?: RuneConstraintLiteral;
}

export interface RuneLiteral {
  readonly id: number;
  readonly name: string;
  readonly fields?: readonly number[];
  readonly extendIds?: readonly number[];
  readonly parentIds?: readonly number[];
  readonly childIds?: readonly number[];
  readonly minCount?: number;
  readonly maxCount?: number;
  readonly childKeys?: ChildKeys;
  readonly dataInfo?: boolean;
  readonly props?: Readonly<Record<string, JDPrimitive>>;
}

export interface RuneSetLiteral {

  readonly $id?: string;
  readonly rtInfo: Readonly<Info>;
  readonly fields: readonly RuneFieldLiteral[];
  readonly runes: readonly RuneLiteral[];
  readonly lang?: string;
  readonly version?: number;
}

// ---------------------------------------------------------------------------------------------
// Resolved model

export interface RuneModelEntry {
  readonly id: number;
  readonly fields: Readonly<Record<string, unknown>>;
  readonly branches: string;
  readonly root: boolean;
  readonly minCount?: number;
  readonly maxCount?: number;
  readonly childKeys?: ChildKeys;
}

/** The compile-time view of a RuneSet: Rune keys mapped to their ids, fields and branches. */
export interface RuneModel {
  readonly runes: Readonly<Record<string, RuneModelEntry>>;
}

type Simplify<T> = {[K in keyof T]: T[K]} & {};
type KeyOf<T> = T extends {readonly key: infer K extends string} ? K
  : T extends {readonly name: infer N extends string} ? N : never;
type TypeOf<T> = T extends {readonly type: infer V} ? V : never;
type IsRequired<I> = I extends {readonly required: true} ? true : false;

type GraphOf<D extends RuneSetLiteral> = D["runes"][number];
type ItemsOf<D extends RuneSetLiteral> = D["fields"][number];
type EntityById<D extends RuneSetLiteral, Id> = Extract<GraphOf<D>, {readonly id: Id}>;

type OwnItemIds<E> = E extends {readonly fields: ReadonlyArray<infer N>} ? N : never;
type BaseIds<E> = E extends {readonly extendIds: ReadonlyArray<infer B>} ? B : never;
// Depth matches RUNESET_MAX_INHERITANCE_DEPTH (8); deeper chains are rejected at runtime.
type ItemIdsOf<D extends RuneSetLiteral, E, Depth extends readonly unknown[] = []> =
  Depth["length"] extends 9 ? never
    : E extends unknown ? OwnItemIds<E> | ItemIdsOf<D, EntityById<D, BaseIds<E>>, [...Depth, unknown]> : never;

type FieldsFrom<I> = Simplify<
  {[P in I as IsRequired<P> extends true ? KeyOf<P> : never]: ValueOf<TypeOf<P>>} &
  {[P in I as IsRequired<P> extends true ? never : KeyOf<P>]?: ValueOf<TypeOf<P>>}>;

type ParentIdsOf<E> = E extends {readonly parentIds: readonly []} ? 0
  : E extends {readonly parentIds: ReadonlyArray<infer P>} ? P : 0;
type ChildIdsOf<E> = E extends {readonly childIds: ReadonlyArray<infer C>} ? C : never;
type AllowedChild<C, ParentId> = C extends unknown ? (ParentId extends ParentIdsOf<C> ? C : never) : never;
type ChildKeysOf<D extends RuneSetLiteral, E extends RuneLiteral> =
  KeyOf<AllowedChild<EntityById<D, ChildIdsOf<E>>, E["id"]>>;

/** Infer the model of a literal RuneSet. */
export interface RuneModelOf<D extends RuneSetLiteral> {
  readonly runes: {
    readonly [E in GraphOf<D> as KeyOf<E>]: {
      readonly id: E["id"];
      readonly minCount: E extends {readonly minCount: infer N extends number} ? N : 0;
      readonly maxCount: E extends {readonly maxCount: infer N extends number} ? N : 0;
      readonly childKeys: E extends {readonly childKeys: "indexed"} ? "indexed" : "named";
      readonly fields: FieldsFrom<Extract<ItemsOf<D>, {readonly id: ItemIdsOf<D, E>}>>;
      readonly branches: ChildKeysOf<D, E>;
      readonly root: 0 extends ParentIdsOf<E> ? true : false;
    }
  };
}

declare const runeModelBrand: unique symbol;

/** A validated, frozen RuneSet carrying its inferred model (compile time only). */
export type TypedRuneSet<M extends RuneModel> = RuneSetJD & {readonly [runeModelBrand]: M};

/** Model carried by a TypedRuneSet. */
export type ModelOfRuneSet<T> = T extends TypedRuneSet<infer M> ? M : never;

// ---------------------------------------------------------------------------------------------
// Model helpers

export type RuneKey<M extends RuneModel> = keyof M["runes"] & string;
export type RuneId<M extends RuneModel, E extends RuneKey<M>> = M["runes"][E]["id"];
export type RuneFields<M extends RuneModel, E extends RuneKey<M>> = M["runes"][E]["fields"];
export type BranchRuneKey<M extends RuneModel, E extends RuneKey<M>> =
  M["runes"][E]["branches"] & RuneKey<M>;
export type RootRuneKey<M extends RuneModel> =
  {[E in RuneKey<M>]: M["runes"][E]["root"] extends true ? E : never}[RuneKey<M>];

/** Field keys shared by every Rune in E (all of E's fields once narrowed to one Rune). */
export type RuneFieldKey<M extends RuneModel, E extends RuneKey<M>> = keyof RuneFields<M, E> & string;

type IsOptionalIn<F, K extends PropertyKey> =
  F extends unknown ? (K extends keyof F ? (Pick<F, K> extends Required<Pick<F, K>> ? never : true) : never) : never;
type DefinedValue<F, K extends PropertyKey> =
  F extends unknown ? (K extends keyof F ? Exclude<F[K], undefined> : never) : never;

/** Value returned by getKey: optional fields may be undefined. */
export type RuneFieldRead<M extends RuneModel, E extends RuneKey<M>, K extends PropertyKey> =
  DefinedValue<RuneFields<M, E>, K> | (true extends IsOptionalIn<RuneFields<M, E>, K> ? undefined : never);
/** Value accepted by setKey: undefined (deletion) only for optional fields. */
export type RuneFieldWrite<M extends RuneModel, E extends RuneKey<M>, K extends PropertyKey> =
  (E extends unknown ? (value: RuneFieldRead<M, E, K>) => void : never) extends
  (value: infer V) => void ? V : never;
/** Field keys that may be removed with deleteKey. */
export type OptionalRuneFieldKey<M extends RuneModel, E extends RuneKey<M>> =
  {[K in RuneFieldKey<M, E>]: undefined extends RuneFieldWrite<M, E, K> ? K : never}[RuneFieldKey<M, E>];

/** A new record for Rune E (a discriminated union by rune when E is a union). */
export type RuneRecordInput<M extends RuneModel, E extends RuneKey<M>> = E extends RuneKey<M>
  ? {
    readonly rune: RuneId<M, E>;
    readonly stave: string;
    readonly rtInfo?: Info;
    readonly branches?: ReadonlyArray<RuneRecordInput<M, BranchRuneKey<M, E>>>;
  } & RuneFields<M, E>
  : never;

/** A patch identifying a child by rune and stave. */
export type RuneRecordPatch<M extends RuneModel, E extends RuneKey<M>> = E extends RuneKey<M>
  ? {readonly rune: RuneId<M, E>; readonly stave: string} & Partial<RuneFields<M, E>>
  : never;

/** A record snapshot (node.data) or export (node[STORAGE_SNAPSHOT]()). */
export type RuneRecordData<M extends RuneModel, E extends RuneKey<M>> = E extends RuneKey<M>
  ? {
    rune: RuneId<M, E>;
    stave: string;
    rtInfo?: Info;
    branches?: Array<RuneRecordData<M, BranchRuneKey<M, E>>>;
  } & RuneFields<M, E>
  : never;

// ---------------------------------------------------------------------------------------------
// Typed views of the runtime classes

type DataOverrides = "runeId" | "data" | "branches" | "parent" | "getKey" | "setKey" | "deleteKey"
  | "updateKeys" | "getBranch" | "addBranch" | "updateBranch" | "deleteBranch" | "isRune" | "toRTJ";

/** Typed view of an RuneData node whose Rune is one of E. Narrow unions with isRune(). */
export interface TypedRuneData<M extends RuneModel, E extends RuneKey<M> = RuneKey<M>>
  extends Omit<IRuneData, DataOverrides> {
  readonly runeId: RuneId<M, E>;
  readonly data: RuneRecordData<M, E>;
  readonly parent: TypedRuneData<M> | null;
  readonly branches: Array<TypedRuneData<M, BranchRuneKey<M, E>>>;
  getKey<K extends RuneFieldKey<M, E>>(dataKey: K): Result<RuneFieldRead<M, E, K>>;
  setKey<K extends RuneFieldKey<M, E>>(dataKey: K, value: RuneFieldWrite<M, E, K>): Result<boolean>;
  deleteKey(dataKey: OptionalRuneFieldKey<M, E>): Result<boolean>;
  updateKeys(patch: {[K in RuneFieldKey<M, E>]?: RuneFieldWrite<M, E, K>}, overwrite?: boolean): Result<boolean>;
  getBranch(childRef: string | number): Result<TypedRuneData<M, BranchRuneKey<M, E>>>;
  addBranch(record: RuneRecordInput<M, BranchRuneKey<M, E>>): Result<boolean>;
  updateBranch(record: RuneRecordPatch<M, BranchRuneKey<M, E>>, overwrite?: boolean): Result<boolean>;
  deleteBranch(childRef: string): Result<TypedRuneData<M, BranchRuneKey<M, E>>>;
  isRune<T extends RuneKey<M>>(runeKey: T): this is TypedRuneData<M, T>;
  toRTJ(withBranches?: boolean): RuneRecordData<M, E>;
}

type DocumentOverrides = "data" | "getBranch" | "addData" | "updateBranch" | "deleteBranch";

/** Root path accepted by document-level addData. */
export type RootRunePath = "." | "/";

/** Typed view of an RuneTree created from, or checked against, a TypedRuneSet. */
export interface TypedRuneTree<M extends RuneModel> extends Omit<IRuneTree, DocumentOverrides> {
  readonly data: Array<TypedRuneData<M, RootRuneKey<M>>>;
  getBranch(dataPath: string): Result<TypedRuneData<M> | Array<TypedRuneData<M, RootRuneKey<M>>>>;
  /** A root path accepts root Entities only; other paths accept any Rune (checked at runtime). */
  addData<P extends string>(dataPath: P,
    record: RuneRecordInput<M, P extends RootRunePath ? RootRuneKey<M> : RuneKey<M>>): Result<boolean>;
  updateBranch(dataPath: string, record: RuneRecordPatch<M, RuneKey<M>>, overwrite?: boolean): Result<boolean>;
  deleteBranch(dataPath: string): Result<TypedRuneData<M>>;
}

export type RuneOf<M extends RuneModel, E extends RuneKey<M>> = RuneFields<M, E>;
export type FieldOf<M extends RuneModel, E extends RuneKey<M>, K extends RuneFieldKey<M, E>> = RuneFieldRead<M, E, K>;

// ---------------------------------------------------------------------------------------------
// Runtime

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !isFrozen(value)) {
    for (const key of Reflect.ownKeys(value)) {
      deepFreeze((<Record<PropertyKey, unknown>>value)[key]);
    }
    freeze(value);
  }
  return value;
}

/**
 * Validate a literal RuneSet and return a frozen copy branded with its inferred model.
 * Write the RuneSet inline (or `as const`) so ids, keys and types stay literal.
 * Throws RuneTreeError when the RuneSet is invalid, like the RuneTree constructor.
 */
export function typedStoredRuneSet(description: unknown): RuneSetJD {
  const copy = cloneJsonExact(<RuneSetJD><unknown>description, "RuneSetJD");
  if (hasOwn(copy, "$id") && copy.$id !== RUNE_SET_SCHEMA) {
    throw createValidError("runeset.schema.unknown", {schema: copy.$id}, "typedRuneSet");
  }
  assertSchemaIdentity(copy, "RuneSet", hasOwn(copy, "$id"));
  copy.$id = RUNE_SET_SCHEMA;
  const checked = tryCreateStoredRuneSet(copy);
  if (!checked.ok) {
    throw checked.error;
  }
  return deepFreeze(copy);
}


/** Validate and freeze a RuneSet literal while preserving its inferred Rune and field types. */
export function typedRuneSet<const D extends RuneSetLiteral>(input: D): TypedRuneSet<RuneModelOf<D>> {
  const copy = cloneJsonExact(<RuneSetJD><unknown>input, "RuneSetJD");
  if (copy.$id !== undefined && copy.$id !== RUNE_SET_SCHEMA) {
    throw createValidError("runeset.schema.unknown", undefined, "typedRuneSet");
  }
  const checked = tryCreateRuneSet(copy);
  if (!checked.ok) {
    throw checked.error;
  }
  return <TypedRuneSet<RuneModelOf<D>>>deepFreeze(checked.value.toRTJ());
}
