// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {isArray} from "./aliases.js";
import type {RuneDataJD} from "./interfaces.js";
import {assertCoreSD, assertDataKeys} from "./restrict.js";
import {isInfoInput} from "./validators.js";
import {isNodeStave} from "./field-types.js";
import {hasUniqKeys} from "../util/verify.js";
import {isObjectOrFunction} from "../util/std-funcs.js";
import {createValidError, ruleMessage} from "../util/error.js";

function assertRecordInfo(inData: RuneDataJD): void {
  const info = inData.rtInfo;
  if (info !== undefined && !isInfoInput(info, true)) {
    // Compact metadata names must be valid record staves; name that problem when it is the only one.
    if (info && typeof info.name === "string" && !isNodeStave(info.name) && isInfoInput({...info, name: inData.stave}, true)) {
      throw createValidError("record.info.name", {name: info.name}, "RuneData");
    }
    throw new Error(ruleMessage("record.info.invalid", {stave: inData.stave}));
  } else if (info && info.name !== inData.stave) {
    throw createValidError("record.info.stave-mismatch", undefined, "RuneData");
  }
}

/**
 * A record's own identity and metadata rules, shared by record construction (assertDataJD) and
 * IRune.validateData: `stave` is a record stave and `rune` a structural id; when present, `rtInfo` is compact
 * Info whose name is the record's stave (absence is not checked here).
 */
export function assertRecordOwnData(inData: RuneDataJD): void {
  assertCoreSD(inData, "RuneData");
  assertRecordInfo(inData);
}

/** Shape checks for RuneDataJD input (RuneData[STORAGE_ASSERT]): identity, rtInfo, branches, and field keys. */
export function assertDataJD(inData: RuneDataJD) {
  if (!isObjectOrFunction(inData)) {
    throw createValidError("record.shape", undefined, "RuneData");
  }
  assertRecordOwnData(inData);

  if (inData.branches) {
    if (isArray(inData.branches)) {
      if (inData.branches.length > 1 && !hasUniqKeys(inData.branches, true)) {
        throw createValidError("record.children.duplicate", {stave: inData.stave}, "RuneData");
      } else {
        for (const subDataJD of inData.branches) {
          assertDataJD(subDataJD);
        }
      }
    } else {
      throw createValidError("record.branches.array", undefined, "RuneData." + inData.stave);
    }
  }

  if (!assertDataKeys(inData)) {
    throw createValidError("record.keys.validate", undefined, "RuneData." + inData.stave);
  }
}
