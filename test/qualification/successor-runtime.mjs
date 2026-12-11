// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {RuneData,RuneTree,tryCreateRuneSet,createInfoJD,RUNE_SET_SCHEMA,tryParsePortableRuneTree,VERSION} from 'runetree';
import {isNativeData,isNativeDefinition} from 'runetree/extend';
import {EditorDocument} from './editor-document.js';

const canonicalRuneSet=(name,fields,runes)=>tryCreateRuneSet({$id:RUNE_SET_SCHEMA,rtInfo:createInfoJD(name),fields,runes}).unwrap();

assert.equal(VERSION,createRequire(import.meta.url)('runetree/package.json').version);
assert.equal(createRequire(import.meta.url)('runetree').RuneTree,RuneTree);
const rules=canonicalRuneSet("successorTasks", [
  {id: 2, key: "done", type: "bool", required: true},
  {id: 3, key: "name", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}}
], [
  {id: 1, name: "folder", fields: [3], childIds: [2], dataInfo: true, childKeys: "indexed"},
  {id: 2, name: "task", parentIds: [1], fields: [2], dataInfo: true}
]);
const tree=new RuneTree(rules);
assert.equal(isNativeDefinition(rules),true);assert.equal(isNativeData(tree),true);
const left=tree.addBranch('/',{rune:'folder',stave:'left',name:'Left'}).unwrap();
const right=tree.addBranch('/',{rune:'folder',stave:'right',name:'Right'}).unwrap();
const task=left.addBranch({rune:'task',stave:'rtIdxN',done:false}).unwrap();
const sibling=left.addBranch({rune:'task',stave:'rtIdxN',done:true}).unwrap();
assert.ok(task instanceof RuneData);assert.equal(left.getBranch(0).unwrap(),task);
const created=task.rtInfo.created,uuid=task.rtInfo.uniqId;
assert.equal(tree.moveBranch('/left/rtIdx0','/right').unwrap(),true);
assert.equal(right.getBranch(0).unwrap(),task);assert.equal(left.getBranch(0).unwrap(),sibling);
assert.equal(task.rtInfo.created,created);assert.equal(task.rtInfo.uniqId,uuid);
assert.equal(tree.renameBranch('/right','renamed').unwrap(),true);assert.equal(task.path,'/renamed/rtIdx0');
const before=JSON.stringify(tree.toRTJ());let batches=0;tree.subscribe(()=>batches++);
assert.equal(tree.manage(draft=>{draft.move('/renamed/rtIdx0','/left');draft.set('/left/rtIdx1','done','invalid');}).ok,false);
assert.equal(JSON.stringify(tree.toRTJ()),before);assert.equal(batches,0);assert.equal(right.getBranch(0).unwrap(),task);
assert.equal(task.setKey('done','invalid').ok,false);assert.equal(JSON.stringify(tree.toRTJ()),before);
const opened=tryParsePortableRuneTree(before,{expect:rules.toRTJ()}).unwrap();
assert.deepEqual(opened.toRTJ(),tree.toRTJ());assert.notEqual(opened.getBranch('/renamed/0').unwrap(),task);

class CustomNode extends RuneData {
  createDataNode(...args){return new CustomNode(...args);}
}
class CustomTree extends RuneTree {
  createDataNode(...args){return new CustomNode(...args);}
}
const custom=new CustomTree(rules.toRTJ());
const parent=custom.addBranch('/',{rune:'folder',stave:'custom',name:'Custom'}).unwrap();
const child=parent.addBranch({rune:'task',stave:'rtIdxN',done:false}).unwrap();
assert.ok(parent instanceof CustomNode && child instanceof CustomNode);
assert.equal(isNativeData(custom),false);
assert.equal(custom.renameBranch('/custom','changed').unwrap(),true);assert.equal(parent.getBranch(0).unwrap(),child);
const editor=new EditorDocument(tree.toRTJ());
const original=editor.toRTJ();editor.getBranch('/renamed/0').unwrap().setKey('done',true).unwrap();
assert.equal(editor.restore(original).unwrap(),true);assert.deepEqual(editor.toRTJ().data,original.data);
console.log('Node-valued adds, runtime identity, indexed moves, metadata, rollback, reload, custom factories and actual editor restoration passed.');
