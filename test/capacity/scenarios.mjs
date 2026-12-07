// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Shared by correctness tests, the isolated Node runner, and the browser harness.
export function capacityInput(api, options = {}) {
  const {roots = 1, depth = 1, fanout = 1, payloadChars = 0,
    unicode = false, metadata = false, maxNodes = 10000} = options;
  for (const [name, value] of Object.entries({roots, depth, fanout, payloadChars, maxNodes})) {
    if (!Number.isInteger(value) || value < 0) throw new Error(`Invalid ${name}`);
  }
  if (depth < 1 || depth > 256 || payloadChars > 299) throw new Error("Scenario exceeds fixture bounds");
  let count = 0;
  const node = level => {
    if (++count > maxNodes) throw new Error(`Scenario exceeds ${maxNodes} nodes`);
    const record = {rune: 1, stave: `node_${count}`, title: "Node",
      text: (unicode ? "漢" : "x").repeat(payloadChars)};
    if (level < depth && fanout) record.branches = Array.from({length: fanout}, () => node(level + 1));
    if (metadata) record.rtInfo = api.createInfoJD(record.stave, true);
    return record;
  };
  return { $id: api.RUNETREE_SCHEMA[0], rtInfo: api.createInfoJD("capacity.json"),
    runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", rtInfo: api.createInfoJD("capacity_description"),
      fields: [{id: 2, key: "title", type: "str", constraint: {maxLength: 63}, required: true},
        {id: 3, key: "text", type: "str", constraint: {maxLength: 299}}],
      runes: [{id: 1, name: "node", fields: [2, 3], parentIds: [0, 1], childIds: [1], dataInfo: metadata}]},
    data: Array.from({length: roots}, () => node(1))};
}

export const capacityScenarios = [
  {name: "roots-100", roots: 100},
  {name: "QVZax53VTDqsSF9Rcixz8A", roots: 1000},
  {name: "pYUiX3KwS12kXr6xVmlVEg", roots: 5000},
  {name: "roots-10000", roots: 10000},
  {name: "text-1000", roots: 1000, payloadChars: 256},
  {name: "unicode-1000", roots: 1000, payloadChars: 256, unicode: true},
  {name: "metadata-1000", roots: 1000, payloadChars: 256, metadata: true},
  {name: "depth-32", roots: 8, depth: 32, payloadChars: 64},
  {name: "branching-4", roots: 1, depth: 6, fanout: 4, payloadChars: 64}
];

export function measureCapacity(api, scenario, readHeap = () => undefined) {

  const input = capacityInput(api, scenario);
  let nodes = 0, depth = 0;
  // Counted here rather than through library internals (childTreeDepth is not part of the package exports).
  const count = (records, level) => {
    depth = Math.max(depth, level);
    for (const r of records) { nodes++; if (r.branches) count(r.branches, level + 1); }
  };
  count(input.data, 1);
  const metrics = {};
  const timed = (name, action) => {
    const start = performance.now();
    const value = action();
    metrics[name] = performance.now() - start;
    return value;
  };
  const heapBefore = readHeap();
  const text = JSON.stringify(input);
  const parsed = timed("parseMs", () => JSON.parse(text));
  const doc = timed("constructMs", () => new api.RuneTree(parsed));
  const heapAfterConstruction = readHeap();
  const lastKey = doc.data.at(-1).stave;
  const lookup = timed("lookupMs", () => doc.getBranch("/" + lastKey));
  if (!lookup.ok) throw lookup.error;
  const edit = timed("editMs", () => lookup.value.setKey("title", "Changed"));
  if (!edit.ok) throw edit.error;
  const exported = timed("exportMs", () => doc.toRTJ());
  const utf8Bytes = timed("utf8MeasureMs", () => new TextEncoder().encode(JSON.stringify(exported)).byteLength);
  const serialized = timed("stringifyMs", () => JSON.stringify(exported));
  timed("reloadMs", () => new api.RuneTree(JSON.parse(serialized)));
  return {name: scenario.name, roots: input.data.length, nodes, depth,
    utf8Bytes,
    heapBefore, heapAfterConstruction,
    heapDelta: heapBefore === undefined || heapAfterConstruction === undefined ? undefined : heapAfterConstruction - heapBefore,
    ...metrics};
}
