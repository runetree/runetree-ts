// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import {INTERNAL_CHILDREN} from "../../src/core/internal.ts";
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {expect,test,vi} from 'vitest';
import {RuneData,RuneTree,RUNETREE_SCHEMA,createInfoJD,DEFAULT_PROCESSING_LIMITS,PROCESSING_LIMIT_CEILINGS,tryCreateRuneTree,tryCreatePortableRuneTree} from '../../src/internal.ts';
import {measureProcessing,processingUsage,resolveProcessingLimits,BATCH_INPUT_KEYS} from '../../src/io/processing-limits.ts';
import {Rune} from '../../src/extend.ts';
const unwrap=r=>{if(!r.ok)throw r.error;return r.value;};
function file(type='str',value='a',roots=1){return { $id:RUNETREE_SCHEMA[0],rtInfo:createInfoJD('limits.rtj'),runeSet:{ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", rtInfo:createInfoJD('limits'),fields:[{id:2,key:'value',type},{id:3,key:'extra',type:'str'}],runes:[{id:1,name:'entry',fields:[2,3],parentIds:[0,1],childIds:[1],dataInfo:true}]},data:Array.from({length:roots},(_,i)=>({rune:1,stave:'root'+i,value}))};}
function recount(doc){const {levels,...actual}=measureProcessing(doc[STORAGE_SNAPSHOT](),PROCESSING_LIMIT_CEILINGS,'document');expect(processingUsage(doc)).toEqual(actual);}
class Doc extends RuneTree {restore(target){return this.prepareRestoreDocumentWithInsertions(target,target.data.flatMap((node)=>[{path:node.stave,create:true}]));} commitRestore(p){return this.commitPreparedRestoration(p);} }
test('limits are immutable, six fields only, detached and independently resolved',()=>{
 expect(Object.keys(DEFAULT_PROCESSING_LIMITS)).toHaveLength(6);expect(Object.isFrozen(DEFAULT_PROCESSING_LIMITS)).toBe(true);
 const input={maxCollectionEntries:2},resolved=resolveProcessingLimits(input);input.maxCollectionEntries=99;expect(resolved.maxCollectionEntries).toBe(2);
 for(const value of [null,[],{other:1},{maxDepth:-1},{maxRecords:0.5},{maxRecords:Infinity},{maxValueNodes:NaN},{maxDepth:PROCESSING_LIMIT_CEILINGS.maxDepth+1}])expect(()=>resolveProcessingLimits(value)).toThrow();
 const getter=vi.fn();expect(()=>resolveProcessingLimits(Object.defineProperty({},'maxRecords',{enumerable:true,get:getter}))).toThrow();expect(getter).not.toHaveBeenCalled();
});
test('default and opt-in record limits accept the boundary and reject one more record', () => {
  const document = file('str', 'a', 75001);
  for (const [count, limits] of [[45000, resolveProcessingLimits()], [75000, resolveProcessingLimits({maxRecords: 75000})]]) {
    expect(limits.maxRecords).toBe(count);
    expect(measureProcessing({...document, data: document.data.slice(0, count)}, limits, 'document').records).toBe(count);
    expect(() => measureProcessing({...document, data: document.data.slice(0, count + 1)}, limits, 'document'))
      .toThrow(/limit\.record-collection/i);
  }
  expect(() => resolveProcessingLimits({maxRecords: 75001})).toThrow();
});
test.each(['maxRecords','maxDepth','maxCollectionEntries','maxStringCodeUnits','maxTotalStringCodeUnits','maxValueNodes'])('%s zero remains meaningful and refuses incompatible input',key=>{
 const value=key==='maxCollectionEntries'?file('ary-num',[1]):file();expect(tryCreateRuneTree(value,{limits:{[key]:0}}).ok).toBe(false);
});
test('default/custom collection and string policies do not leak into shared validators',()=>{
 const jd=new RuneTree(file())[STORAGE_SNAPSHOT](),description=new RuneTree(jd).runeSet;
 const first=new RuneTree(jd,{runeSet:description,limits:{maxStringCodeUnits:128}}),second=new RuneTree(jd,{runeSet:description,limits:{maxStringCodeUnits:512}});
 expect(first.data[0].setKey('value','a'.repeat(200)).ok).toBe(false);expect(second.data[0].setKey('value','a'.repeat(200)).ok).toBe(true);
 expect(description.getField(2).validator.isValue('a'.repeat(1000))).toBe(true);recount(first);recount(second);
 const ary=new RuneTree(file('ary-num',[]),{limits:{maxCollectionEntries:1001}});expect(ary.data[0].setKey('value',Array(1001).fill(0)).ok).toBe(true);expect(ary.data[0].setKey('value',Array(1002).fill(0)).ok).toBe(false);
 const obj=new RuneTree(file('obj-str',{}),{limits:{maxStringCodeUnits:256}});expect(obj.data[0].setKey('value',{['a'.repeat(200)]:'b'.repeat(200)}).ok).toBe(true);recount(obj);
});
test('record totals, final depth, and deletion/replacement accounting stay exact',()=>{
 const doc=new RuneTree(file(),{limits:{maxRecords:3,maxDepth:2}}),root=doc.data[0];
 unwrap(root.addBranch({rune:1,stave:'child',value:'b'}));recount(doc);
 expect(root[INTERNAL_CHILDREN][0].addBranch({rune:1,stave:'deep',value:'c'}).ok).toBe(false);
 unwrap(doc.addData('/',{rune:1,stave:'other',value:'c'}));recount(doc);expect(doc.addData('/',{rune:1,stave:'extra',value:'d'}).ok).toBe(false);
 const removed=unwrap(root.deleteBranch('child'));recount(doc);unwrap(removed.setKey('value','detached'));recount(doc);
 unwrap(root.updateKeys({value:'longer',extra:'x'}));recount(doc);unwrap(root.updateKeys({value:'a'},true));recount(doc);unwrap(doc.deleteBranch('/other'));recount(doc);
});
test('aggregate strings charge UTF-16 occurrences and reject competing prepared commits atomically',()=>{
 class Node extends RuneData{prepare(value){return this.prepareSetKey('value',value);}commit(plan){return this.commitPreparedMutation(plan);}}
 class Document extends RuneTree {createDataNode(...args){return new Node(...args);}}
 const jd=new RuneTree(file('str','a',2))[STORAGE_SNAPSHOT](),base=processingUsage(new RuneTree(jd));
 const doc=new Document(jd,{limits:{maxTotalStringCodeUnits:base.strings+1}}),[first,second]=doc.data;
 const a=unwrap(first.prepare('xx')),b=unwrap(second.prepare('xx'));unwrap(first.commit(a));const before=doc[STORAGE_SNAPSHOT]();
 const rejected=second.commit(b);expect(rejected.ok).toBe(false);expect(rejected.error.code).toBe('processing_limit');expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);recount(doc);
 unwrap(first.setKey('value',''));unwrap(second.setKey('value','😀'));recount(doc);
});
test('unknown batch values and excessive envelopes are bounded before cloning/getters',()=>{
 const doc=new RuneTree(file(),{limits:{maxStringCodeUnits:128}}),root=doc.data[0],before=doc[STORAGE_SNAPSHOT]();
 expect(root.updateKeys({unknown:'x'.repeat(129)}).ok).toBe(false);
 const getter=vi.fn(),patch=Object.fromEntries(Array.from({length:BATCH_INPUT_KEYS+1},(_,i)=>['key'+i,0]));Object.defineProperty(patch,'key0',{enumerable:true,get:getter});
 expect(root.updateKeys(patch).ok).toBe(false);expect(getter).not.toHaveBeenCalled();expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});
test('value-node exact boundary and restored state enforce the owning policy',()=>{
 const jd=new RuneTree(file())[STORAGE_SNAPSHOT](),base=processingUsage(new RuneTree(jd));
 const doc=new Doc(jd,{limits:{maxValueNodes:base.nodes,maxRecords:1}}),before=doc[STORAGE_SNAPSHOT]();
 expect(doc.data[0].setKey('extra','new').ok).toBe(false);expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
 const target=structuredClone(before);target.data.push({...target.data[0],stave:'second',rtInfo:{...target.data[0].rtInfo,name:'second'}});
 expect(doc.restore(target).ok).toBe(false);expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);recount(doc);
 const valid=structuredClone(before);valid.data[0].value='changed';const prepared=unwrap(doc.restore(valid));unwrap(doc.commitRestore(prepared.plan));recount(doc);
 expect(tryCreatePortableRuneTree(jd,{limits:{maxRecords:0}}).ok).toBe(false);
});

test('move, rename, reordering and indexed deletion agree with a full recount',()=>{
 const input=file();input.data[0].branches=[{rune:1,stave:'child_a',value:'a'},{rune:1,stave:'child_b',value:'b'}];
 input.data.push({rune:1,stave:'other',value:'z'});
 const doc=new RuneTree(input,{limits:{maxDepth:2}});
 unwrap(doc.renameBranch('/root0/child_a','long_child_name'));recount(doc);
 unwrap(doc.moveBranch('/root0/long_child_name','/other'));recount(doc);
 unwrap(doc.reorderBranch('/root0/child_b',0));recount(doc);
 const before=doc[STORAGE_SNAPSHOT]();expect(doc.moveBranch('/root0','/other/long_child_name').ok).toBe(false);expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);recount(doc);
 const indexed=file();Object.assign(indexed.runeSet.runes[0], {minCount: 0, maxCount: 0, childKeys: "indexed"});
 indexed.data[0].branches=Array.from({length:11},(_,i)=>({rune:1,stave:'rtIdx'+i,value:'a'}));
 const indexDoc=new RuneTree(indexed);
 while(indexDoc.data[0][INTERNAL_CHILDREN]?.length){unwrap(indexDoc.data[0].deleteBranch("rtIdx0"));recount(indexDoc);}
});
test('restoration retaining a parent removes detached descendants from aggregate accounting',()=>{
 class Restoring extends RuneTree {
  prepare(target){return this.prepareRestoreDocumentWithInsertions(target,[{path:'root0',node:this.data[0]}]);}
  commit(plan){return this.commitPreparedRestoration(plan);}
 }
 const input=file();input.data[0].branches=[{rune:1,stave:'child',value:'a'}];
 const doc=new Restoring(input),removed=doc.data[0][INTERNAL_CHILDREN][0],target=doc[STORAGE_SNAPSHOT]();delete target.data[0].branches;
 const prepared=unwrap(doc.prepare(target));unwrap(doc.commit(prepared.plan));recount(doc);
 unwrap(removed.setKey('extra','not live'));recount(doc);
});
test('vectors obey collection policy and supplementary characters use code units',()=>{
 expect(tryCreateRuneTree(file('vec2',[0,1]),{limits:{maxCollectionEntries:1}}).ok).toBe(false);
 const doc=new RuneTree(file(),{limits:{maxStringCodeUnits:128}}),node=doc.data[0];
 expect(node.setKey('value','😀'.repeat(64)).ok).toBe(true);expect(node.setKey('value','😀'.repeat(65)).ok).toBe(false);recount(doc);
});
test('Description budgets stay fixed and apply even under the largest data profile',()=>{
 const input=file();input.runeSet.fields=Array.from({length:127},(_,i)=>({id:i+2,key:'field'+i,type:'str'}));
 expect(tryCreateRuneTree(input,{limits:PROCESSING_LIMIT_CEILINGS}).ok).toBe(false);
});
test('loading rejects metadata accessors without evaluating them before preflight',()=>{
 const getter=vi.fn(()=>{throw Error('must not execute');}),input=file();
 Object.defineProperty(input,"rtInfo",{enumerable:true,get:getter});
 expect(tryCreateRuneTree(input).ok).toBe(false);expect(getter).not.toHaveBeenCalled();
});
test('oversized scalar file inputs are refused by preflight before ordinary validation',()=>{
 const result=tryCreatePortableRuneTree('x'.repeat(129),{limits:{maxStringCodeUnits:128}});
 expect(result.ok).toBe(false);expect(result.error.code).toBe('processing_limit');
});
test('fixed Description preflight admits simultaneous per-field declaration maxima',()=>{
 const input=file();input.data=[];
 // The largest consistent declaration: 64 maximum-length choices plus a const that is one of them.
 input.runeSet.fields=Array.from({length:126},(_,i)=>({id:i+2,key:'field'+i,type:'str',constraint:{
  enum:Array.from({length:64},(_,n)=>'😀'.repeat(63)+String.fromCharCode(64+n)),const:'😀'.repeat(63)+String.fromCharCode(64)
 }}));
 const inconsistent=structuredClone(input);inconsistent.runeSet.fields[0].constraint.const='😀'.repeat(256);
 expect(tryCreateRuneTree(inconsistent).ok).toBe(false);
 input.runeSet.runes=Array.from({length:63},(_,i)=>({id:i+1,name:'entry'+i,props:Object.fromEntries(Array.from({length:32},(_,n)=>['key'+n,'😀'.repeat(256)]))}));
 expect(tryCreateRuneTree(input).ok).toBe(true);
});
test('native local construction rejects malformed descendants and duplicate sibling keys atomically',()=>{
 const doc=new RuneTree(file()),before=doc[STORAGE_SNAPSHOT]();
 for(const sdChildren of [false,[{rune:1,stave:'child',value:3}],[{rune:1,stave:'same',value:'a'},{rune:1,stave:'same',value:'b'}]]){
  expect(doc.data[0].addBranch({rune:1,stave:'added',value:'a',branches: sdChildren}).ok).toBe(false);expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);recount(doc);
 }
});
test('custom factories keep complete subtree inputs and prototype overrides keep full parent views',()=>{
 const received=[],input=file();input.data[0].branches=[{rune:1,stave:'child',value:'a'}];
 class FullFactory extends RuneTree {createDataNode(data,...args){received.push(structuredClone(data));return super.createDataNode(data,...args);}}
 const original=Rune.prototype.assertStruct;let inspected=0;
 const spy=vi.spyOn(Rune.prototype,'assertStruct').mockImplementation(function(data,parent){
  if(parent&&parent.rune!==0){expect(parent.value).toBe('a');inspected++;}
  return original.call(this,data,parent);
 });
 try{const doc=new FullFactory(input);expect(received[0].branches).toHaveLength(1);expect(inspected).toBeGreaterThan(0);recount(doc);}
 finally{spy.mockRestore();}
});
