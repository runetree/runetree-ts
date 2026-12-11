// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {ESLint} from "eslint";
import tseslint from "typescript-eslint";
import {commitObservation, subscribeTree, subscribeStave, setCommitRecorder,
  setObservationErrorHandler, captureMutationObservation, captureRestorationObservation, captureSubtree} from "../../src/tree/observation.ts";

import {INTERNAL_CHILDREN} from "../../src/core/internal.ts";

const effect = () => ({operation: "restore", nodes: []});

test("recorder reentrancy queues commits before resolving delivery registrations", () => {
  const tree = {}, node = {}, events = [];
  let stop;
  setCommitRecorder(tree, batch => {
    events.push(`record${batch.revision}`);
    if (batch.revision === 1) {
      commitObservation(tree, "mutation", [effect()], new Map([[node, true]]));
      stop = subscribeStave(node, () => events.push("stave"), false);
    }
  });
  subscribeTree(tree, batch => {
    events.push(`tree${batch.revision}`);
    if (batch.revision === 1) stop();
  });
  commitObservation(tree, "mutation", [effect()], new Map([[node, true]]));
  expect(events).toEqual(["record1", "record2", "tree1", "stave", "tree2"]);
});

test("delivery survives failing recorders, listeners and error handlers", () => {
  const tree = {}, events = [];
  setObservationErrorHandler(tree, cause => { events.push(cause); throw Error("handler"); });
  setCommitRecorder(tree, () => { throw "recorder"; });
  subscribeTree(tree, () => { throw "listener"; });
  subscribeTree(tree, batch => events.push(batch.revision));
  commitObservation(tree, "mutation", [effect()], new Map());
  commitObservation(tree, "mutation", [effect()], new Map());
  expect(events).toEqual(["recorder", "listener", 1, "recorder", "listener", 2]);
});

test("unobserved attached edits advance the next published revision", () => {
  const tree = {}, node = {}, batches = [];
  const notify = captureMutationObservation(tree, true, node, {changesData: true, metadata: []});
  notify();
  subscribeTree(tree, batch => batches.push(batch));
  commitObservation(tree, "mutation", [effect()], new Map());
  expect(batches[0].revision).toBe(2);
});

test("insertion captures after the write without evaluating original snapshot getters", () => {
  const tree = {data: []}, batches = [];
  subscribeTree(tree, batch => batches.push(batch));
  const plan = {operation: "addChild", changesData: true, metadata: [], index: 0,
    get after() { throw Error("original after must stay lazy"); }};
  const notify = captureMutationObservation(tree, true, tree, plan);
  const snapshot = {stave: "inserted", rune: 1, value: "at commit"};
  tree.data.push({path: "/inserted", stave: "inserted", [captureSubtree]: () => structuredClone(snapshot)});
  notify();
  snapshot.value = "later";
  const inserted = batches[0].effects[0];
  expect(inserted.after.value).toBe("at commit");
  expect(inserted.after).toBe(inserted.after);
  expect(Object.isFrozen(inserted.after)).toBe(true);
  expect(inserted.to).toEqual({path: "/inserted", parentPath: "/", key: "inserted", index: 0});
});

test("observation helpers stay within unsuppressed complexity and length limits", async () => {
  const linter = new ESLint({overrideConfigFile: true, allowInlineConfig: false, overrideConfig: [{
    files: ["**/*.ts"], languageOptions: {parser: tseslint.parser}, rules: {
      complexity: ["error", 20],
      "max-lines-per-function": ["error", {max: 50, skipBlankLines: true, skipComments: true}],
      "max-lines": ["error", {max: 500, skipBlankLines: true, skipComments: true}]
    }
  }]});
  const results = await linter.lintFiles(["src/tree/observation-state.ts", "src/tree/observation-delivery.ts", "src/tree/observation-mutation.ts",
    "src/tree/observation-restoration.ts", "src/tree/observation.ts"]);
  expect(results.flatMap(({filePath, messages}) => messages.map(message => ({filePath, ...message})))).toEqual([]);
});

function restorationFixture() {
  const makeNode = key => ({stave: key, path: key, value: key, [INTERNAL_CHILDREN]: [],
    [captureSubtree](descendants) {
      expect(descendants).toBe(false);
      return {stave: this.stave, rune: 1, value: this.value};
    }});
  const parent = makeNode("parent"), first = makeNode("first"), second = makeNode("second");
  first.path = "parent.first"; second.path = "parent.second";
  parent[INTERNAL_CHILDREN].push(first, second);
  return {parent, first, second, makeNode, tree: {data: [parent], rtInfo: {name: "document"}, lang: ["en"]}};
}

test("restoration reorder routes children and retains identity/effect order", () => {
  const {tree, parent, first, second} = restorationFixture(), events = [], batches = [], origin = {};
  subscribeTree(tree, batch => { batches.push(batch); events.push("tree"); });
  subscribeStave(parent, () => events.push("parent children"), true);
  subscribeStave(parent, () => events.push("parent own"), false);
  subscribeStave(first, () => events.push("first own"), false);
  const notify = captureRestorationObservation(tree, origin);
  parent[INTERNAL_CHILDREN].reverse();
  notify();
  expect(events).toEqual(["tree", "parent children"]);
  expect(batches[0].effects.map(effect => effect.node)).toEqual([first, second]);
  expect(batches[0].effects.map(effect => [effect.from.index, effect.to.index])).toEqual([[0, 1], [1, 0]]);
  expect(batches[0].origin).toBe(origin);
  expect(batches[0].effects.every(effect => effect.origin === origin)).toBe(true);
});

test("restoration removals precede additions, snapshots detach and document effect comes last", () => {
  const {tree, parent, first, second, makeNode} = restorationFixture(), batches = [];
  subscribeTree(tree, batch => batches.push(batch));
  const notify = captureRestorationObservation(tree, undefined), added = makeNode("added");
  added.path = "parent.added";
  parent[INTERNAL_CHILDREN].splice(0, 1, added);
  second.value = "restored";
  tree.rtInfo = {name: "renamed", extra: {value: 1}};
  tree.lang = ["fr"];
  notify();
  second.value = "later";
  const effects = batches[0].effects;
  expect(effects.map(effect => effect.node)).toEqual([first, second, added, undefined]);
  expect(effects[0].to).toBeUndefined();
  expect(effects[2].from).toBeUndefined();
  expect(effects[1].before.value).toBe("second");
  expect(effects[1].after.value).toBe("restored");
  expect(effects[1].after).toBe(effects[1].after);
  expect(Object.isFrozen(effects[1].after)).toBe(true);
  expect(effects[3].before).toEqual({name: "document", lang: ["en"]});
  expect(effects[3].after).toEqual({name: "renamed", extra: {value: 1}, lang: ["fr"]});
  expect(Object.isFrozen(effects[3].after.extra)).toBe(true);
  expect(Object.hasOwn(batches[0], "origin")).toBe(false);
  expect(effects.every(effect => !Object.hasOwn(effect, "origin"))).toBe(true);
});

test("restoration path-only changes signal without publishing or advancing revision", () => {
  const {tree, first} = restorationFixture(), batches = [], signals = [];
  subscribeTree(tree, batch => batches.push(batch));
  subscribeStave(first, () => signals.push("first"), false);
  captureRestorationObservation(tree, undefined)();
  const notify = captureRestorationObservation(tree, undefined);
  first.path = "changed.path";
  notify();
  expect(signals).toEqual(["first"]);
  expect(batches).toEqual([]);
  commitObservation(tree, "mutation", [effect()], new Map());
  expect(batches[0].revision).toBe(1);
});
