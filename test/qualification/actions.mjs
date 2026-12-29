// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect} from "vitest";
// "runetree-under-test" is the source tree in ordinary tests (vitest.config.js alias) and the exact archive in
// qualification runs (each driver's staged config). Only public APIs are used, so both run the same file unchanged.
import {tryCreatePortableRuneTree, DEFAULT_PROCESSING_LIMITS} from "runetree-under-test";
// Processing profiles are explicit: archive defaults plus any RTJ_PROCESSING_LIMITS override from the runner.
export const effectiveProcessingLimits = Object.freeze({...DEFAULT_PROCESSING_LIMITS, ...JSON.parse(process.env.RTJ_PROCESSING_LIMITS ?? "{}")});
const profiles = new WeakMap();
const limitsFor = doc => profiles.get(doc) ?? effectiveProcessingLimits;


export function nodes(doc) {
  const out = [];
  const walk = list => list.forEach(node => { out.push(node); walk(node.branches ?? []); });
  walk(doc.data);
  return out;
}
const fields = node => Object.values(node.runeDefinition.fieldRefs).filter(item => item.id > 1);
const siblings = (doc, node) => node.parent?.branches ?? doc.data;
const eligibleRemoval = (doc, node) => node.runeId !== 0
  && (!(node.runeDefinition.minCount > 0)
    || siblings(doc, node).filter(other => other.runeId === node.runeId).length > node.runeDefinition.minCount);
const hasCapacity = (node, list) => node.runeDefinition.maxCount === 0
  || list.filter(other => other.runeId === node.runeId).length < node.runeDefinition.maxCount;
const freshKey = list => {
  for (let n = 0; ; n++) {
    const key = `probe_${n}`;
    if (!list.some(node => node.stave === key)) return key;
  }
};
const cloneNamed = (node, key) => {
  const jd = node.toRTJ(true);
  jd.stave = key;
  if (jd.rtInfo) jd.rtInfo.name = key;
  return jd;
};
const unwrap = result => {
  if (!result.ok) throw result.error;
  return result.value;
};
function alternate(node, item) {
  const current = node.toRTJ()[item.key], c = item.constraint ?? {};
  const fixedCandidates = {
    date: ['2000-02-29','2024-01-01'], uuid: ['00000000-0000-0000-0000-000000000000','123e4567-e89b-42d3-a456-426614174000'],
    base64url: ['','AA','AAA'], hex: ['','00','0000'], vec2: [[0,0],[1,1]],
    'ary-safe-int': [[],[0]], 'obj-safe-int': [{},{entry:0}], 'timestamp-ms': [-1,0,1], int32: [-1,0,1],
    'obj-bool': [{},{entry:true},{entry:false}]
  };
  const candidates = [...(c.enum ?? []), c.const, current, ...(fixedCandidates[item.type] ?? []),
    ...(typeof current === "string" ? [current + "x", current.toUpperCase(), "probe", "", current.slice(0, -1)] : []),
    ...(typeof current === "number" ? [current + 1, current - 1, -current] : []),
    ...(typeof current === "boolean" ? [!current] : []),
    ...(Array.isArray(current) ? [[...current].reverse(), [...current, current[0]], current.slice(0, -1)] : []),
    ...(current && typeof current === "object" && !Array.isArray(current) ? recordCandidates(current) : []),
    c.minimum, c.maximum, 0, 1, true, false, "probe"];
  return candidates.find(value => value !== undefined && JSON.stringify(value) !== JSON.stringify(current)
    && item.validator.isValue(value));
}
function recordCandidates(record) {
  const candidates = [];
  for (const [key, value] of Object.entries(record)) {
    const replacements = typeof value === "number" ? [value + 1, value - 1]
      : typeof value === "boolean" ? [!value]
        : typeof value === "string" ? [value + "x", value.slice(0, -1), "probe"] : [];
    for (const replacement of replacements) candidates.push({...record, [key]: replacement});
    const removed = {...record}; delete removed[key]; candidates.push(removed);
  }
  const key = freshKey(Object.keys(record).map(stave => ({stave})));
  for (const value of [0, true, "probe"]) candidates.push({...record, [key]: value});
  return candidates;
}
function editable(doc, childrenOnly = false) {
  const targets = [];
  for (const node of nodes(doc).filter(node => !childrenOnly || node.parent)) for (const item of fields(node)) {
    const value = alternate(node, item);
    if (value !== undefined) targets.push({node, item, value});
  }
  return targets;
}
function optional(doc) {
  const targets = [];
  for (const node of nodes(doc)) for (const item of fields(node)) {
    if (!item.required && Object.hasOwn(node.toRTJ(), item.key)) targets.push({node, item});
  }
  return targets;
}
function mandatory(doc) {
  return nodes(doc).flatMap(node => fields(node).filter(item => item.required).map(item => ({node, item})));
}

// Ignore only modification timestamps in the independent data oracle. Identity, creation
// metadata, values, order and names must still match exactly. Reload checks ALL metadata.
function withoutModified(value) {
  const copy = structuredClone(value);
  const walk = obj => {
    if (!obj || typeof obj !== "object") return;
    if (obj.rtInfo) delete obj.rtInfo.modified;
    Object.values(obj).forEach(walk);
  };
  walk(copy);
  return copy;
}
export function checkpoint(doc) {
  const jd = doc.toRTJ();
  expect(JSON.parse(JSON.stringify(doc.toRTJ()))).toEqual(jd);
  // Reload may normalize an allocated empty child array to absent. Preserve every other value.
  const normalizeChildren = value => {
    const copy = structuredClone(value);
    const visit = list => list?.forEach(node => {
      visit(node.branches);
      if (node.branches?.length === 0) delete node.branches;
    });
    visit(copy.data);
    return copy;
  };
  expect(normalizeChildren(unwrap(tryCreatePortableRuneTree(structuredClone(jd), {limits: limitsFor(doc)})).toRTJ()))
    .toEqual(normalizeChildren(jd));
  for (const node of nodes(doc)) {
    expect(unwrap(doc.getBranch(node.path))).toBe(node);
    expect(node.isValid()).toBe(true);
    const children = node.branches ?? [];
    expect(new Set(children.map(child => child.stave)).size).toBe(children.length);
    children.forEach((child, i) => {
      expect(child.parent).toBe(node);
      expect(unwrap(node.getBranch(i))).toBe(child);
      if (node.runeDefinition.childKeys === "indexed") expect(child.stave).toBe(`rtIdx${i}`);
    });
  }
}
function reject(doc, operation) {
  const before = doc.toRTJ();
  const result = operation();
  expect(result.ok).toBe(false);
  expect(result.error).toBeInstanceOf(Error);
  expect(doc.toRTJ()).toEqual(before);
  checkpoint(doc);
}
function fieldEdit(doc, {node, item, value}, mode) {
  const whole = doc.toRTJ();
  atPath(whole, node.path)[item.key] = structuredClone(value);
  const expected = node.toRTJ(true);
  expected[item.key] = value;
  const payload = mode === "replace" ? {...node.toRTJ(), [item.key]: value} : {[item.key]: value};
  const result = mode === "set" ? node.setKey(item.key, value)
    : mode === "document" ? doc.updateBranch(node.path, {...payload, stave: node.stave, rune: node.runeId})
      : node.updateKeys(payload, mode === "replace");
  unwrap(result);
  expect(withoutModified(node.toRTJ(true))).toEqual(withoutModified(expected));
  expect(withoutModified(doc.toRTJ())).toEqual(withoutModified(whole));
  checkpoint(doc);
}

function atPath(jd, path) {
  let list = jd.data, found;
  for (const key of path.replace(/^\//, "").split("/")) { found = list.find(node => node.stave === key); list = found.branches; }
  return found;
}
function indexedNames(list) {
  list.forEach((node, index) => { node.stave = `rtIdx${index}`; if (node.rtInfo) node.rtInfo.name = node.stave; });
}

const definitions = [
  {name: "load, navigate and export/reload", select: doc => ({doc}), run: doc => checkpoint(doc)},
  ...["set", "merge", "replace", "document"].map(mode => ({
    name: `field edit: ${mode}`, select: doc => editable(doc, mode === "document"), reason: "no user fields on eligible nodes (document delegation requires a nested node)",
    run: (doc, selected) => fieldEdit(doc, selected, mode)
  })),
  {name: "optional field removal and restoration", select: optional, reason: "no present optional user field",
    run(doc, {node, item}) {
      const before = node.toRTJ(true), expected = structuredClone(before);
      delete expected[item.key];
      unwrap(node.deleteKey(item.key));
      expect(withoutModified(node.toRTJ(true))).toEqual(withoutModified(expected));
      checkpoint(doc);
      unwrap(node.setKey(item.key, before[item.key]));
      expect(withoutModified(node.toRTJ(true))).toEqual(withoutModified(before));
      checkpoint(doc);
    }},
  {name: "required field deletion rejects atomically", select: mandatory, reason: "no required user field",
    run(doc, {node, item}) {
      reject(doc, () => node.deleteKey(item.key));
      reject(doc, () => node.setKey(item.key, undefined));
      const replacement = node.toRTJ(); delete replacement[item.key];
      reject(doc, () => node.updateKeys(replacement, true));
    }},
  {name: "invalid field write and batch reject atomically", select: doc => {
    return nodes(doc).flatMap(node => fields(node).map(item => ({node, item})));
  }, reason: "no user field", run(doc, {node, item}) {
    reject(doc, () => node.setKey(item.key, null));
    reject(doc, () => node.updateKeys({[item.key]: null}));
  }},
  {name: "unknown field and missing child reject atomically", select: doc => nodes(doc), reason: "empty document",
    run(doc, node) {
      const key = freshKey(Object.values(node.runeDefinition.fieldRefs));
      reject(doc, () => node.setKey(key, "unexpected"));
      reject(doc, () => node.deleteBranch(freshKey(node.branches ?? [])));
    }},
  {name: "clone root subtree and remove it", select: doc => doc.data.filter(node => hasCapacity(node, doc.data)
      && node.runeId !== 0), reason: "no root type allowing a removable extra instance",
    run(doc, node) {
      const before = doc.toRTJ(), jd = cloneNamed(node, freshKey(doc.data));
      const expected = structuredClone(before); expected.data.push(structuredClone(jd));
      unwrap(doc.addBranch("/", jd));
      expect(withoutModified(doc.data.at(-1).toRTJ(true))).toEqual(withoutModified(jd));
      expect(doc.data).toHaveLength(before.data.length + 1);
      expect(withoutModified(doc.toRTJ())).toEqual(withoutModified(expected));
      checkpoint(doc);
      unwrap(doc.deleteBranch("/" + jd.stave));
      expect(withoutModified(doc.toRTJ())).toEqual(withoutModified(before));
      checkpoint(doc);
    }},
  {name: "clone child subtree and remove it", select: doc => nodes(doc).filter(node => node.parent
      && hasCapacity(node, siblings(doc, node)) && node.runeId !== 0),
    reason: "no existing child type allowing a removable extra instance",
    run(doc, node) {
      const parent = node.parent, before = parent.toRTJ(true), children = parent.branches;
      const whole = doc.toRTJ();
      const key = parent.runeDefinition.childKeys === "indexed" ? `rtIdx${children.length}` : freshKey(children);
      const jd = cloneNamed(node, key);
      (atPath(whole, parent.path).branches ??= []).push(structuredClone(jd));
      unwrap(parent.addBranch(jd));
      expect(withoutModified(parent.branches.at(-1).toRTJ(true))).toEqual(withoutModified(jd));
      expect(parent.branches).toHaveLength(children.length + 1);
      expect(withoutModified(doc.toRTJ())).toEqual(withoutModified(whole));
      checkpoint(doc);
      unwrap(parent.deleteBranch(key));
      expect(withoutModified(parent.toRTJ(true))).toEqual(withoutModified(before));
      checkpoint(doc);
    }},
  {name: "duplicate sibling rejects atomically", select: doc => nodes(doc), reason: "empty document",
    run(doc, node) {
      reject(doc, () => node.parent ? node.parent.addBranch(node.toRTJ(true)) : doc.addBranch("/", node.toRTJ(true)));
    }},
  {name: "single-instance entity rejects a second sibling", select: doc => nodes(doc).filter(node => !hasCapacity(node, siblings(doc, node))),
    reason: "no sibling collection at its finite maximum", run(doc, node) {
      const list = siblings(doc, node);
      const jd = cloneNamed(node, node.parent?.runeDefinition.childKeys === "indexed" ? `rtIdx${list.length}` : freshKey(list));
      reject(doc, () => node.parent ? node.parent.addBranch(jd) : doc.addBranch("/", jd));
    }},
  {name: "protected entity removal rejects atomically", select: doc => nodes(doc).filter(node => !eligibleRemoval(doc, node)),
    reason: "no sibling collection at its positive minimum", run(doc, node) {
      reject(doc, () => doc.deleteBranch(node.path));
    }},
  {name: "remove existing subtree", select: doc => nodes(doc).filter(node => eligibleRemoval(doc, node)),
    reason: "no deletable instance under the current limiter rules", run(doc, node) {
      const parent = node.parent, before = doc.toRTJ(), removed = node.toRTJ(true);
      const locate = (list, path) => {
        const [head, ...tail] = path.replace(/^\//, "").split("/");
        const found = list.find(jd => jd.stave === head);
        return tail.length ? locate(found.branches, tail.join("/")) : found;
      };
      const owner = parent ? locate(before.data, parent.path) : undefined, list = owner ? owner.branches : before.data;
      list.splice(list.findIndex(jd => jd.stave === node.stave), 1);
      // Canonical records omit an empty branches array (RTJ v1 canonical output).
      if (owner && list.length === 0) delete owner.branches;
      if (parent?.runeDefinition.childKeys === "indexed") list.forEach((jd, i) => {
        jd.stave = `rtIdx${i}`; if (jd.rtInfo) jd.rtInfo.name = jd.stave;
      });
      const result = unwrap(doc.deleteBranch(node.path));
      expect(result.toRTJ(true)).toEqual(removed);
      expect(withoutModified(doc.toRTJ())).toEqual(withoutModified(before));
      checkpoint(doc);
    }},
  {name: "rename ordinary instance and restore name", select: doc => nodes(doc).filter(node => node.parent?.runeDefinition.childKeys !== "indexed"),
    reason: "no ordinary named instance", run(doc, node) {
      const key = node.stave, parent = node.parent, before = node.toRTJ(true);
      const renamed = freshKey(siblings(doc, node));
      const expected = doc.toRTJ(), renamedJD = atPath(expected, node.path);
      renamedJD.stave = renamed; if (renamedJD.rtInfo) renamedJD.rtInfo.name = renamed;
      unwrap(doc.renameBranch(node.path, renamed));
      expect(node.stave).toBe(renamed);
      expect(unwrap(doc.getBranch(parent ? `${parent.path}/${renamed}` : `/${renamed}`))).toBe(node);
      expect(withoutModified(doc.toRTJ())).toEqual(withoutModified(expected));
      checkpoint(doc);
      unwrap(doc.renameBranch(node.path, key));
      expect(withoutModified(node.toRTJ(true))).toEqual(withoutModified(before));
      checkpoint(doc);
    }},
  {name: "reorder siblings preserves live objects and values", select: doc => nodes(doc).filter(node => siblings(doc, node).length > 1),
    reason: "no sibling collection with two instances", run(doc, node) {
      const parent = node.parent, original = [...siblings(doc, node)], first = original[0];
      const expected = doc.toRTJ(), list = parent ? atPath(expected, parent.path).branches : expected.data;
      list.push(list.shift());
      if (parent?.runeDefinition.childKeys === "indexed") indexedNames(list);
      const values = new Map(original.map(child => [child, child.toRTJ(true)]));
      unwrap(doc.reorderBranch(first.path, original.length - 1));
      const reordered = siblings(doc, first), expectedNodes = [...original.slice(1), first];
      expect(reordered).toHaveLength(expectedNodes.length);
      expectedNodes.forEach((expectedNode, index) => expect(reordered[index]).toBe(expectedNode));
      expect(withoutModified(doc.toRTJ())).toEqual(withoutModified(expected));
      for (const child of original) {
        const expected = structuredClone(values.get(child));
        if (parent?.runeDefinition.childKeys === "indexed") {
          expected.stave = child.stave; if (expected.rtInfo) expected.rtInfo.name = child.stave;
        }
        expect(withoutModified(child.toRTJ(true))).toEqual(withoutModified(expected));
      }
      checkpoint(doc);
    }},
  {name: "invalid rename and self-descendant move reject atomically", select: doc => nodes(doc), reason: "empty document",
    run(doc, node) {
      reject(doc, () => doc.renameBranch(node.path, "bad/key"));
      reject(doc, () => doc.moveBranch(node.path, node.path));
    }},
  {name: "unknown entity insertion rejects atomically", select: doc => ({id: Math.max(...doc.runeSet.runes.map(entity => entity.id)) + 1}),
    run(doc, {id}) { reject(doc, () => doc.addBranch("/", {rune: id, stave: freshKey(doc.data)})); }},
  {name: "indexed container rejects an arbitrary next child name", select: doc => nodes(doc).filter(node => node.runeDefinition.childKeys === "indexed" && node.branches?.length),
    reason: "no populated indexed container", run(doc, parent) {
      reject(doc, () => parent.addBranch(cloneNamed(parent.branches[0], freshKey(parent.branches))));
    }},
  {name: "move subtree between compatible parents", select(doc) {
    const all = nodes(doc), targets = [];
    for (const node of all) {
      if (!node.parent || !eligibleRemoval(doc, node)) continue;
      for (const parent of all) {
        if (parent === node.parent || parent === node || parent.path.startsWith(node.path + "/")) continue;
        if (!node.runeDefinition.parentIds.includes(parent.runeId) || !parent.runeDefinition.childIds?.includes(node.runeId)) continue;
        if (!hasCapacity(node, parent.branches ?? [])) continue;
        if (parent.runeDefinition.childKeys !== "indexed" && parent.branches?.some(other => other.stave === node.stave)) continue;
        // Live depths are zero based; processing limits count the root as level one.
        if (parent.depth + 2 + Math.max(...nodes({data: [node]}).map(descendant => descendant.depth - node.depth)) > limitsFor(doc).maxDepth) continue;
        targets.push({node, parent});
      }
    }
    return targets;
  }, reason: "no existing subtree and distinct parent satisfying relationships, cardinality, depth and naming",
    run(doc, {node, parent}) {
      const before = node.toRTJ(true), source = node.parent;
      const expected = doc.toRTJ(), sourceJD = atPath(expected, source.path), destinationJD = atPath(expected, parent.path);
      const from = sourceJD.branches, moved = from.splice(from.findIndex(jd => jd.stave === node.stave), 1)[0];
      if (source.runeDefinition.childKeys === "indexed") indexedNames(from);
      // A cross-parent move of the final child clears the source's allocated branch list.
      if (from.length === 0) delete sourceJD.branches;
      (destinationJD.branches ??= []).push(moved);
      if (parent.runeDefinition.childKeys === "indexed") indexedNames(destinationJD.branches);
      const destinationCount = parent.branches?.length ?? 0;
      unwrap(doc.moveBranch(node.path, parent.path));
      expect(node.parent).toBe(parent);
      expect(source.branches ?? []).not.toContain(node);
      expect(parent.branches).toHaveLength(destinationCount + 1);
      if (parent.runeDefinition.childKeys === "indexed") {
        before.stave = `rtIdx${destinationCount}`;
        if (before.rtInfo) before.rtInfo.name = before.stave;
      }
      expect(withoutModified(node.toRTJ(true))).toEqual(withoutModified(before));
      expect(withoutModified(doc.toRTJ())).toEqual(withoutModified(expected));
      checkpoint(doc);
    }},
  {name: "export snapshots cannot mutate live data", select: doc => nodes(doc), reason: "empty document",
    run(doc, node) {
      const before = doc.toRTJ(), exported = doc.toRTJ(), data = node.toRTJ(true);
      exported.data.length = 0; data.stave = "poisoned";
      const definition = doc.runeSet.toRTJ(); definition.fields.length = 0;
      expect(doc.toRTJ()).toEqual(before);
      checkpoint(doc);
    }}
];

// Enumerate in source order. Each target is executed against a fresh document by registration.
// Keep select() for historical callers; new runners must use selectAll().
export const actions = definitions.map(definition => {
  const selectAll = doc => {
    const selected = definition.select(doc);
    return Array.isArray(selected) ? selected : selected ? [selected] : [];
  };
  const selectionGaps = doc => definition.name.startsWith("field edit:")
    ? nodes(doc).filter(node => !definition.name.endsWith("document") || node.parent).flatMap(node =>
      fields(node).filter(item => alternate(node, item) === undefined).map(item => ({
        target: targetIdentity({node, item}),
        status: item.constraint?.const !== undefined ? "excluded" : "unresolved",
        exclusionKind: item.constraint?.const !== undefined ? "not_applicable" : "search_exhausted",
        reason: item.constraint?.const !== undefined ? "const permits no distinct value"
          : "bounded candidate search found no distinct value; eligibility is unresolved"
      }))) : [];
  return {...definition, selectAll, select: doc => selectAll(doc)[0], selectionGaps};
});

export function targetIdentity(selected) {
  const node = selected.node ?? (typeof selected.path === "string" ? selected : undefined);
  return {path: node?.path ?? "document", field: selected.item?.key ?? null,
    destination: selected.node ? selected.parent?.path ?? null : null};
}

// Independent of construction/export normalization: compare every identity, field and
// child position to the caller's source. Only metadata and absent-vs-empty children
// are excluded here; dedicated tests cover their initialization/normalization.
export function assertLoadedData(input, doc) {
  const project = list => (list ?? []).map(({rtInfo, branches, ...fields}) => ({
    fields, branches: project(branches),
  }));
  const expected = project(input.data);
  expect(project(doc.toRTJ().data), "loaded exports must preserve source data").toEqual(expected);
  const runtime = list => list.map(node => ({
    fields: project([node.toRTJ()])[0].fields,
    branches: runtime(node.branches ?? []),
  }));
  expect(runtime(doc.data), "live tree must preserve source data").toEqual(expected);
}

export function load(input, options) {
  const limits = Object.freeze({...effectiveProcessingLimits, ...options?.limits});
  const doc = unwrap(tryCreatePortableRuneTree(input, {...options, limits}));
  profiles.set(doc, limits);
  assertLoadedData(input, doc);
  return doc;
}
