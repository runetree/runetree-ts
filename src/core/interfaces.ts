// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import type {MakeOptional} from "./internal.js";
import {RuneTreeError} from "../util/error.js";
import type {ChildKeys} from "./statics.js";
import type {FieldConstraint} from "./constraints.js";

export type JDValue = JDPrimitive | JDRecord | JDArray;
export type UnknownStringRecord = Record<string, unknown>;

export interface JDRecord {
  [key: string]: JDValue | undefined;
}
export type JDArray = JDValue[] | readonly JDValue[];
export type JDPrimitive = string | boolean | number;

export interface ResultOk<Value> {
  readonly ok: true;
  readonly value: Value;
  readonly error?: never;
  unwrap(): Value;
}

export interface ResultError<Failure> {
  readonly ok: false;
  readonly error: Failure;
  readonly value?: never;
  unwrap(): never;
}

export type Result<Value, Failure = RuneTreeError> =
    | ResultOk<Value>
    | ResultError<Failure>;

export declare type ArrayFlatType = number[] | string[] | boolean[];
export type RuneProps = Record<string, JDPrimitive>;

// Support interfaces

export type NumKeyStore<Type> = Record<number | string, Type>;

export type GenKeyStore<Type> = Record<string, Type>;

// Standard Function signatures available outside of library; this list may grow
export declare type FuncStrNumVoid = (input: string, num?: number) => void;

export declare type FuncValueInput = (inputVal: JDValue | undefined) => JDValue | undefined;
export declare type FuncJsonValueValidator = (value: JDValue) => boolean;
export declare type FuncVoid = () => void;
export declare type FuncBoolean = () => boolean;
export declare type FuncResult<T> = () => Result<T>;

export interface Info extends JDRecord {
  name: string;
  uniqId: string;
  created: number;
  modified: number;
}

// Core Archetype and Field Identifiers
export interface IdentifiableRune {
  id: number;
  name: string;
}

export interface IdentifiableField {
  id: number;
  key: string;
}

export type DataKeyValue = JDValue | undefined;

export type RuneDataJDValues = Info | RuneDataJD[] | DataKeyValue;
export interface RuneDataJD extends JDRecord {
  stave: string;
  rune: number;
  rtInfo?: Info;
  branches?: RuneDataJD[];
  [dataKey: string]: RuneDataJDValues;
}

export declare type RuneDataPatchJD = MakeOptional<RuneDataJD, "stave" | "rune">;

export interface RuneFieldJD extends JDRecord, IdentifiableField {
  type: string;
  required?: boolean;
  constraint?: FieldConstraint | undefined;
}

export interface RuneJD extends JDRecord, IdentifiableRune {
  dataInfo?: boolean;
  fields?: number[];
  extendIds?: number[];
  parentIds?: number[];
  childIds?: number[];
  /** Inclusive minimum occurrences per eligible parent; defaults to 0. */
  minCount?: number;
  /** Inclusive maximum, with 0 meaning unlimited; defaults to 0. */
  maxCount?: number;
  childKeys?: ChildKeys;
  props?: RuneProps;
}

/** Fixed type/constraint validation; input checks ordinary data and never converts it. */
export interface IFieldValidator {
  readonly type: string;
  readonly input: FuncValueInput;
  readonly isValue: FuncJsonValueValidator;
}

export interface RuneSetJD extends JDRecord {

  $id: string;
  rtInfo: Info;
  fields: RuneFieldJD[];
  runes: RuneJD[];
  version?: number;
  lang?: string;
}

/** Standalone RuneSet input accepted by RuneTree; normalized to raw JD. */
export type RuneSetInputJD = RuneSetJD;

export interface RuneTreeJD extends JDRecord {

  $id: string // json schema id
  runeSet: RuneSetJD;
  rtInfo: Info;
  lang?: string;
  data?: RuneDataJD[];
}


export interface WalkContext {
  readonly depth: number;
  readonly parent: unknown | null;
  skip(): void;
}

export interface RuneDataInput extends JDRecord {
  stave: string;
  rune: number | string;
  branches?: RuneDataInput[];
  rtInfo?: Info;
}

export interface RuneInput extends JDRecord {
  id?: number;
  name?: string;
  /** Inclusive minimum occurrences per eligible parent; defaults to 0. */
  minCount?: number;
  /** Inclusive maximum, with 0 meaning unlimited; defaults to 0. */
  maxCount?: number;
  childKeys?: ChildKeys;
  fields?: Array<number | string>;
  parents?: Array<number | string>;
  parentIds?: Array<number | string>;
  branches?: Array<number | string>;
  childIds?: Array<number | string>;
  extends?: Array<number | string>;
  extendIds?: Array<number | string>;
  props?: RuneProps;
  dataInfo?: boolean;
}

export interface RuneFieldInput extends JDRecord {
  id?: number;
  key?: string;
  name?: string;
  type: string;
  required?: boolean;
  constraint?: FieldConstraint;
}

/** Construction-time RuneSet. Symbolic definitions receive numeric slots on export. */
export interface RuneSetInput extends JDRecord {

  $id?: string;
  rtInfo: Partial<Info>;
  fields: RuneFieldInput[];
  runes: RuneInput[];
  version?: number;
  lang?: string;
}

/** Construction-time RuneTree. A portable snapshot uses RuneTreeJD. */
export interface RuneTreeInput extends JDRecord {

  $id?: string;
  rtInfo: Partial<Info>;
  runeSet: RuneSetInput;
  data?: RuneDataInput[];
  lang?: string;
}

export interface RuneDataPatch extends JDRecord {
  stave?: string;
  rune?: number;
}
