// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {isArray} from "../core/aliases.js";
import {getRegEx} from "../util/regex.js";
import type {RuneData} from "../classes/data.js";
import type {RuneTree} from "../classes/runetree.js";
import type {JDValue, RuneDataInput, RuneDataPatchJD} from "../core/interfaces.js";
import {RuneTreeErrorCode, ruleError} from "../util/error.js";

export const closeDraft = Symbol("closeDraft");

export class RuneTreeDraft {
  #tree: RuneTree | undefined;

  constructor(tree: RuneTree) {
    this.#tree = tree;
  }

  get tree(): RuneTree {
    if (!this.#tree) {
      throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "draft.ended");
    }
    return this.#tree;
  }

  [closeDraft](): void {
    this.#tree = undefined;
  }

  addData(dataPath: string, data: RuneDataInput): RuneData {
    const res = this.tree.addData(dataPath, data);
    if (!res.ok) {
      throw res.error;
    }
    const stave = data.stave;
    if (stave === "rtIdxN" && dataPath !== "/" && dataPath !== ".") {
      const parent = this.tree.getBranch(dataPath);
      if (parent.ok && !isArray(parent.value) && parent.value.runeDefinition.childKeys === "indexed") {
        const children = parent.value.branches;
        return <RuneData>children[children.length - 1];
      }
    }
    if (typeof stave === "string") {
      const childPath = dataPath === "/" || dataPath === "."
          ? `/${stave}`
          : `${dataPath.replace(getRegEx("trailingSlashes"), "")}/${stave}`,
        found = this.tree.getBranch(childPath);
      if (found.ok && !isArray(found.value)) {
        return <RuneData>found.value;
      }
    }
    if (dataPath === "/" || dataPath === ".") {
      const roots = this.tree.data;
      if (roots.length > 0) {
        return <RuneData>roots[roots.length - 1];
      }
    }
    const parentNodeRes = this.tree.getBranch(dataPath);
    if (parentNodeRes.ok && !isArray(parentNodeRes.value)) {
      const kids = (<RuneData>parentNodeRes.value).branches;
      if (kids.length > 0) {
        return <RuneData>kids[kids.length - 1];
      }
    }
    throw ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "draft.add.lookup", {path: dataPath});
  }

  remove(dataPath: string): RuneData {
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

  update(dataPath: string, patch: Record<string, unknown>, overwrite = false): boolean {
    const nodeRes = this.tree.getBranch(dataPath);
    if (!nodeRes.ok) {
      throw nodeRes.error;
    }
    if (isArray(nodeRes.value)) {
      throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "draft.path.multiple", {path: dataPath});
    }
    const res = (<RuneData>nodeRes.value).updateKeys(<RuneDataPatchJD>patch, overwrite);
    if (!res.ok) {
      throw res.error;
    }
    return res.value;
  }

  set(dataPath: string, key: string, value: unknown): boolean {
    const nodeRes = this.tree.getBranch(dataPath);
    if (!nodeRes.ok) {
      throw nodeRes.error;
    }
    if (isArray(nodeRes.value)) {
      throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "draft.path.multiple", {path: dataPath});
    }
    const setRes = (<RuneData>nodeRes.value).setKey(key, <JDValue>value);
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
