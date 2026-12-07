// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Differential test for incremental child validation (journal/addchild-incremental-plan.md).
// Two identical documents receive the same seeded random edits: one uses the incremental checks,
// the other is forced through the full-structure checks. Every step must give the same decision,
// the same error chain, the same prepared effect and the same resulting tree, and every node's
// sibling indexes must match its children (test/setup.mjs also verifies them on each use).

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, describe, expect, test, vi} from "vitest";
import {RuneData, RuneTree, RUNETREE_SCHEMA, createInfoJD, INTERNAL_ASSERT_CHILD_INDEX} from "../../src/internal.ts";
import {setIncrementalStructure} from "../../src/tree/structure.ts";

class Node extends RuneData {
  createDataNode(...args) { return new Node(...args); }
}
class Document extends RuneTree {
  effects = [];
  createDataNode(...args) { return new Node(...args); }
  executeMutation(operation, prepare) {
    return super.executeMutation(operation, () => {
      const result = prepare();
      this.effects.push(result.ok ? structuredClone(result.value) : undefined);
      return result;
    });
  }
}

const start = Date.parse("2026-11-06T12:00:00Z");
beforeEach(() => {  vi.setSystemTime(start); });
afterEach(() => { setIncrementalStructure(true);  });

/** mulberry32: deterministic, so a failing seed reproduces. */
function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (random, list) => list[Math.floor(random() * list.length)];

// Every entity rule, an indexed list, and an entity that extends another (inheritance).
const ENTITY = {folder: 1, required: 2, hidden: 3, single: 4, multiple: 5, listing: 6, entry: 7, subfolder: 8};
function description() {
  const base = {fields: [2], dataInfo: true};
  return { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", rtInfo: createInfoJD("differential"), fields: [{id: 2, key: "title", type: "str", required: true}],
    runes: [
      {...base, id: 1, name: "folder", parentIds: [0, 1, 8], childIds: [1, 2, 3, 4, 5, 6, 7, 8]},
      {...base, id: 2, name: "required", parentIds: [1, 8], childIds: [], minCount: 1, maxCount: 1},
      {...base, id: 3, name: "hidden", parentIds: [1, 8], childIds: [], maxCount: 1},
      {...base, id: 4, name: "single", parentIds: [0, 1, 8], childIds: [], maxCount: 1},
      {...base, id: 5, name: "multiple", parentIds: [0, 1, 8], childIds: [], minCount: 1},
      {...base, id: 6, name: "listing", parentIds: [0, 1, 8], childIds: [7], childKeys: "indexed"},
      {...base, id: 7, name: "entry", parentIds: [0, 1, 6, 8], childIds: []},
      {...base, id: 8, name: "subfolder", parentIds: [0, 1], childIds: [2, 3, 5, 7], extendIds: [1]}
    ]};
}
const leaf = (sdId, sdKey) => ({rune: sdId, stave: sdKey, title: sdKey});
const container = (sdId, sdKey, extra = []) => ({...leaf(sdId, sdKey), branches: [
  leaf(ENTITY.required, "reqd"), leaf(ENTITY.hidden, "hide"), leaf(ENTITY.multiple, "many"), ...extra]});
const listing = (sdKey, count) => ({...leaf(ENTITY.listing, sdKey),
  branches: Array.from({length: count}, (_, i) => leaf(ENTITY.entry, `rtIdx${i}`))});
function input() {
  return { $id: RUNETREE_SCHEMA[0], rtInfo: createInfoJD("differential.json"), runeSet: description(), data: [
    container(ENTITY.folder, "alpha", [leaf(ENTITY.entry, "east"), listing("list", 2),
      container(ENTITY.subfolder, "inner", [leaf(ENTITY.entry, "west")])]),
    container(ENTITY.folder, "bravo"),
    leaf(ENTITY.multiple, "rootmany"),
    listing("rootlist", 3)
  ]};
}

const KEYS = ["east", "west", "north", "south", "reqd", "hide", "many", "rtIdx0", "rtIdx1", "rtIdx2", "rtIdx9"];

function paths(doc) {
  const output = [], walk = (nodes) => { for (const node of nodes) { output.push(node.path); walk(node.branches ?? []); } };
  walk(doc.data);
  return output;
}

const ROOT_CHILDREN = [1, 4, 5, 6, 7, 8];
function randomChild(random, parentPath, doc) {
  const parent = parentPath ? doc.getBranch("/" + parentPath) : undefined,
    allowed = parent ? (parent.ok ? parent.value.runeDefinition.childIds ?? [] : []) : ROOT_CHILDREN,
    // Mostly entities the parent allows, so rejections come from cardinality and index order.
    sdId = allowed.length && random() < 0.75 ? pick(random, allowed) : pick(random, Object.values(ENTITY));
  let sdKey = pick(random, KEYS);
  // Usually give indexed parents the next generated key, sometimes a wrong one.
  if (parent?.ok && parent.value.runeDefinition.stave === "listing" && random() < 0.7) {
    sdKey = `rtIdx${parent.value.branches?.length ?? 0}`;
  }
  if (sdId === ENTITY.folder || sdId === ENTITY.subfolder) {
    return random() < 0.8 ? container(sdId, sdKey) : leaf(sdId, sdKey);
  }
  return sdId === ENTITY.listing ? listing(sdKey, Math.floor(random() * 3)) : leaf(sdId, sdKey);
}

function randomOperation(random, doc) {
  const all = paths(doc), node = pick(random, all) ?? "",
    containers = all.filter((path) => (doc.getBranch("/" + path).value.runeDefinition.childIds?.length ?? 0) > 0),
    // Mostly nodes that can have children (and the root), so additions reach the structure checks.
    parentChoices = random() < 0.8 ? ["", ...containers] : ["", ...all];
  switch (pick(random, ["add", "add", "add", "nodeAdd", "nodeAdd", "delete", "delete", "nodeDelete", "rename", "move", "reorder"])) {
    case "add": {
      const parent = pick(random, parentChoices), child = randomChild(random, parent, doc);
      return {name: "addChild", run: (d) => d.addData("/" + parent, structuredClone(child))};
    }
    case "nodeAdd": {
      const parent = pick(random, random() < 0.8 && containers.length ? containers : all);
      const child = parent ? randomChild(random, parent, doc) : undefined;
      return parent ? {name: "RuneData.addChild", run: (d) => d.getBranch("/" + parent).value.addBranch(structuredClone(child))} : undefined;
    }
    case "delete":
      return {name: "deleteChild", run: (d) => d.deleteBranch("/" + node)};
    case "nodeDelete": {
      const parentPath = node.includes("/") ? node.slice(0, node.lastIndexOf("/")) : undefined;
      const key = node.slice(node.lastIndexOf("/") + 1);
      return parentPath ? {name: "RuneData.deleteBranch", run: (d) => d.getBranch("/" + parentPath).value.deleteBranch(key)} : undefined;
    }
    case "rename": {
      const key = pick(random, KEYS);
      return {name: "renameBranch", run: (d) => d.renameBranch("/" + node, key)};
    }
    case "move": {
      const parent = pick(random, parentChoices), index = Math.floor(random() * 4);
      return {name: "moveBranch", run: (d) => d.moveBranch("/" + node, "/" + parent, index)};
    }
    default: {
      const index = Math.floor(random() * 4);
      return {name: "reorderChild", run: (d) => d.reorderBranch("/" + node, index)};
    }
  }
}

// Strip random identities; everything else must match exactly.
const normalize = (value) => JSON.parse(JSON.stringify(value ?? null, (key, v) => (key === "uniqId" ? undefined : v)));
function errorChain(error) {
  const chain = [];
  for (let current = error; current; current = current.cause) {
    chain.push([current.code, current.message]);
  }
  return chain;
}
function assertIndexes(doc) {
  const walk = (nodes) => nodes.forEach((node, position) => {
    expect(node.index).toBe(position);
    node[INTERNAL_ASSERT_CHILD_INDEX]();
    walk(node.branches ?? []);
  });
  walk(doc.data);
}

function runSequence(seed, steps) {
  const random = createRandom(seed), fast = new Document(input()), full = new Document(input());
  const tally = {accepted: 0, rejected: 0, addsAccepted: 0, deletesAccepted: 0, additionRejected: 0};
  for (let step = 0; step < steps; step++) {
    const operation = randomOperation(random, fast);
    if (!operation) {
      continue;
    }
    vi.setSystemTime(start + step * 1000);
    setIncrementalStructure(true);
    const fastResult = operation.run(fast);
    setIncrementalStructure(false);
    const fullResult = operation.run(full);
    setIncrementalStructure(true);
    const label = `seed ${seed} step ${step} ${operation.name}`;
    expect(fastResult.ok, label).toBe(fullResult.ok);
    if (fastResult.ok) {
      tally.accepted++;
      tally.addsAccepted += operation.name.endsWith("addChild") ? 1 : 0;
      tally.deletesAccepted += operation.name.endsWith("deleteChild") ? 1 : 0;
      expect(normalize(fast.effects.at(-1)), label).toEqual(normalize(full.effects.at(-1)));
    } else {
      tally.rejected++;
      // Rejections decided by the incremental addition check itself (not by building the child).
      tally.additionRejected += errorChain(fastResult.error).some(([, message]) =>
        /record\.add\.structure|record\.root\.insert/.test(message)) ? 1 : 0;
      expect(errorChain(fastResult.error), label).toEqual(errorChain(fullResult.error));
    }
    expect(normalize(fast[STORAGE_SNAPSHOT]().data), label).toEqual(normalize(full[STORAGE_SNAPSHOT]().data));
    assertIndexes(fast);
  }
  return tally;
}

describe("incremental structure checks match the full checks", () => {
  const totals = {addsAccepted: 0, deletesAccepted: 0, additionRejected: 0};
  test.each([1, 2, 3, 4, 5, 6, 7, 8])("random edit sequence, seed %i", (seed) => {
    const tally = runSequence(seed, 250);
    // Guard against a generator that only ever produces one outcome.
    expect(tally.accepted).toBeGreaterThan(20);
    expect(tally.rejected).toBeGreaterThan(20);
    for (const key of Object.keys(totals)) {
      totals[key] += tally[key];
    }
  }, 30000);

  test("the random sequences exercise the incremental paths", () => {
    // Totals across the seeds above (same file, run in order).
    console.log("differential coverage", JSON.stringify(totals));
    expect(totals.addsAccepted).toBeGreaterThan(100);
    expect(totals.deletesAccepted).toBeGreaterThan(50);
    expect(totals.additionRejected).toBeGreaterThan(50);
  });

  test("every rejection reason for an added child gives the full check's error", () => {
    const cases = [
      ["alpha", leaf(ENTITY.single, "solo")],          // accepted (first single)
      ["alpha", leaf(ENTITY.single, "solo2")],         // one_none: second rejected
      ["alpha", leaf(ENTITY.hidden, "hide2")],         // one_none (hidden): second rejected
      ["alpha/list", leaf(ENTITY.entry, "rtIdx5")],  // indexed key out of order
      ["alpha/list", leaf(ENTITY.folder, "rtIdx2")], // listing does not allow a folder
      ["alpha/inner", leaf(ENTITY.single, "solo")],    // subfolder does not allow single
      ["", leaf(ENTITY.single, "rootsolo")],           // root one_none: first accepted
      ["", leaf(ENTITY.single, "rootsolo2")],          // root one_none: second rejected
      ["", leaf(ENTITY.hidden, "roothide")],           // hidden is not allowed at root
      ["alpha", leaf(ENTITY.entry, "east")]            // duplicate key
    ];
    const fast = new Document(input()), full = new Document(input());
    for (const [parent, child] of cases) {
      setIncrementalStructure(true);
      const a = fast.addData("/" + parent, child);
      setIncrementalStructure(false);
      const b = full.addData("/" + parent, child);
      setIncrementalStructure(true);
      expect(a.ok, `${parent} ${child.stave}`).toBe(b.ok);
      if (!a.ok) {
        expect(errorChain(a.error)).toEqual(errorChain(b.error));
      }
    }
    expect(normalize(fast[STORAGE_SNAPSHOT]().data)).toEqual(normalize(full[STORAGE_SNAPSHOT]().data));
  });
});
