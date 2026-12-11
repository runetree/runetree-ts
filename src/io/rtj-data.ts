// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {hasOwn, isArray} from "../core/aliases.js";
import type {IRuneSet} from "../classes/class-interfaces.js";
import type {RuneDataJD} from "../core/interfaces.js";
import {hasOwnInputKeys} from "../core/internal.js";
import {createValidError, RuneTreeErrorCode, ruleError} from "../util/error.js";

/** Check canonical record keys after descriptor and depth preflight. */
export function assertRTData(input: unknown): void {
  if (!hasOwnInputKeys(input, "stave", "rune")) {
    throw createValidError("record.identity.missing", undefined, "RuneData");
  }
  const record = <RuneDataJD>input;
  if (hasOwn(record, "branches")) {
    if (!isArray(record.branches)) {
      throw createValidError("record.branches.array", undefined, "RuneData");
    }
    for (const branch of record.branches) {
      assertRTData(branch);
    }
  }
}

/** Convert a detached checkpoint record for a RuneTree subclass factory. */
export function dataToRTJD(data: RuneDataJD): RuneDataJD {
  const {stave, rune, rtInfo, branches, ...fields} = data;
  return {
    ...fields,
    stave: stave,
    rune: rune,
    ...(hasOwn(data, "rtInfo") ? {rtInfo: rtInfo} : {}),
    ...(branches && {branches: branches.map(dataToRTJD)})
  };
}

export function normalizeDataInput(input: unknown): RuneDataJD {
  return <RuneDataJD>input;
}

export function resolveSymbolicRuneInput(runeSet: IRuneSet, dataJD: RuneDataJD, ownerName: string = runeSet.name): RuneDataJD {
  const rawId = (<Record<string, unknown>>dataJD)["rune"];
  if (typeof rawId === "string") {
    const rune = runeSet.getRune(rawId);
    if (!rune) {
      throw ruleError(RuneTreeErrorCode.MISSING_REFERENCE, "rune.unknown", {rune: rawId, runeset: ownerName},
        {jdType: "RuneTree", operation: "addChild"});
    }
    (<Record<string, unknown>>dataJD)["rune"] = rune.id;
  }
  if (dataJD.branches && isArray(dataJD.branches)) {
    for (const child of dataJD.branches) {
      resolveSymbolicRuneInput(runeSet, child, ownerName);
    }
  }
  return dataJD;
}
