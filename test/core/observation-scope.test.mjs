// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {beginTreeObservation, commitObservation, subscribeStave, subscribeTree} from "../../src/tree/observation.ts";

const docMeta = {property: "rtInfo", before: {name: "a"}, after: {name: "b"}};

test("a stave keeps its registration while either own or child listeners remain", () => {
  const tree = {}, node = {}, events = [];
  const stopOwn = subscribeStave(node, () => events.push("own"), false),
    stopChildren = subscribeStave(node, () => events.push("children"), true);
  stopOwn();
  commitObservation(tree, "mutation", [], new Map([[node, false]]));
  expect(events).toEqual(["children"]);
  stopChildren();
  commitObservation(tree, "mutation", [], new Map([[node, false]]));
  commitObservation(tree, "mutation", [], new Map([[node, true]]));
  expect(events).toEqual(["children"]);
});

test("transaction document metadata is attached to the last effect unless that effect is a restore", () => {
  const tree = {}, batches = [], restore = Object.freeze({operation: "restore", nodes: []});
  subscribeTree(tree, (batch) => batches.push(batch));

  let end = beginTreeObservation(tree);
  commitObservation(tree, "mutation", [restore], new Map());
  end(true, docMeta);
  expect(batches).toHaveLength(1);
  expect(batches[0].kind).toBe("transaction");
  expect(batches[0].effects).toEqual([restore]);
  expect(batches[0].effects[0].metadata).toBeUndefined();

  end = beginTreeObservation(tree);
  commitObservation(tree, "mutation", [restore, {operation: "setKey", path: "/x", metadata: []}], new Map());
  end(true, docMeta);
  expect(batches[1].effects[0]).toEqual(restore);
  expect(batches[1].effects[1].metadata).toEqual([docMeta]);
  expect(Object.isFrozen(batches[1].effects[1])).toBe(true);
});
