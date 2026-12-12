// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {isArray} from "../core/aliases.js";
import {getRegEx} from "../util/regex.js";
import {INTERNAL_CHILDREN, INTERNAL_PARENT_REF, STORAGE_SNAPSHOT} from "../core/internal.js";
import type {RuneData} from "../classes/data.js";
import type {RuneTree} from "../classes/runetree.js";
import type {MetadataChange, NodeLocation, StoredMutationDetails} from "./mutations.js";
import type {RuneDataJD, RuneTreeJD} from "../core/interfaces.js";
import type {RestorationBinding} from "./restoration.js";
import {isRecordStave} from "../core/field-types.js";
import {makeIndexedStave} from "../util/std-funcs.js";

import {RuneTreeErrorCode, ruleError, ruleMessage} from "../util/error.js";

type Operation = "renameBranch" | "moveBranch";
type DiagnosticOperation = Operation | "reorderBranch";
interface Entry { node: RuneData; data: RuneDataJD; before: NodeLocation; }
interface Position { data: RuneDataJD; location: NodeLocation; }

function positions(nodes: readonly RuneDataJD[], parentPath = "/", output: Position[] = []): Position[] {
  nodes.forEach((data, index) => {
    const path = parentPath === "/" ? "/" + data.stave : parentPath + "/" + data.stave;
    output.push({data, location: {path, parentPath, key: data.stave, index}});
    positions(data.branches ?? [], path, output);
  });
  return output;
}

function entriesFor(document: RuneTree, target: RuneTreeJD): Entry[] {
  const nodes: RuneData[] = [], walk = (children: readonly RuneData[]): void => {
    for (const node of children) {
      nodes.push(node);
      walk(node[INTERNAL_CHILDREN] ?? []);
    }
  };
  walk(<RuneData[]>document.data);
  return positions(target.data ?? []).map(({data, location}, index) => {
    const node = nodes[index];
    if (!node || node.path !== location.path) {
      throw new Error(ruleMessage("internal.structure.snapshot"));
    }
    return {node, data, before: location};
  });
}

function collection(target: RuneTreeJD, parent?: RuneDataJD): RuneDataJD[] {
  return parent ? (parent.branches ??= []) : (target.data ??= []);
}

function reindex(children: RuneDataJD[], parent?: RuneData): void {
  if (parent?.runeDefinition.childKeys === "indexed") {
    children.forEach((child, index) => {
      child.stave = makeIndexedStave(index);
    });
  }
}

function locate(entries: readonly Entry[], path: string, operation: DiagnosticOperation): Entry {
  if (typeof path !== "string" || !path || path === "/") {
    throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "path.required", undefined, {operation});
  }
  const entry = entries.find((candidate) => candidate.before.path === path);
  if (!entry) {
    throw ruleError(RuneTreeErrorCode.MISSING_REFERENCE, "record.missing", undefined, {operation, path: [path]});
  }
  return entry;
}

function relocate(target: RuneTreeJD, entries: Entry[], source: Entry,
  parentPath: string, index: number | undefined, operation: DiagnosticOperation): void {
  if (typeof parentPath !== "string") {
    throw new Error(ruleMessage("path.destination.type"));
  }
  const parent = parentPath !== "/" ? locate(entries, parentPath, operation) : undefined;
  if (parentPath === source.before.path || parentPath.startsWith(source.before.path + "/")) {
    throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "tree.move.descendant", undefined, {operation, path: [parentPath]});
  }
  const previous = source.before.parentPath !== "/" ? locate(entries, source.before.parentPath, operation) : undefined,
    from = collection(target, previous?.data), to = collection(target, parent?.data),
    limit = to.length - (from === to ? 1 : 0),
    destination = index === undefined && operation !== "reorderBranch" ? limit : index;
  if (destination === undefined || !Number.isSafeInteger(destination) || destination < 0 || destination > limit) {
    if (operation === "reorderBranch") {
      throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "tree.reorder.index", {max: limit},
        {operation, path: [source.before.path]});
    }
    throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "tree.move.index", {max: limit}, {operation, path: [parentPath]});
  }
  if (parent?.node.runeDefinition.childKeys !== "indexed" &&
    to.some((child) => child !== source.data && child.stave === source.data.stave)) {
    throw ruleError(RuneTreeErrorCode.DUPLICATE_KEY, "tree.move.duplicate", {key: source.data.stave}, {operation, path: [parentPath]});
  }
  from.splice(source.before.index, 1);
  to.splice(destination, 0, source.data);
  reindex(from, previous?.node);
  reindex(to, parent?.node);
  if (previous && from.length === 0) {
    delete previous.data.branches;
  }
}

function rename(entries: Entry[], source: Entry, key: string): void {
  if (!isRecordStave(key)) {
    throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "tree.rename.key", undefined,
      {operation: "renameBranch", path: [source.before.path]});
  }
  const parent = source.before.parentPath !== "/" ? locate(entries, source.before.parentPath, "renameBranch") : undefined;
  if (parent?.node.runeDefinition.childKeys === "indexed") {
    throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "tree.rename.indexed", undefined,
      {operation: "renameBranch", path: [source.before.path]});
  }
  if (entries.some((entry) => entry !== source && entry.before.parentPath === source.before.parentPath && entry.data.stave === key)) {
    throw ruleError(RuneTreeErrorCode.DUPLICATE_KEY, "tree.rename.duplicate", {key},
      {operation: "renameBranch", path: [source.before.path]});
  }
  source.data.stave = key;
}

function metadataChanges(entries: Entry[], final: Map<RuneDataJD, NodeLocation>,
  source: Entry, parentPath: string, operation: DiagnosticOperation): MetadataChange[] {
  const touched = new Set<RuneData>([source.node]), timestamp = Date.now();
  for (const path of [source.before.parentPath, parentPath]) {
    for (let node = path !== "/" ? locate(entries, path, operation).node : undefined; node; node = node[INTERNAL_PARENT_REF]) {
      touched.add(node);
    }
  }
  return entries.flatMap((entry) => {
    const after = final.get(entry.data), info = entry.data.rtInfo, keyChanged = after?.key !== entry.before.key,
      edited = touched.has(entry.node) && entry.node.runeDefinition.dataInfo === true;
    if (!info || (!keyChanged && !edited)) {
      return [];
    }
    const before = structuredClone(info);
    // Contract re-indexing of a shifted sibling is not an edit of it: only its name follows the new stave.
    if (edited) {
      info.modified = timestamp;
    }
    if (keyChanged && after) {
      info.name = after.key;
    }
    return [{path: entry.before.path, before, after: structuredClone(info)}];
  });
}

/** Internal detached projection. Validation and commit authority remain with RuneTree. */
export function structuralCandidate(document: RuneTree, operation: Operation,
  path: string, keyOrParent: string, index?: number, diagnosticOperation: DiagnosticOperation = operation): {
  target: RuneTreeJD;
  bindings: RestorationBinding[];
  effect: StoredMutationDetails<boolean>;
} {
  const resolveAddress = (address: string): string => {
      if (!getRegEx("numericPathSegment").test(address)) {
        return address;
      }
      const result = document.getBranch(address);
      return result.ok && !isArray(result.value) ? result.value.path : address;
    },
    destination = operation === "moveBranch" ? resolveAddress(keyOrParent) : keyOrParent,
    target = document[STORAGE_SNAPSHOT](), entries = entriesFor(document, target),
    source = locate(entries, resolveAddress(path), diagnosticOperation), before = structuredClone(source.data);
  if (operation === "renameBranch") {
    rename(entries, source, keyOrParent);
  } else {
    relocate(target, entries, source, destination, index, diagnosticOperation);
  }
  const final = new Map(positions(target.data ?? []).map(({data, location}) => [data, location])),
    relocations = entries.flatMap((entry) => {
      const after = final.get(entry.data);
      if (!after) {
        throw new Error(ruleMessage("internal.structure.retain"));
      }
      return entry.before.path === after.path && entry.before.index === after.index ? [] : [{before: entry.before, after}];
    }), changed = relocations.length > 0,
    metadata = changed ? metadataChanges(entries, final, source,
      operation === "moveBranch" ? destination : source.before.parentPath, diagnosticOperation) : [],
    after = final.get(source.data);
  if (!after) {
    throw new Error(ruleMessage("internal.structure.target"));
  }
  return {target,
    bindings: entries.map((entry) => {
      const location = final.get(entry.data);
      if (!location) {
        throw new Error(ruleMessage("internal.structure.binding"));
      }
      return {path: location.path, node: entry.node};
    }),
    effect: {operation,
      path: source.before.path,
      changesData: changed,
      before,
      after: structuredClone(source.data),
      structural: {before: source.before, after, relocations},
      metadata}};
}
