// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {isArray} from "../core/aliases.js";
import type {RuneData} from "../classes/data.js";
import type {RuneTree} from "../classes/runetree.js";
import type {JDValue, RuneDataInput, RuneDataPatch} from "../core/interfaces.js";
import {RuneTreeErrorCode, ruleError} from "../util/error.js";

const draftClosers = new WeakMap<RuneTreeDraft, () => void>();

export function closeDraft(draft: RuneTreeDraft): void {
  draftClosers.get(draft)?.();
}

export class RuneTreeDraft {
  #tree: RuneTree | undefined;

  constructor(tree: RuneTree) {
    this.#tree = tree;
    draftClosers.set(this, () => {
      this.#tree = undefined;
    });
  }

  get tree(): RuneTree {
    if (!this.#tree) {
      throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "draft.ended");
    }
    return this.#tree;
  }

  addBranch(dataPath: string, data: RuneDataInput): RuneData {
    const res = this.tree.addBranch(dataPath, data);
    if (!res.ok) {
      throw res.error;
    }
    // Preserve the exact committed object, even when observers have moved or removed it.
    if (res.value && typeof res.value === "object") {
      return <RuneData>res.value;
    }
    throw ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "draft.add.lookup", {path: dataPath});
  }

  deleteBranch(dataPath: string): RuneData {
    const res = this.tree.deleteBranch(dataPath);
    if (!res.ok) {
      throw res.error;
    }
    return <RuneData>res.value;
  }

  move(fromPath: string, toPath: string, index?: number): boolean {
    const res = this.tree.moveBranch(fromPath, toPath, index);
    if (!res.ok) {
      throw res.error;
    }
    return res.value;
  }

  reorder(dataPath: string, index: number): boolean {
    const res = this.tree.reorderBranch(dataPath, index);
    if (!res.ok) {
      throw res.error;
    }
    return res.value;
  }

  update(dataPath: string, patch: RuneDataPatch, overwrite = false): boolean {
    const nodeRes = this.tree.getBranch(dataPath);
    if (!nodeRes.ok) {
      throw nodeRes.error;
    }
    if (isArray(nodeRes.value)) {
      throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "draft.path.multiple", {path: dataPath});
    }
    const res = (<RuneData>nodeRes.value).updateKeys(patch, overwrite);
    if (!res.ok) {
      throw res.error;
    }
    return res.value;
  }

  set(dataPath: string, key: string, value: JDValue | undefined): boolean {
    const nodeRes = this.tree.getBranch(dataPath);
    if (!nodeRes.ok) {
      throw nodeRes.error;
    }
    if (isArray(nodeRes.value)) {
      throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "draft.path.multiple", {path: dataPath});
    }
    const setRes = (<RuneData>nodeRes.value).setKey(key, value);
    if (!setRes.ok) {
      throw setRes.error;
    }
    return setRes.value;
  }

  get(dataPath: string): RuneData {
    const res = this.tree.getBranch(dataPath);
    if (!res.ok) {
      throw res.error;
    }
    if (isArray(res.value)) {
      throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "draft.path.multiple", {path: dataPath});
    }
    return <RuneData>res.value;
  }

  rename(dataPath: string, newKey: string): boolean {
    const res = this.tree.renameBranch(dataPath, newKey);
    if (!res.ok) {
      throw res.error;
    }
    return res.value;
  }
}
