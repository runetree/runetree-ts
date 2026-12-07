// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import type {Result, RuneDataJD, RuneFieldJD, RuneJD, RuneSetJD, RuneTreeJD,} from "../core/interfaces.js";
import type {IRune, IRuneData, IRuneField, IRuneSet, IRuneTree} from "../classes/class-interfaces.js";
import type {RuneTree} from "../classes/runetree.js";
import type {Rune} from "../classes/rune.js";
import type {RuneData} from "../classes/data.js";
import type {RuneField} from "../classes/rune-field.js";


export type RuneClassName = "RuneTree" | "RuneSet" | "RuneData" | "RuneField" | "Rune";

export interface IRuneStructure {
  dataByPath: (document: IRuneTree, dataPath: string) => Result<IRuneData | IRuneData[]>;
  isStruct: (rune: IRune, record: RuneDataJD, parentRef: RuneDataJD | undefined) => boolean;
  assertStruct: (rune: IRune, record: RuneDataJD, parentRef: RuneDataJD | undefined) => boolean;
  validateStruct: (rune: IRune, record: RuneDataJD, parentRef: RuneDataJD | undefined) => Result<boolean>;
  isData: (rune: IRune, record: RuneDataJD) => boolean;
  assertData: (rune: IRune, record: RuneDataJD) => boolean;
  validateData: (rune: IRune, record: RuneDataJD) => Result<boolean>;
}

export type RuneJDTypes = RuneTreeJD | RuneSetJD | RuneFieldJD | RuneJD | RuneDataJD;

export type RuneTreeClasses = RuneData | Rune | RuneTree | RuneField;
export type RuneTreeInterfaces = IRuneTree | IRuneSet | IRuneField | IRune | IRuneData;
export type AllRuneTreeTypes = RuneJDTypes | RuneTreeInterfaces | RuneTreeClasses;
