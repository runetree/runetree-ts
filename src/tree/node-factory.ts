// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {isArray} from "../core/aliases.js";
import {INTERNAL_CHILDREN, INTERNAL_PARENT_REF, STORAGE_SNAPSHOT} from "../core/internal.js";
import type {RuneData} from "../classes/data.js";
import type {IRune} from "../classes/class-interfaces.js";
import type {RuneDataJD} from "../core/interfaces.js";
import {nodeRestorers, restorationOwners} from "./restoration-state.js";
import {mutationGuard} from "./mutations.js";
import {copyFieldsJD, copyInfoJD} from "../util/immutables.js";

import {isInfoInput} from "../core/validators.js";
import {hasUniqKeys, initInfo} from "../util/verify.js";
import {jsonEqual} from "../util/std-funcs.js";
import {RuneTreeErrorCode, ruleError, ruleMessage} from "../util/error.js";

const adopted = new WeakSet<RuneData>();

/** Native factories consume one record; callers assemble and validate every descendant separately. */
export function localNodeInput(data: RuneDataJD): RuneDataJD {
  const {branches, ...fields} = data;
  if (branches !== undefined && (!isArray(branches) || !hasUniqKeys(branches, true))) {
    throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "record.children.invalid", undefined,
      {operation: "RuneData.new", path: [data.stave]}, new Error(ruleMessage("record.children.shape")));
  }
  return fields;
}

/** Ordinary construction permits generated metadata, but never shared or altered nodes. */
export function constructFreshNode(constructor: typeof RuneData, factory: (data: RuneDataJD) => RuneData,
  data: RuneDataJD, rune: IRune, parent?: RuneData, nativeFields = false): RuneData {
  // Initialize supplied placeholders once before dispatch so factory identity checks
  // still compare exact metadata, rather than allowing arbitrary replacement IDs.
  // Runes without dataInfo discard supplied metadata, so there is nothing to compare.
  // The built-in factory copies its input itself and cannot alter fields, so it needs neither copies nor a field comparison.
  const expected = nativeFields ? localNodeInput(data) : structuredClone(data),
    keepsInfo = Boolean(rune.dataInfo && expected.rtInfo && isInfoInput(expected.rtInfo, true));
  if (keepsInfo && expected.rtInfo) {
    expected.rtInfo = initInfo(copyInfoJD(expected.rtInfo), true);
  }
  const node = factory(nativeFields ? expected : structuredClone(expected));
  if (!(node instanceof constructor) || adopted.has(node) || restorationOwners.has(node) ||
    !nodeRestorers.has(node) || node.runeDefinition !== rune || node[INTERNAL_PARENT_REF] !== parent ||
    (node[INTERNAL_CHILDREN]?.length ?? 0) !== 0 ||
    (!nativeFields && !jsonEqual(copyFieldsJD(node[STORAGE_SNAPSHOT](false)), copyFieldsJD(expected))) ||
    (keepsInfo && expected.rtInfo && !jsonEqual(node.rtInfo, copyInfoJD(expected.rtInfo)))) {
    throw new Error(ruleMessage("tree.factory.fresh"));
  }
  adopted.add(node);
  return node;
}

/** Capture every candidate version after assembly, including descendants retained by factories. */
export function candidateGuard(root: RuneData): () => boolean {
  const nodes: RuneData[] = [], walk = (node: RuneData): void => {
    nodes.push(node);
    for (const child of node[INTERNAL_CHILDREN] ?? []) {
      walk(child);
    }
  };
  walk(root);
  return mutationGuard(nodes);
}
