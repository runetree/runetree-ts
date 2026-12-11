// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import type {RuneData} from "../classes/data.js";
import type {RuneTree} from "../classes/runetree.js";
import type {IRuneSet} from "../classes/class-interfaces.js";
import type {RuneDataJD, RuneTreeJD} from "../core/interfaces.js";
import {ROOT_RUNE_NAME} from "../core/statics.js";
import {assertDataJD} from "../core/data-definition.js";
import {incrementalStructure} from "./structure.js";
import {nativeStructuralViews} from "./structural-trust.js";
import {isSharedRuneSet, unchangedRuneSet} from "../runeset/rune-set-access.js";

/** Validate a native structural candidate without allocating a replacement document or record objects.
 * All records still receive shape, metadata, structure and field checks. Custom behavior and failures
 * return to the constructor-based path, retaining its callback dispatch, error ordering and causes.
 */
export function validateNativeStructuralTarget(tree: RuneTree, live: readonly RuneData[], target: RuneTreeJD,
  runeSet: IRuneSet, assertEnvelope: (document: RuneTreeJD) => void): boolean {
  const root = runeSet.runes[0], checker = incrementalStructure(root);
  if (!root || !checker || !isSharedRuneSet(runeSet) || !unchangedRuneSet(runeSet)
      || !nativeStructuralViews(tree, live, checker)) {
    return false;
  }
  try {
    assertEnvelope(target);
    const records = target.data ?? [];
    checker.assertStagedStructure(root, {rune: 0, stave: ROOT_RUNE_NAME, branches: records});
    for (const data of records) {
      assertDataJD(data);
    }
    const validators = new Map(runeSet.runes.map((rune) => [rune.id, checker.prepareRecordValidator(rune)])),
      visit = (data: RuneDataJD, parent?: RuneDataJD): boolean => {
        const rune = runeSet.getRune(data.rune), validate = validators.get(data.rune);
        if (!rune || !validate || Boolean(rune.dataInfo) !== Boolean(data.rtInfo)) {
          return false;
        }
        checker.assertStagedStructure(rune, data, parent);
        validate(data);
        return (data.branches ?? []).every((child) => visit(child, data));
      };
    return records.every((data) => visit(data));
  } catch {
    // Native validation is pure. Re-run the existing path for exactly the established diagnostic.
    return false;
  }
}
