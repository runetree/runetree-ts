// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {RuneData,RuneTree,RUNETREE_SCHEMA,createInfoJD} from '../../src/internal.ts';
import {commitMutation} from '../../src/tree/mutations.ts';
import {prepareMutation} from '../mutation.fixture.mjs';

const unwrap=result=>{if(!result.ok)throw result.error;return result.value;};
function fixture() {
  return { $id:RUNETREE_SCHEMA[0],rtInfo:createInfoJD('ownership.json'),runeSet:{ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", rtInfo:createInfoJD('ownership'),
    fields:[
      {id:2,key:'value',type:'ary-num'},
      {id:3,key:'speed',type:'numb',required: true,constraint:{minimum:0,maximum:10}}
    ],runes:[{id:1,name:'entry',parentIds:[0,1],childIds:[1],fields:[2,3],dataInfo:true}]},
    data:[{rune:1,stave:'entry_one',value:[1,2,3],speed:0}]};
}
class PreparedNode extends RuneData {
  prepare(patch,overwrite=false){return this.prepareUpdateKeys(patch,overwrite);}
  commit(plan){return this.commitPreparedMutation(plan);}
}
class PreparedDocument extends RuneTree {createDataNode(...args){return new PreparedNode(...args);}}
beforeEach(()=>undefined);
afterEach(()=>{vi.restoreAllMocks();});

test('owned effects freeze independently of caller input and mutable live record roots',()=>{
  const doc=new PreparedDocument(fixture()),node=doc.data[0],input=[4,5,6];
  const plan=unwrap(node.prepare({value:input,speed:1}));input[0]=99;
  expect(Object.isFrozen(input)).toBe(false);expect(plan.after.value).toEqual([4,5,6]);
  expect(()=>{plan.after.value[0]=88;}).toThrow();expect(()=>{plan.after.speed=9;}).toThrow();
  expect(commitMutation(structuredClone(plan)).ok).toBe(false);
  unwrap(node.commit(plan));expect(node.commit(plan).ok).toBe(false);
  unwrap(node.setKey('speed',2));unwrap(node.setKey('value',[7,8,9]));unwrap(node.deleteKey('value'));
  unwrap(node.updateKeys({value:[10,11,12],speed:3},true));
  expect(plan.after.value).toEqual([4,5,6]);expect(plan.after.speed).toBe(1);
  expect(unwrap(node.getKey('value'))).toEqual([10,11,12]);
  const read=unwrap(node.getKey('value'));read[0]=77;const snapshot=node.data;snapshot.value[0]=66;
  expect(unwrap(node.getKey('value'))).toEqual([10,11,12]);
});

test('inherited native snapshots qualify without changing protected mutation dispatch',()=>{
  let dispatches=0;
  class Observed extends PreparedNode {executeMutation(...args){dispatches++;return super.executeMutation(...args);}}
  class Doc extends RuneTree {createDataNode(...args){return new Observed(...args);}}
  const node=new Doc(fixture()).data[0],clone=vi.spyOn(globalThis,'structuredClone');
  unwrap(node.updateKeys({value:[4,5,6]}));expect(dispatches).toBe(1);expect(clone).toHaveBeenCalled();
});

test.each(['prototype','own'])('%s custom data views retain mutable snapshots and two reads',kind=>{
  const retained=[];
  class View extends PreparedNode {get data(){const copy=super.data;retained.push(copy);return copy;}}
  class Doc extends RuneTree {createDataNode(...args){return new View(...args);}}
  const node=new Doc(fixture()).data[0];
  if(kind==='own')Object.defineProperty(node,'data',{get(){const copy=Object.getOwnPropertyDescriptor(RuneData.prototype,'data').get.call(this);retained.push(copy);return copy;}});
  retained.length=0;unwrap(node.updateKeys({value:[4,5,6]}));expect(retained).toHaveLength(2);
  for(const copy of retained){copy.value[0]=999;copy.speed=9;}
  expect(unwrap(node.getKey('value'))).toEqual([4,5,6]);expect(unwrap(node.getKey('speed'))).toBe(0);
});

test('a self-replacing getter cannot grant ownership to a previously retained view',()=>{
  const retained=[],native=Object.getOwnPropertyDescriptor(RuneData.prototype,'data').get;
  class View extends PreparedNode {get data(){const copy=super.data;retained.push(copy);Object.defineProperty(this,'data',{configurable:true,get:native});return copy;}}
  class Doc extends RuneTree {createDataNode(...args){return new View(...args);}}
  const node=new Doc(fixture()).data[0];delete node.data;retained.length=0;
  const plan=unwrap(node.prepare({value:[4,5,6]}));expect(retained).toHaveLength(1);
  retained[0].value[0]=999;expect(plan.before.value).toEqual([1,2,3]);
  unwrap(node.commit(plan));expect(unwrap(node.getKey('value'))).toEqual([4,5,6]);
});

test('invalid batches preserve data, metadata, versions and a previously prepared capability',()=>{
  const doc=new PreparedDocument(fixture()),node=doc.data[0],plan=unwrap(node.prepare({value:[4,5,6]})),before=doc[STORAGE_SNAPSHOT]();
  expect(node.updateKeys({value:[7,8,9],speed:Infinity}).ok).toBe(false);
  expect(node.updateKeys({speed:undefined}).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);unwrap(node.commit(plan));
  const stale=unwrap(node.prepare({speed:2}));unwrap(node.setKey('speed',1));expect(node.commit(stale).ok).toBe(false);
});

test('generic preparation still detaches arbitrary caller-owned details instead of freezing them',()=>{
  const details={operation:'setKey',path:'entry_one',key:'value',changesData:true,metadata:[],after:{rune:1,stave:'entry_one',value:[1,2,3]}};
  const plan=prepareMutation(details,()=>true,()=>({ok:true,value:true}));details.after.value[0]=99;
  expect(Object.isFrozen(details.after.value)).toBe(false);expect(plan.after.value).toEqual([1,2,3]);
});
