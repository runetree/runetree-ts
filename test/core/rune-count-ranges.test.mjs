// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from 'vitest';
import {RuneSet, RuneTree, defineRuneSet, createInfoJD, RUNETREE_SCHEMA,
 tryCreatePortableRuneTree, tryParsePortableRuneTree} from '../../src/index.ts';
import {resolveRuneSetRules} from '../../src/extend.ts';
import {setIncrementalStructure} from '../../src/tree/structure.ts';
import {createEveryNode} from '../restoration.fixture.mjs';
const unwrap=r=>{if(!r.ok)throw r.error;return r.value;};
const set=runes=>new RuneSet({rtInfo:createInfoJD('count_ranges'),fields:[],runes});
const nodes=(n,rune=1,indexed=false)=>Array.from({length:n},(_,i)=>({rune,stave:indexed?`rtIdx${i}`:`entry_${i}`}));
const doc=(s,data)=>({$id:RUNETREE_SCHEMA[0],rtInfo:createInfoJD('count_ranges.rtj'),runeSet:s.toRTJ(),data});

test.each([[2,5],[3,3],[2,0],[0,2]])('inclusive count range %i..%i at roots and nested parents',(minCount,maxCount)=>{
 for(const childKeys of ['named','indexed']) {
  const s=set([{id:1,name:'parent',childKeys,childIds:[2]}, {id:2,name:'entry',parentIds:[1],minCount,maxCount}]);
  for(let count=0;count<=6;count++) {
   const input=doc(s,[{rune:1,stave:'parent',branches:nodes(count,2,childKeys==='indexed')}]);
   const valid=count>=minCount && (!maxCount || count<=maxCount);
   expect(tryCreatePortableRuneTree(input).ok,`${childKeys}/${count}`).toBe(valid);
   expect(tryParsePortableRuneTree(JSON.stringify(input)).ok).toBe(valid);
  }
 }
 const s=set([{id:1,name:'entry',minCount,maxCount}]);
 for(let count=0;count<=6;count++)expect(tryCreatePortableRuneTree(doc(s,nodes(count))).ok).toBe(count>=minCount && (!maxCount || count<=maxCount));
});

test('uint32 boundaries and finite range checks reject invalid declarations consistently',()=>{
 const base=set([{id:1,name:'entry'}]);
 for(const key of ['minCount','maxCount'])for(const value of [null,undefined,true,false,-1,0.5,4294967296,NaN,Infinity,'2']) {
  expect(()=>set([{id:1,name:'entry',[key]:value}])).toThrow();
  expect(()=>defineRuneSet('count_ranges',[{entry:{[key]:value}}])).toThrow();
  if(value!==undefined && Number.isFinite(value)) {
   const input=doc(base,[]);input.runeSet.runes[0][key]=value;
   expect(tryCreatePortableRuneTree(input).ok).toBe(false);
  }
 }
 for(const invalid of [{minCount:3,maxCount:2},{required:true},{repeatable:false}]) {
  expect(()=>set([{id:1,name:'entry',...invalid}])).toThrow();
  const input=doc(base,[]);Object.assign(input.runeSet.runes[0],invalid);expect(tryCreatePortableRuneTree(input).ok).toBe(false);
 }
 const large=set([{id:1,name:'entry',minCount:4294967295,maxCount:0}]);
 expect(large.getRune(1).minCount).toBe(4294967295);
 expect(tryCreatePortableRuneTree(doc(large,[])).ok).toBe(false);
 expect(()=>set([{id:1,name:'entry',minCount:4294967295,maxCount:4294967295}])).not.toThrow();
 expect(()=>defineRuneSet('count_ranges',[{entry:{rule:'req',minCount:2}}])).toThrow(/builder\.rule\.conflict/);
});

test.each([true,false])('edits honor nontrivial bounds atomically; incremental=%s',incremental=>{
 setIncrementalStructure(incremental);
 try {
  const s=set([{id:1,name:'parent',childKeys:'indexed',childIds:[2]}, {id:2,name:'entry',parentIds:[1],minCount:2,maxCount:3}]);
  const tree=new RuneTree(doc(s,[{rune:1,stave:'first',branches:nodes(3,2,true)},{rune:1,stave:'second',branches:nodes(2,2,true)}]));
  const batches=[];tree.subscribe(batch=>batches.push(batch));
  expect(tree.moveBranch('/first/0','/second').ok).toBe(true);
  const before=tree.toRTJ(), revision=batches.at(-1).revision;
  expect(tree.moveBranch('/first/0','/second').ok).toBe(false);
  expect(tree.deleteBranch('/first/0').ok).toBe(false);
  expect(tree.data[1].addBranch({rune:2,stave:'ignored'}).ok).toBe(false);
  expect(tree.toRTJ()).toEqual(before);expect(batches).toHaveLength(1);expect(batches[0].revision).toBe(revision);
  expect(tree.deleteBranch('/second/0').ok).toBe(true);
 }finally{setIncrementalStructure(true);}
});

class Restorable extends RuneTree {
 replace(target){return this.prepareRestoreDocumentWithInsertions(target,createEveryNode(target));}
 commit(plan){return this.commitPreparedRestoration(plan);}
}
test('initial and restored forests satisfy minima greater than one as a complete topology',()=>{
 const s=set([{id:1,name:'entry',minCount:2,maxCount:2}]);
 const tree=new Restorable(doc(s,nodes(2)));
 const target=tree.toRTJ();target.data=[{rune:1,stave:'replacement_a'},{rune:1,stave:'replacement_b'}];
 const prepared=unwrap(tree.replace(target));expect(tree.commit(prepared.plan).ok).toBe(true);
 expect(tree.data.map(n=>n.stave)).toEqual(['replacement_a','replacement_b']);
 for(const count of [1,3]){const invalid=tree.toRTJ();invalid.data=nodes(count);expect(tree.replace(invalid).ok).toBe(false);}
});

test('resolved counts, local inheritance, canonical defaults, and RuneSet version survive export',()=>{
 const s=set([{id:1,name:'base',minCount:2,maxCount:5},{id:2,name:'derived',extendIds:[1],minCount:0,maxCount:0}]);
 expect(s.getRune(2).minCount).toBe(0);expect(s.getRune(2).maxCount).toBe(0);
 expect(s.toRTJ().runes[1]).not.toHaveProperty('minCount');expect(s.toRTJ().runes[1]).not.toHaveProperty('maxCount');
 expect(resolveRuneSetRules(s).runes[0]).toMatchObject({minCount:2,maxCount:5});
 const input=s.toRTJ();input.version=19;const copy=new RuneSet(input);
 expect(copy.toRTJ().version).toBe(19);expect(copy.toRTJ()).not.toHaveProperty('formatVersion');
 expect(()=>set([{id:1,name:'cycle',parentIds:[0,1],childIds:[1],minCount:2}])).toThrow();
});
