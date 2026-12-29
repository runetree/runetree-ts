// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {objectEntries} from "../core/aliases.js";
import {cloneJson, isNil, UUID} from "./std-funcs.js";
import type {Info, RuneDataJD, RuneFieldJD, RuneJD, RuneProps} from "../core/interfaces.js";
import {DATAJD_WORDS} from "../core/statics.js";
import {isArrayWithLen, isInfoInput} from "../core/validators.js";
import {assertFieldRequiredRule, assertRuneStructureOptions} from "../core/restrict.js";
import {assertPropertyMap} from "../runeset/rune-set-access.js";


// Metadata initialization: Generate identifier and timestamps once; replay must restore recorded results.
export function createInfoJD(name: string = "", compact: boolean = false): Info {
  const now = Date.now();
  return {
    name,
    uniqId: (!compact) ? UUID.GetNew() : UUID.GetCompact(),
    created: now,
    modified: now
  };
}

/** Create metadata with a nil UUID and fresh timestamps; initInfo replaces the nil identity during initialization. */
export function createStubInfoJD(name: string = "", compact: boolean = false): Info {
  const now = Date.now();
  return {
    name,
    uniqId: UUID.GetEmpty(compact),
    created: now,
    modified: now
  };
}

/** Retain supported primitive properties in a new representation. */
export function normKeyProps(inObj: RuneProps) {
  assertPropertyMap(inObj);
  const rtnJD: RuneProps = {};
  for (const [key, value] of objectEntries(inObj)) {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      rtnJD[key] = value;
    }
  }
  return rtnJD;
}

/** Copy known entity properties, deduplicate ID lists, and omit defaults. */
export function normEntityJD(runeJD: RuneJD): RuneJD {
  assertRuneStructureOptions(runeJD);
  if (runeJD.props !== undefined) {
    assertPropertyMap(runeJD.props);
  }
  const rtnJD: RuneJD = {
    id: runeJD.id,
    name: runeJD.name
  };

  if (isArrayWithLen(runeJD.extendIds)) {
    rtnJD.extendIds = <number[]>[...new Set([...<number[]>runeJD.extendIds])].sort((a, b) => a - b);
  }

  if (isArrayWithLen(runeJD.parentIds)) {
    rtnJD.parentIds = <number[]>[...new Set([...<number[]>runeJD.parentIds])].sort((a, b) => a - b);
  }

  if (isArrayWithLen(runeJD.childIds)) {
    rtnJD.childIds = <number[]>[...new Set([...<number[]>runeJD.childIds])].sort((a, b) => a - b);
  }

  if (isArrayWithLen(runeJD.fields)) {
    rtnJD.fields = <number[]>[...new Set([...<number[]>runeJD.fields])].sort((a, b) => a - b);
  }

  if (runeJD.props) {
    rtnJD.props = normKeyProps(runeJD.props);
  }

  if (typeof runeJD.dataInfo === "boolean" && runeJD.dataInfo) {
    rtnJD.dataInfo = runeJD.dataInfo;
  }

  if (runeJD.minCount) {
    rtnJD.minCount = runeJD.minCount;
  }
  if (runeJD.maxCount) {
    rtnJD.maxCount = runeJD.maxCount;
  }
  if (runeJD.childKeys === "indexed") {
    rtnJD.childKeys = "indexed";
  }
  return rtnJD;
}

/** Copy the declared item representation. */
export function normFieldJD(itemJD: RuneFieldJD): RuneFieldJD {
  assertFieldRequiredRule(itemJD);
  const rtnJD: RuneFieldJD = {
    id: itemJD.id,
    key: itemJD.key,
    type: itemJD.type
  };
  if (itemJD.required) {
    rtnJD.required = true;
  }
  if (itemJD.constraint !== undefined) {
    rtnJD.constraint = cloneJson(itemJD.constraint);
  }

  return rtnJD;
}
/** Copy known metadata properties without generating an identity or timestamps. */
export function copyInfoJD(orgInfo: Info): Info {
  return {
    name: orgInfo.name,
    uniqId: orgInfo.uniqId,
    created: orgInfo.created,
    modified: orgInfo.modified
  };
}


export function isBlankInfo(info: Info, compact: boolean = false) {
  let rtnVal = isInfoInput(info, compact);
  if (rtnVal) {
    rtnVal = (info.uniqId === UUID.GetEmpty(compact));
  }
  return rtnVal;
}

/** Copy identity and populated value fields, excluding metadata and children. */
export function copyFieldsJD(orgData: RuneDataJD): RuneDataJD {
  const nonKeys = DATAJD_WORDS,
    rtnJD: RuneDataJD = {
      rune: orgData.rune,
      stave: orgData.stave,
    };
  for (const [key, value] of objectEntries(orgData)) {
    if (nonKeys.indexOf(key) === -1 && !isNil(value)) {
      rtnJD[key] = cloneJson(value);
    }
  }

  return rtnJD;
}

/** Normalize a detached subtree, including its metadata and children. */
export function normDataJD(orgData: RuneDataJD): RuneDataJD {
  const rtnJD: RuneDataJD = copyFieldsJD(orgData);
  if (orgData.rtInfo) {
    rtnJD.rtInfo = copyInfoJD(orgData.rtInfo);
  }
  if (orgData.branches) {
    for (const child of orgData.branches) {
      if (!rtnJD.branches) {
        rtnJD.branches = [];
      }
      rtnJD.branches.push(normDataJD(child));
    }
  }

  return rtnJD;
}

