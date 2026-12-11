// SPDX-License-Identifier: Apache-2.0
import {isDeepStrictEqual} from "node:util";
import {RuneTree,tryParsePortableRuneTree} from "../../src/index.ts";
import {FAMILIES,LIMITS,locations,modelFor,project,transition} from "./model.mjs";

export class SequenceFailure extends Error {
  constructor(check, command, index, detail, cause) {
    super(`sequence step=${index} kind=${command?.kind ?? "initial"} check=${check}: ${detail}`, {cause});
    this.name="SequenceFailure";this.signature=`${command?.kind ?? "initial"}:${check}`;this.step=index;
  }
}

export function validateTrace(trace) {
  if (trace?.format!=="runetree-sequence-v1" || trace.generatorVersion!==1 || !Number.isInteger(trace.seed)
    || trace.seed<0 || trace.seed>0xffffffff || !trace.initial?.rtInfo || !Array.isArray(trace.initial.data)
    || !Array.isArray(trace.operations) || trace.operations.length>1000 || !isDeepStrictEqual(trace.limits,LIMITS)) throw new Error("Invalid sequence trace header or limits");
  let total=0,last=trace.initial.rtInfo.modified;const ids=new Set();
  const identify=node=>{
    if(!node || typeof node.uid!=="string" || !node.uid || ids.has(node.uid)
      || node.branches!==undefined && !Array.isArray(node.branches))throw new Error("Invalid or duplicate logical record identifier in sequence profile");
    ids.add(node.uid);node.branches?.forEach(identify);
  };
  trace.initial.data.forEach(identify);
  const visit=(op,depth,at)=>{
    if (++total>5000 || depth>8 || !FAMILIES.includes(op?.kind) || !Number.isSafeInteger(op.at) || op.at!==at) throw new Error("Invalid sequence command");
    if(op.kind==="set" && op.field==="uid" || op.kind==="update" && Object.hasOwn(op.patch??{},"uid") && op.patch.uid!==op.target) throw new Error("Logical record identifiers are immutable in this sequence profile");
    if(op.kind==="add")identify(op.node);
    if(op.kind==="transaction"){
      if(!Array.isArray(op.steps) || op.abort && !["throw","result"].includes(op.abort))throw new Error("Invalid transaction command");
      op.steps.forEach(step=>visit(step,depth+1,at));
    }
  };
  for(const op of trace.operations){if(op.at<=last)throw new Error("Sequence timestamps must increase");visit(op,0,op.at);last=op.at;}
  return trace;
}

export function runTrace(trace,{installFault,afterStep,reloadEvery=10}={}) {
  validateTrace(trace);
  const originalNow=Date.now,input=structuredClone(trace.initial), retained=new Map(), batches=[], serializedBatches=[];
  const counts=Object.fromEntries(FAMILIES.map(k=>[k,{accepted:0,rejected:0,noop:0}]));
  let clock=trace.initial.rtInfo.modified,model=modelFor(trace.initial),tree,command,index=-1,revisions=0,reloads=0,nestedSteps=0,rollbacks=0,metadataOnly=0,silentNoops=0;
  const check=(condition,id,detail,cause)=>{if(!condition)throw new SequenceFailure(id,command,index,detail,cause);};
  const short=value=>String(JSON.stringify(value)).slice(0,250);
  const equal=(actual,expected,id)=>check(isDeepStrictEqual(actual,expected),id,`expected ${short(expected)}, received ${short(actual)}`);
  const remember=node=>{
    const uid=node.getKey("uid").value;
    if(!retained.has(uid))retained.set(uid,node);
    for(const child of node.branches ?? [])remember(child);
  };
  const pathFor=(state,uid)=>uid===null?"/":(locations(state).get(uid)?.path ?? "/__sequence_missing__");
  // Effects intentionally expose retained live nodes; only captured value payloads are immutable.
  const eventSnapshot=batch=>JSON.stringify(batch,(key,value)=>key==="nodes"?undefined:value);
  const normalizedChildren=value=>{
    const copy=structuredClone(value);
    const visit=list=>list.forEach(n=>{visit(n.branches ?? []);if(n.branches?.length===0)delete n.branches;});
    visit(copy.data);return copy;
  };

  function execute(op,state,draft) {
    const source=pathFor(state,op.target), destination=pathFor(state,op.parent);
    if(op.kind==="transaction"){
      let local=state,usedDraft;
      const transaction=tree.manage(inner=>{
        usedDraft=inner;
        for(const step of op.steps){
          const expected=transition(local,step),eventCount=batches.length;let result;nestedSteps++;
          try{result=execute(step,local,inner);}catch(cause){
            if(cause instanceof SequenceFailure)throw cause;
            check(!expected.ok,"transaction-step-result:"+step.kind,"valid step unexpectedly threw",cause);
            check(cause instanceof Error && typeof cause.code==="string","transaction-step-error-contract","invalid draft step did not throw a coded library error",cause);
            invariants(local,{documentMetadata:false});throw cause;
          }
          for(let cause=result.error;cause;cause=cause.cause)if(cause instanceof SequenceFailure)throw cause;
          equal(result.ok,expected.ok,"transaction-step-result:"+step.kind);
          if(result.ok)local=expected.state;
          invariants(local,{documentMetadata:false});
          equal(batches.length,eventCount,"transaction-delivery");
          if(!result.ok && !step.allowFailure)throw result.error;
        }
        if(op.abort==="throw")throw new Error("sequence requested rollback");
        if(op.abort==="result")return {ok:false,error:new Error("sequence failed callback result")};
      });
      let ended;
      try{usedDraft.get("/anchor");}catch(error){ended=error;}
      check(ended?.context?.rule==="draft.ended","draft-lifetime","transaction draft remained usable after its scope ended");
      if(!transaction.ok)rollbacks++;
      return transaction;
    }
    const payload=structuredClone(op.kind==="add"?op.node:op.kind==="update"?op.patch:op.value);
    const before=structuredClone(payload);
    try {
      if(op.kind==="add"){
        const result=draft?{ok:true,value:draft.addBranch(destination,payload)}:tree.addBranch(destination,payload);
        if(result.ok && result.value)remember(result.value);
        return result;
      }
      if(op.kind==="remove")return draft?{ok:true,value:draft.deleteBranch(source)}:tree.deleteBranch(source);
      if(op.kind==="rename")return draft?{ok:true,value:draft.rename(source,op.key)}:tree.renameBranch(source,op.key);
      if(op.kind==="move")return draft?{ok:true,value:draft.move(source,destination,op.index)}:tree.moveBranch(source,destination,op.index);
      if(op.kind==="reorder"){
        const result=tree.reorderBranch(source,op.index);if(draft && !result.ok)throw result.error;return result;
      }
      if(draft){
        const value=op.kind==="set"?draft.set(source,op.field,payload):op.kind==="update"?draft.update(source,payload,op.overwrite)
          : draft.get(source).deleteKey(op.field).unwrap();
        return {ok:true,value};
      }
      const found=tree.getBranch(source);if(!found.ok)return found;
      return op.kind==="set"?found.value.setKey(op.field,payload):op.kind==="update"?found.value.updateKeys(payload,op.overwrite)
        : found.value.deleteKey(op.field);
    }finally{equal(payload,before,"caller-input");}
  }

  function invariants(state=model,{documentMetadata=true}={}) {
    const expected=locations(state),live=new Set();
    const visit=(actual,list)=>{
      equal(actual.length,list.length,"collection-length");
      for(let i=0;i<list.length;i++){
        const node=actual[i],want=list[i],where=expected.get(want.uid),data=node.data;
        live.add(node);
        for(const field of ["uid","title","score","note"]){
          equal(Object.hasOwn(data,field),Object.hasOwn(want,field),`presence:${want.uid}:${field}`);
          equal(data[field],want[field],`value:${want.uid}:${field}`);
        }
        if(!retained.has(want.uid))retained.set(want.uid,node);
        check(retained.get(want.uid)===node,`identity:${want.uid}`,"live object was replaced");
        equal(node.runeId,want.rune,`rune:${want.uid}`);equal(node.stave,want.stave,`key:${want.uid}`);
        equal(node.path,where.path,`path:${want.uid}`);equal(node.depth,where.depth,`depth:${want.uid}`);equal(node.index,i,`index:${want.uid}`);
        check(node.parent===(where.parent?retained.get(where.parent.uid):null),`parent:${want.uid}`,"parent identity differs");
        check(tree.getBranch(where.path).value===node,`lookup:${want.uid}`,"path lookup does not return the retained object");
        equal(node.rtInfo.name,want.stave,`metadata-name:${want.uid}`);
        equal(node.rtInfo.created,want.rtInfo.created,`created:${want.uid}`);equal(node.rtInfo.uniqId,want.rtInfo.uniqId,`uuid:${want.uid}`);
        equal(node.rtInfo.modified,want.rtInfo.modified,`metadata-modified:${want.uid}`);
        check(node.rtInfo.modified>=want.rtInfo.created && node.rtInfo.modified<=clock,`modified:${want.uid}`,"metadata timestamp outside the sequence clock");
        visit(node.branches ?? [],want.branches ?? []);
      }
    };
    visit(tree.data,state.data);
    equal(project(tree.toRTJ().data),project(state.data),"export-data");
    if(documentMetadata)equal(tree.rtInfo.modified,state.modified,"document-modified");
    equal(tree.rtInfo.created,trace.initial.rtInfo.created,"document-created");
    equal(tree.rtInfo.uniqId,trace.initial.rtInfo.uniqId,"document-uuid");
    for(const [uid,node]of retained)if(!expected.has(uid)){
      check(!live.has(node),`detached:${uid}`,"removed or rolled-back node leaked into live tree");
      const seen=new Set();let parent=node;
      while(parent){check(!seen.has(parent),`detached-cycle:${uid}`,"detached ancestry cycles");seen.add(parent);
        check(!live.has(parent),`detached-parent:${uid}`,"removed node still belongs to a live ancestor");parent=parent.parent;}
    }
  }

  try {
    Date.now=()=>clock;
    tree=new RuneTree(input,{limits:trace.limits});
    for(const node of tree.data)remember(node);
    installFault?.(tree);
    tree.subscribe(batch=>batches.push(batch));invariants();
    for(index=0;index<trace.operations.length;index++){
      command=trace.operations[index];clock=command.at;
      const before=tree.toRTJ(),expected=transition(model,command),eventCount=batches.length;
      let result;
      try {result=execute(command,model);}catch(cause){throw new SequenceFailure("dispatch",command,index,"unexpected throw outside transaction",cause);}
      for(let cause=result.error;cause;cause=cause.cause)if(cause instanceof SequenceFailure)throw cause;
      equal(result.ok,expected.ok,"result");
      if(!result.ok)check(result.error instanceof Error && typeof result.error.message==="string","error-contract","rejection lacks an Error");
      model=expected.state;
      afterStep?.({tree,command,index,result});
      invariants();
      if(!expected.ok || !expected.observed)equal(tree.toRTJ(),before,"atomic-or-noop-snapshot");
      const outcome=!expected.ok?"rejected":expected.changed?"accepted":"noop";counts[command.kind][outcome]++;
      if(expected.ok && !expected.changed){if(expected.observed)metadataOnly++;else silentNoops++;}
      if(expected.observed){
        equal(batches.length,eventCount+1,"event-count");revisions++;
        const batch=batches.at(-1);equal(batch.revision,revisions,"revision");
        equal(batch.kind,command.kind==="transaction"?"transaction":"mutation","batch-kind");
        check(batch.effects.length>0,"event-effects","effective commit has no effects");
        serializedBatches.push(eventSnapshot(batch));
      }else equal(batches.length,eventCount,"silent-rejection-or-noop");
      if((index+1)%reloadEvery===0 || index===trace.operations.length-1){
        const output=JSON.stringify(tree.toRTJ()),reopened=tryParsePortableRuneTree(output,{limits:trace.limits});
        check(reopened.ok,"reload","valid model state refused on public text reload",reopened.error);
        equal(normalizedChildren(reopened.value.toRTJ()),normalizedChildren(JSON.parse(output)),"reload-preservation");reloads++;
        for(let i=0;i<batches.length;i++)equal(eventSnapshot(batches[i]),serializedBatches[i],"event-snapshot-stability");
      }
      equal(input,trace.initial,"constructor-input");
    }
    return {seed:trace.seed,operations:trace.operations.length,counts,revisions,reloads,nestedSteps,rollbacks,metadataOnly,silentNoops,retained:retained.size,
      final:tree.toRTJ(),source:"synthetic core sequence; no corpus fixtures or artifact qualification"};
  } catch(error) {
    if(error instanceof SequenceFailure)throw error;
    throw new SequenceFailure("unexpected:"+(error?.name??typeof error),command,index,error?.message??String(error),error);
  } finally {Date.now=originalNow;}
}
