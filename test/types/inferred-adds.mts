// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {typedRuneSet, createInfoJD, RuneTree, RuneData, tryCreateRuneTree, tryParsePortableRuneTree,
  tryInstantiateDataDocument, RUNETREE_SCHEMA, type SchemaDocument, type RuneSetJD,
  type Result, type TypedRuneData, type ModelOfRuneSet, type IRune, type IRuneData, type RuneDataJD,
  type RuneTreeJD} from 'runetree';
import {isNativeData, type PreparedMutation} from 'runetree/extend';

const schemaId: string = RUNETREE_SCHEMA;
// Builder-declared forms of these contracts are checked in runetree-utils (test/builder/types/inferred-adds.mts).
const rules = typedRuneSet({rtInfo: createInfoJD('taskRules'), fields: [
  {id: 2, key: 'done', type: 'bool', required: true},
  {id: 3, key: 'name', type: 'str', required: true, constraint: {minLength: 1, maxLength: 64}},
  {id: 4, key: 'note', type: 'str', constraint: {minLength: 1, maxLength: 64}},
  {id: 5, key: 'title', type: 'str', required: true, constraint: {minLength: 1, maxLength: 64}},
  {id: 6, key: 'url', type: 'str', required: true, constraint: {minLength: 1, maxLength: 64}}
], runes: [
  {id: 1, name: 'picture', parentIds: [3], fields: [6]},
  {id: 2, name: 'task', parentIds: [3], fields: [2, 4, 5]},
  {id: 3, name: 'taskList', fields: [3], childIds: [1, 2], childKeys: 'indexed'}
]});
type Model = ModelOfRuneSet<typeof rules>;
declare const unknownDocument: RuneTreeJD;
// @ts-expect-error untrusted/general input cannot gain a model just from an explicit type argument
new RuneTree<Model>(unknownDocument);
const tree = new RuneTree(rules);
const rootStaves: string[] = tree.getRootStaves();
const list = tree.addBranch('/', {rune: 'taskList', stave: 'weekend', name: 'Weekend'}).unwrap();
const inferredList: TypedRuneData<Model, 'taskList'> = list;
const listName: string = list.getKey('name').unwrap();
const task = list.addBranch({rune: 'task', stave: 'rtIdxN', title: 'Buy milk', done: false}).unwrap();
const inferredTask: TypedRuneData<Model, 'task'> = task;
isNativeData(tree);
isNativeData(task);
const done: boolean = task.getKey('done').unwrap();
const note: string | undefined = task.getKey('note').unwrap();
const name: 'task' = task.rune;
const id: number = task.toRTJ().rune;
const snapshotDone: boolean = task.toRTJ().done;
// @ts-expect-error snapshots retain the known fields rather than an arbitrary-key index signature
task.toRTJ().url;
// @ts-expect-error the record data view also retains known fields
task.data.url;
task.setKey('done', true);
task.deleteKey('note');
// @ts-expect-error wrong field value
task.setKey('done', 'yes');
// @ts-expect-error unknown field
task.getKey('url');
// @ts-expect-error required field cannot be removed
task.deleteKey('done');
// @ts-expect-error patch retains field types
task.updateKeys({done: 'no'});
list.updateBranch('rtIdx0', {rune: 'task', stave: 'rtIdx0', done: true});
list.updateBranch(0, {rune: 'task', done: true});
list.deleteBranch(0);
// @ts-expect-error variant-specific patch is checked
list.updateBranch('rtIdx0', {rune: 'task', done: 'no'});
tree.updateBranch('/weekend/rtIdx0', {rune: 'task', done: true});
tree.updateBranch('/weekend/rtIdx0', {rune: 'task', stave: 'rtIdx0', done: true});
tree.manage((draft) => {
  draft.reorder('/weekend/rtIdx0', 0);
});
// @ts-expect-error node.remove alias has been removed in favor of deleteBranch
list.remove('rtIdx0');
// @ts-expect-error canonicalPath has been removed; path always starts with /
task.canonicalPath;
// @ts-expect-error wrong insert variant
tree.addBranch('/weekend', {rune: 'task', stave: 'rtIdxN', url: 'photo'});
// @ts-expect-error unknown rune
tree.addBranch('/', {rune: 'unknown', stave: 'record'});
// @ts-expect-error non-root rune
tree.addBranch('/', {rune: 'task', stave: 'record', title: 'Task', done: false});
// @ts-expect-error extra field
tree.addBranch('/', {rune: 'taskList', stave: 'otherList', name: 'Other', typo: true});
tree.addBranch('/', {rune: 'taskList', stave: 'nested', name: 'Nested', branches: [
  // @ts-expect-error nested extra field
  {rune: 'task', stave: 'rtIdx0', title: 'Task', done: false, typo: true},
]});
// @ts-expect-error returned node is no longer a boolean
const oldResult: Result<boolean> = tree.addBranch('/', {rune: 'taskList', stave: 'other', name: 'Other'});

const literalRules = typedRuneSet({rtInfo: createInfoJD('literalRules'),
  fields: [{id: 2, key: 'done', type: 'bool', required: true}],
  runes: [{id: 7, name: 'entry', fields: [2]}],
});
const literalTree = new RuneTree(literalRules);
const numericNode = literalTree.addBranch('/', {rune: 7, stave: 'entry', done: false}).unwrap();
const literalName: 'entry' = numericNode.rune;
const literalId: 7 = numericNode.toRTJ().rune;
// @ts-expect-error explicit numeric ID still checks the associated fields
literalTree.addBranch('/', {rune: 7, stave: 'entry', done: 'no'});
// @ts-expect-error unknown numeric ID
literalTree.addBranch('/', {rune: 8, stave: 'entry', done: false});
const generalRules: RuneSetJD = rules;
const general = new RuneTree(generalRules);
const generalNode: IRuneData = general.addBranch('/', {rune: 3, stave: 'general', name: 'General'}).unwrap();
const emptyParents = new RuneTree(typedRuneSet({rtInfo: createInfoJD('emptyParents'), fields: [], runes: [{id: 1, name: 'entry'}]}));
emptyParents.addBranch('/', {rune: 'entry', stave: 'entry'});
const rootAlias = new RuneTree(typedRuneSet({rtInfo: createInfoJD('rootAlias'), fields: [], runes: [{id: 1, name: 'entry'}]}));
rootAlias.addBranch('/', {rune: 'entry', stave: 'entry'});
const impliedParent = new RuneTree(typedRuneSet({rtInfo: createInfoJD('impliedParent'), fields: [], runes: [
  {id: 1, name: 'entry', parentIds: [2]}, {id: 2, name: 'folder', childIds: [1]},
]}));
// @ts-expect-error an explicit empty parent declaration receives its inbound branch permission, not an extra root permission
impliedParent.addBranch('/', {rune: 'entry', stave: 'entry'});

const byPath = tree.getBranch('/weekend/rtIdx0').unwrap();
if (!Array.isArray(byPath) && byPath.isRune('task')) {
  const read: boolean = byPath.getKey('done').unwrap();
  // @ts-expect-error path narrowing must preserve write checks
  byPath.setKey('done', 1);
  void read;
}
tree.findAll('task')[0]?.setKey('done', true);
// @ts-expect-error search retains field types
tree.findAll('task')[0]?.setKey('done', 'no');
tree.walk(node => {
  if (node.isRune('task')) {
    // @ts-expect-error visitor does not leak general mutation methods
    node.setKey('done', 'no');
  }
});
tree.subscribe(batch => {
  const node = batch.effects[0]?.nodes[0];
  if (node?.isRune('task')) {
    // @ts-expect-error commit node references retain the tree model
    node.setKey('done', 'no');
  }
});
tree.manage(draft => {
  const added = draft.addBranch('/weekend', {rune: 'task', stave: 'rtIdxN', title: 'Draft', done: false});
  added.setKey('done', true);
  // @ts-expect-error typed draft insertion rejects wrong values
  draft.addBranch('/weekend', {rune: 'task', stave: 'rtIdxN', title: 'Draft', done: 'yes'});
  // @ts-expect-error no unchecked escape through draft.tree
  draft.tree.addBranch('/weekend', {rune: 'task', stave: 'rtIdxN', title: 'Draft', done: 'yes'});
  // @ts-expect-error returned draft node retains its model
  added.setKey('done', 'yes');
  const found = draft.get('/weekend/rtIdx0');
  if (found.isRune('task')) {
    // @ts-expect-error retrieved draft node retains its model
    found.setKey('done', 'yes');
  }
  const removed = draft.deleteBranch('/weekend/rtIdx0');
  void removed;
});
const factory = tryCreateRuneTree(rules).unwrap();
const factoryTask = factory.addBranch('/weekend', {rune: 'task', stave: 'rtIdxN', title: 'Factory', done: false}).unwrap();
const factoryDone: boolean = factoryTask.getKey('done').unwrap();
const loaded = tryParsePortableRuneTree('{}', {expect: rules}).unwrap();
// @ts-expect-error expected-schema loaders retain input checking
loaded.addBranch('/weekend', {rune: 'task', stave: 'rtIdxN', title: 'Loaded', done: 'no'});
declare const schemaDoc: SchemaDocument;
const instantiated = tryInstantiateDataDocument(schemaDoc, [], {expect: rules}).unwrap();
// @ts-expect-error schema instantiation with typed expect retains input checking
instantiated.addBranch('/weekend', {rune: 'task', stave: 'rtIdxN', title: 'Init', done: 'no'});

// Extensions still inherit the real runtime class, its protected factories and general default model.
class CustomNode extends RuneData {
  protected override prepareAddBranch(data: RuneDataJD): Result<PreparedMutation<IRuneData>> {
    return super.prepareAddBranch(data);
  }
}
class CustomTree extends RuneTree {
  protected override createDataNode(data: RuneDataJD, rune: IRune, parent?: RuneData): RuneData {
    return new CustomNode(data, rune, parent);
  }
  protected override prepareAddRoot(data: RuneDataJD): Result<PreparedMutation<IRuneData>> {
    return super.prepareAddRoot(data);
  }
}
const extension = new CustomTree(rules);
void [schemaId, rootStaves, inferredList, listName, inferredTask, done, note, name, id, factoryDone, extension, literalName, literalId, generalNode, snapshotDone];
