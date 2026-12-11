// SPDX-License-Identifier: Apache-2.0
import {BASE_TIME,FAMILIES,LIMITS,initialDocument,locations,modelFor,record,transition} from "./model.mjs";

export const ROUTINE_SEEDS = Object.freeze([1,42,2026,65535,7,19,73,211,997,4099,8191,12345,31415,27182,42424,65537,104729,1000003,0x12345678,0xdeadbeef]);
export const EXTENDED_SEEDS = Object.freeze(Array.from({length:200},(_,i)=>(Math.imul(i+1,2654435761)>>>0)));

export function generateTrace(seed, count=100) {
  if (!Number.isInteger(seed) || seed<0 || seed>0xffffffff || !Number.isInteger(count) || count<30 || count>1000) throw new Error("Invalid seed or operation count");
  const initial=initialDocument(seed), operations=[];let model=modelFor(initial), state=seed>>>0, serial=1000+(seed%1000000)*2000;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state>>>8;};
  const pick=list=>list[random()%list.length];
  const make=(uid,key,rune=2,children=[])=>record(uid,key,rune,serial++,BASE_TIME+(operations.length+1)*1000,children);
  const emit=op=>{
    const at=BASE_TIME+(operations.length+1)*1000;
    const stamp=step=>({...step,at,...(step.steps?{steps:step.steps.map(stamp)}:{})});
    const command=stamp(op);operations.push(command);model=transition(model,command).state;
  };
  // Fixed scenarios guarantee meaningful accepted/rejected/no-op coverage; generated suffixes vary the interactions.
  emit({kind:"set",target:"anchor",field:"score",value:123});
  emit({kind:"set",target:"anchor",field:"score",value:null});
  emit({kind:"set",target:"anchor",field:"score",value:123});
  emit({kind:"update",target:"anchor",patch:{title:"updated",score:2}});
  emit({kind:"update",target:"anchor",patch:{title:"must roll back",score:"wrong"}});
  emit({kind:"update",target:"anchor",overwrite:true,patch:{uid:"anchor",title:"replacement fields",score:3}});
  emit({kind:"set",target:"anchor",field:"note",value:"restore"});
  emit({kind:"delete-field",target:"anchor",field:"note"});
  emit({kind:"delete-field",target:"anchor",field:"note"});
  emit({kind:"delete-field",target:"anchor",field:"score"});
  emit({kind:"add",parent:"left",node:make("fresh","fresh")});
  emit({kind:"add",parent:"left",node:make("duplicate","branch")});
  emit({kind:"rename",target:"fresh",key:"renamed"});
  emit({kind:"rename",target:"fresh",key:"branch"});
  emit({kind:"move",target:"fresh",parent:"right",index:0});
  emit({kind:"move",target:"left",parent:"leaf",index:0});
  emit({kind:"reorder",target:"right",index:0});
  emit({kind:"reorder",target:"right",index:999});
  emit({kind:"remove",target:"fresh"});
  emit({kind:"remove",target:"fresh"});
  emit({kind:"add",parent:"nested",node:make("indexed_new","rtIdx2")});
  emit({kind:"move",target:"queued_a",parent:"queue",index:0});
  emit({kind:"rename",target:"queued_a",key:"illegal_indexed_rename"});
  emit({kind:"transaction",steps:[{kind:"set",target:"anchor",field:"note",value:"committed"},
    {kind:"rename",target:"branch",key:"renamed_branch"},{kind:"move",target:"leaf",parent:"right",index:0}]});
  emit({kind:"transaction",steps:[{kind:"remove",target:"branch"},{kind:"add",parent:"left",node:make("rollback_add","rollback_add")},
    {kind:"set",target:"anchor",field:"score",value:null}]});
  emit({kind:"transaction",abort:"throw",steps:[{kind:"set",target:"anchor",field:"score",value:100},
    {kind:"move",target:"queued_c",parent:"nested",index:0},{kind:"remove",target:"leaf"}]});
  emit({kind:"transaction",abort:"result",steps:[{kind:"update",target:"anchor",patch:{title:"aborted"}},
    {kind:"rename",target:"leaf",key:"temporary"}]});
  emit({kind:"transaction",steps:[{kind:"set",target:"anchor",field:"score",value:101},
    {kind:"transaction",allowFailure:true,abort:"throw",steps:[{kind:"remove",target:"anchor"},
      {kind:"add",parent:null,node:make("rollback_replacement","anchor")}]},
    {kind:"set",target:"anchor",field:"note",value:"after_nested"}]});
  emit({kind:"transaction",steps:[{kind:"set",target:"anchor",field:"note",value:"after_nested"},
    {kind:"reorder",target:"right",index:0}]});
  emit({kind:"transaction",steps:[]});

  while(operations.length<count){
    const all=[...locations(model).values()], target=pick(all), destination=pick([null,...all.map(e=>e.node.uid)]);
    const invalid=random()%4===0, noop=random()%6===0;
    let family=pick(FAMILIES);
    if(all.length>28 && family==="add") family="remove";
    const uid=`new_${seed.toString(16)}_${operations.length}`;
    let op;
    if(family==="add"){
      const parent=all.find(e=>e.node.uid===destination)?.node;
      const rune=invalid?1:2,key=parent?.rune===3?`rtIdx${(parent.branches??[]).length}`:`key_${operations.length}`;
      const child=make(uid+"_child","child");
      op={kind:family,parent:destination,node:make(uid,invalid?"bad/key":key,rune,random()%3===0?[child]:[])};
    }else if(family==="set")op={kind:family,target:target.node.uid,field:pick(["title","score","note"]),value:invalid?null:noop?target.node.score:random()%1000};
    else if(family==="update")op={kind:family,target:target.node.uid,overwrite:random()%2===0,
      patch:invalid?{title:"bad",score:false}:{uid:target.node.uid,title:noop?target.node.title:`update_${random()}`,score:noop?target.node.score:random()%1000}};
    else if(family==="delete-field")op={kind:family,target:target.node.uid,field:invalid?"score":"note"};
    else if(family==="remove"){
      const removable=all.filter(e=>!["left","right","queue","nested","anchor"].includes(e.node.uid));
      op={kind:family,target:invalid||!removable.length?"not_present":pick(removable).node.uid};
    }else if(family==="rename")op={kind:family,target:target.node.uid,key:invalid?"bad/key":noop?target.node.stave:`renamed_${operations.length}`};
    else if(family==="reorder")op={kind:family,target:target.node.uid,index:invalid?-1:noop?target.index:random()%target.list.length};
    else if(family==="move")op={kind:family,target:target.node.uid,parent:invalid?target.node.uid:destination,...(invalid?{index:-1}:{})};
    else op={kind:"transaction",...(invalid?{abort:pick(["throw","result"])}:{}),steps:[
      {kind:"set",target:"anchor",field:"score",value:random()%10000},
      {kind:"rename",target:target.node.uid,key:noop?target.node.stave:`tx_${operations.length}`} ]};
    if(op.kind==="set" && !invalid){const node=target.node;op.value=noop?node[op.field]??"":op.field==="score"?random()%1000:`value_${random()}`;}
    emit(op);
  }
  return {format:"runetree-sequence-v1",generatorVersion:1,seed,limits:{...LIMITS},initial,operations};
}
