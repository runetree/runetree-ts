// Staged as qualification/bounded.test.mjs by qualify-bounded.mjs; never included by ordinary core tests.
import assert from "node:assert/strict";
import {readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {test, expect, vi} from "vitest";
import * as runtime from "runetree-under-test";
import {pathToFileURL} from "node:url";
import {createAdapter} from "./adapter.mjs";
import {actions, load, targetIdentity} from "./actions.mjs";
import {planExample, registerExample} from "./registration.mjs";

const read = file => JSON.parse(readFileSync(file, "utf8"));
const job = read(process.env.RTJ_CONTRACT_JOB);
// The neutral suite is read from the bound public-schemas checkout, never copied or rewritten.
const suite = file => import(pathToFileURL(path.join(job.rtjRoot, "conformance/suite", file)).href);
const {readFixtures} = await suite("fixtures.mjs"), {loadCases} = await suite("lib.mjs");
const selection = readFixtures(job.manifest, job.manifestSha256);
vi.useFakeTimers(); vi.setSystemTime(1800000000000);
const context = await loadCases(selection.root, {contractRoot: job.rtjRoot}), adapter = createAdapter(runtime, context);
const mutations = read(job.mutations).mutations, boundaries = read(job.boundaries);
const mutationActions = actions.filter(action => action.name !== "load, navigate and export/reload");
assert.deepEqual([...new Set(mutations.map(row => row.action))].sort(), mutationActions.map(action => action.name).sort(), "Every mutation action must have an explicit regression");
assert.equal(new Set(mutations.map(row => JSON.stringify([row.file,row.action,row.target]))).size, mutations.length);
assert.equal(runtime.VERSION, job.packageVersion);
for (const entry of context.manifest.cases) test("baseline :: " + entry.id, () => expect(adapter.assess(entry).actual).toBe(entry.expected));
const roundtrip = actions.filter(action => action.name === "load, navigate and export/reload");
assert.equal(roundtrip.length, 1);
for (const example of selection.examples) {
  const plan = planExample(readFileSync(example.absolute, "utf8"), example.path, roundtrip);
  registerExample(plan, (name, run) => test(example.path + " :: " + name, run));
}
for (const row of mutations) test(`mutation :: ${row.action} :: ${row.file} :: ${JSON.stringify(row.target)}`, () => {
  assert.ok(row.covers, "Selection needs a coverage rationale");
  const example = selection.examples.find(example => path.basename(example.path) === row.file);
  assert.ok(example, "Selected example must be in the pinned fixtures");
  const input = read(example.absolute), original = structuredClone(input), doc = load(input);
  const action = actions.find(action => action.name === row.action);
  // Only reselect this checked-in identity on this small example, never expand the matrix.
  const selected = action.selectAll(doc).find(candidate => JSON.stringify(targetIdentity(candidate)) === JSON.stringify(row.target));
  assert.ok(selected, "Explicit target is no longer eligible; review the regression selection");
  action.run(doc, selected);
  expect(input).toEqual(original);
});
const modes = ["set", "merge", "replace", "document"];
test("structure :: root count boundaries above one", () => {
  const input = read(job.baseFixture);
  Object.assign(input.runeSet.runes[0], {minCount: 2, maxCount: 3});
  input.data.push({...input.data[0], stave: "second"});
  const doc = runtime.tryCreatePortableRuneTree(input).unwrap();
  expect(doc.addBranch("/", {rune: 1, stave: "third", title: "Third"}).ok).toBe(true);
  let before = doc.toRTJ();
  expect(doc.addBranch("/", {rune: 1, stave: "fourth", title: "Fourth"}).ok).toBe(false);
  expect(doc.toRTJ()).toEqual(before);
  expect(doc.deleteBranch("/third").ok).toBe(true);
  before = doc.toRTJ();
  expect(doc.deleteBranch("/second").ok).toBe(false);
  expect(doc.toRTJ()).toEqual(before);
  expect(runtime.tryCreatePortableRuneTree(before).unwrap().toRTJ()).toEqual(before);
});
for (const [label,sourceCount,destinationCount] of [["source minimum",1,1],["destination maximum",2,2]]) test("structure :: move rejects at " + label, () => {
  const input = read(job.baseFixture);
  input.runeSet.runes[0].childIds = [2];
  input.runeSet.runes.push({id:2,name:"leaf",fields:[2],parentIds:[1],minCount:1,maxCount:2});
  const children = count => Array.from({length:count},(_,index) => ({rune:2,stave:`leaf_${index}`,title:"Leaf"}));
  input.data = [{rune:1,stave:"source",title:"Source",branches:children(sourceCount)}, {rune:1,stave:"destination",title:"Destination",branches:children(destinationCount).map((node,index) => ({...node,stave:`other_${index}`}))}];
  const doc = runtime.tryCreatePortableRuneTree(input).unwrap(), before = doc.toRTJ();
  expect(doc.moveBranch("/source/leaf_0", "/destination").ok).toBe(false);
  expect(doc.toRTJ()).toEqual(before);
});
test("structure :: incompatible parent rejects atomically", () => {
  const input = read(job.baseFixture);
  input.data.push({...input.data[0], stave:"second"});
  const doc = runtime.tryCreatePortableRuneTree(input).unwrap(), before = doc.toRTJ();
  expect(doc.moveBranch("/second", "/catalog").ok).toBe(false);
  expect(doc.toRTJ()).toEqual(before);
});
for (const row of boundaries) for (const mode of modes) test(`boundary :: ${row.id} :: ${mode}`, () => {
  const input = read(job.baseFixture);
  input.runeSet.fields.push({id: 3, key: "checked", type: row.type, constraint: row.constraint});
  input.runeSet.runes[0].fields.push(3);
  const doc = runtime.tryCreatePortableRuneTree(input).unwrap(), node = doc.data[0];
  const write = value => mode === "set" ? node.setKey("checked", value)
    : mode === "merge" ? node.updateKeys({title: "Changed", checked: value})
      : mode === "replace" ? node.updateKeys({...node.toRTJ(), checked: value}, true)
        : doc.updateBranch(node.path, {...node.toRTJ(), checked: value});
  for (const value of row.accept) {
    expect(write(structuredClone(value)).ok, JSON.stringify(value)).toBe(true);
    expect(node.getKey("checked").unwrap()).toEqual(value);
    const saved = doc.toRTJ();
    expect(runtime.tryCreatePortableRuneTree(saved).unwrap().toRTJ()).toEqual(saved);
  }
  for (const value of row.reject) {
    const before = doc.toRTJ();
    expect(write(structuredClone(value)).ok, JSON.stringify(value)).toBe(false);
    expect(doc.toRTJ(), "Rejected writes must leave the whole document unchanged").toEqual(before);
    const bad = structuredClone(before); bad.data[0].checked = value;
    expect(runtime.tryCreatePortableRuneTree(bad).ok, "Stored values must reject too").toBe(false);
  }
});
writeFileSync(job.expectedFile, JSON.stringify({baseline: context.manifest.cases.length, examples: selection.examples.length,
  mutations: mutations.length, mutationFamilies: mutationActions.length, boundaryScenarios: boundaries.length, boundaryChecks: boundaries.length * modes.length,
  structuralBoundaries: ["root count min=2/max=3", "move source minimum", "move destination maximum", "incompatible parent"],
  contractTotal: context.manifest.cases.length + 2 * selection.examples.length + mutations.length + boundaries.length * modes.length + 4,
  mutationCoverage: mutations, boundaryCoverage: boundaries.map(({id,type,constraint}) => ({id,type,constraint}))}, null, 2));

