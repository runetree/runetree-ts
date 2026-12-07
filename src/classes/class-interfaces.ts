// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {INTERNAL_CHILDREN, STORAGE_SNAPSHOT} from "../core/internal.js";
import type {
  GenKeyStore,
  Info,
  JDValue,
  NumKeyStore,
  Result,
  RuneDataInput,
  RuneDataJD,
  RuneDataPatch,
  RuneFieldJD,
  RuneJD,
  RuneProps,
  RuneSetJD,
  RuneTreeJD,
  WalkContext
} from "../core/interfaces.js";
import type {RuneTreeDraft} from "../tree/draft.js";

import type {ChildKeys} from "../core/statics.js";
import type {FieldConstraint} from "../core/constraints.js";

export declare interface IRuneField {
  readonly id: number;
  readonly key: string;
  readonly type: string;
  readonly required: boolean;
  readonly constraint?: FieldConstraint | undefined;
  readonly runeSet: IRuneSet | undefined;
  [STORAGE_SNAPSHOT]: () => RuneFieldJD;
  toRTJ: () => RuneFieldJD;
}

export declare interface IRune {
  readonly id: number;
  readonly name: string;
  readonly minCount: number;
  readonly maxCount: number;
  readonly childKeys: ChildKeys;
  readonly fields: number[];
  readonly props: RuneProps | undefined;
  readonly parentIds: number[];
  readonly extendIds: number[] | undefined;
  readonly childIds: number[] | undefined;
  readonly dataInfo: boolean | undefined;
  readonly branchRefs: NumKeyStore<IRune>;
  readonly fieldRefs: GenKeyStore<IRuneField>;
  readonly runeSet: IRuneSet;
  isStruct: (data: RuneDataJD, parent?: RuneDataJD) => boolean;
  assertStruct: (data: RuneDataJD, parent?: RuneDataJD) => boolean;
  validateStruct: (data: RuneDataJD, parent?: RuneDataJD) => Result<boolean>;
  isData: (data: RuneDataJD) => boolean;
  assertData: (data: RuneDataJD) => boolean;
  validateData: (data: RuneDataJD) => Result<boolean>;
  [STORAGE_SNAPSHOT]:() => RuneJD;
  toRTJ: () => RuneJD;
}

export declare interface IRuneData {
  subscribe(listener: () => void, options?: {children?: boolean}): () => void;
  readonly stave: string;
  readonly rune: string;
  readonly runeId: number;
  readonly branches: IRuneData[];
  readonly rtInfo: Info | undefined;
  readonly parent: IRuneData | null;
  readonly root: IRuneData;
  readonly isRoot: boolean;
  readonly isLeaf: boolean;
  ancestors: () => IterableIterator<IRuneData>;
  siblings: (includeSelf?: boolean) => IRuneData[];
  isRune: (rune: number | string) => boolean;
  walk: (visitor: (node: IRuneData, context: WalkContext) => void | false, order?: "pre" | "post") => void;
  filter: (predicate: (node: IRuneData) => boolean) => IRuneData[];
  find: (predicate: (node: IRuneData) => boolean) => IRuneData | undefined;
  findAll: (rune: number | string) => IRuneData[];
  remove: (childRef: string) => Result<IRuneData>;
  readonly index: number;
  readonly data: RuneDataJD;
  readonly [INTERNAL_CHILDREN]: IRuneData[] | undefined;
  readonly hasBranches: boolean;
  readonly depth: number;
  readonly path: string;
  readonly runeDefinition: IRune;
  // Unknown keys fail; declared optional keys may successfully return undefined.
  getKey: (dataKey: string) => Result<JDValue | undefined>;
  // Success value indicates whether a stored property was removed.
  deleteKey: (dataKey: string) => Result<boolean>;
  // Success value indicates an assignment/removal was applied (not value inequality).
  setKey: (dataKey: string, value: JDValue | undefined) => Result<boolean>;
  updateKeys: (inDataJD: RuneDataPatch, overwrite?: boolean) => Result<boolean>;
  // Numbers identify child indexes; missing children return MISSING_REFERENCE.
  getBranch: (childRef: string | number) => Result<IRuneData>;
  addBranch: (dataJD: RuneDataInput) => Result<boolean>;
  updateBranch: (dataJD: RuneDataPatch, overwrite?: boolean) => Result<boolean>;
  deleteBranch: (childRef: string) => Result<IRuneData>;
  getBranchStaves: () => string[];
  [STORAGE_SNAPSHOT]: (withBranches?: boolean) => RuneDataJD;
  toRTJ: (withBranches?: boolean) => RuneDataJD;
}

export declare interface IRuneSet {
  readonly name: string;
  readonly runes: IRune[];
  readonly fields: IRuneField[];
  readonly rtInfo: Info;
  readonly version: number;
  readonly lang: string;
  getRune: (entKeyNum: number | string) => IRune | undefined
  getRuneRefs: (entArray: number[] | string[]) => IRune[]
  getFieldsByRune: (entKeyNum: string | number) => IRuneField[];
  getField: (itemKeyNum: number | string) => IRuneField | undefined
  getFieldRefs: (itemArray: number[] | string[]) => IRuneField[];
  [STORAGE_SNAPSHOT]: () => RuneSetJD;
  toRTJ: () => RuneSetJD;
  resolveRuneProps: (rune: IRune) => RuneProps;
}

export declare interface IRuneTree {
  setObservationErrorHandler(handler?: (cause: unknown) => void): void;
  subscribe(listener: (batch: import("../tree/observation.js").RuneTreeCommitBatch) => void): () => void;
  readonly lang: string;
  readonly data: IRuneData[];
  readonly runeSet: IRuneSet;
  readonly rtInfo: Info;
  /** Paths require a leading dot or slash; either alone returns the root data array. */
  getBranch: (dataPath: string) => Result<IRuneData | IRuneData[]>;
  addData: (dataPath: string, dataJD: RuneDataInput) => Result<boolean>;
  updateBranch: (dataPath: string, dataJD: RuneDataPatch, overwrite?: boolean) => Result<boolean>;
  deleteBranch: (dataPath: string) => Result<IRuneData>;
  renameBranch: (dataPath: string, newKey: string) => Result<boolean>;
  /** Index is the final position after source removal; omitted means append. Root parent path is "." or "/". */
  moveBranch: (dataPath: string, parentPath: string, index?: number) => Result<boolean>;
  reorderBranch: (dataPath: string, index: number) => Result<boolean>;
  setNameLang: (name: string, lang?: string) => Result<boolean>;
  getRootKeys: () => string[];
  manage: <T>(scopeFn: (draft: RuneTreeDraft) => T) => Result<T>;
  walk: (visitor: (node: IRuneData, context: WalkContext) => void | false, order?: "pre" | "post") => void;
  filter: (predicate: (node: IRuneData) => boolean) => IRuneData[];
  find: (predicate: (node: IRuneData) => boolean) => IRuneData | undefined;
  findAll: (rune: number | string) => IRuneData[];
  [STORAGE_SNAPSHOT]: () => RuneTreeJD;
  toRTJ: () => RuneTreeJD;
}


interface StoredRuneValidation {
  isStruct(data: RuneDataJD, parent?: RuneDataJD): boolean;
  assertStruct(data: RuneDataJD, parent?: RuneDataJD): boolean;
  isData(data: RuneDataJD): boolean;
  assertData(data: RuneDataJD): boolean;
}

/** The core supplies validated checkpoint records to the same runtime validators. */
export function asStoredRuneValidator(rune: IRune): StoredRuneValidation {
  return <StoredRuneValidation><unknown>rune;
}
