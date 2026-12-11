// SPDX-License-Identifier: Apache-2.0
// Independent bounded model: no RuneTree imports, validators or mutation helpers.
import {isDeepStrictEqual} from "node:util";

export const BASE_TIME = 1800000000000;
export const LIMITS = Object.freeze({maxDepth: 6, maxRecords: 40});
export const FAMILIES = ["add", "set", "update", "delete-field", "remove", "move", "rename", "reorder", "transaction"];

export function info(name, serial, time = BASE_TIME, compact = true) {
  const hex = `123e4567e89b42d3a456${serial.toString(16).padStart(12, "0")}`;
  return {name, uniqId: compact ? Buffer.from(hex, "hex").toString("base64url")
    : `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`,
  created: time, modified: time};
}

export function record(uid, stave, rune = 2, serial = 10, time = BASE_TIME, branches = []) {
  return {uid, stave, rune, title: `Title ${uid}`, score: 0, note: "initial", rtInfo: info(stave, serial, time),
    ...(branches.length ? {branches} : {})};
}

export function initialDocument(seed) {
  return {$id: "https://schemas.runetree.dev/rtj/v1/runetree-schema.json", lang: "en",
    rtInfo: info("mixed-sequence.rtj", 1, BASE_TIME, false), runeSet: {
      $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", rtInfo: info("mixed_sequences", 2, BASE_TIME, false),
      fields: [{id:2,key:"uid",type:"str",required:true}, {id:3,key:"title",type:"str",required:true,constraint:{minLength:1,maxLength:80}},
        {id:4,key:"score",type:"int32",required:true}, {id:5,key:"note",type:"str"}],
      runes: [{id:1,name:"folder",fields:[2,3,4,5],parentIds:[0,1],childIds:[1,2,3],dataInfo:true},
        {id:2,name:"item",fields:[2,3,4,5],parentIds:[0,1,2,3],childIds:[2],maxCount:5,dataInfo:true},
        {id:3,name:"list",fields:[2,3,4,5],parentIds:[0,1],childIds:[2],childKeys:"indexed",dataInfo:true}]
    }, data: [record("left","left",1,10,BASE_TIME,[
      record("branch","branch",2,11,BASE_TIME,[record("leaf","leaf",2,12)]), record("second","second",2,13)]),
    record("right","right",1,14,BASE_TIME,[record("nested","nested",3,15,BASE_TIME,[
      record("queued_a","rtIdx0",2,16),record("queued_b","rtIdx1",2,17)])]),
    record("queue","queue",3,18,BASE_TIME,[record("queued_c","rtIdx0",2,19)]),
    {...record("anchor","anchor",2,20), score: seed % 101}]};
}

export function locations(state) {
  const result = new Map();
  const visit = (list, parent, parentPath, depth) => list.forEach((node,index) => {
    const path = parentPath === "/" ? `/${node.stave}` : `${parentPath}/${node.stave}`;
    result.set(node.uid,{node,parent,list,path,depth,index}); visit(node.branches ?? [],node,path,depth+1);
  });
  visit(state.data,null,"/",0); return result;
}

export function project(list) {
  return list.map(({rtInfo,branches,...fields}) => ({...fields, branches:project(branches ?? [])}));
}

const indexed = parent => parent?.rune === 3;
const reindex = (list,parent) => { if (indexed(parent)) list.forEach((n,i) => {n.stave=`rtIdx${i}`;}); };
const validKey = key => typeof key === "string" && /^[A-Za-z_$][A-Za-z0-9_$-]{0,62}[A-Za-z0-9_$]$/.test(key)
  && !["constructor","prototype","__proto__","rune","stave","branches","rtInfo","$id","rtIdx","rtRootBase"].includes(key);
const fieldsValid = n => typeof n.uid === "string" && typeof n.title === "string" && n.title.isWellFormed()
  && [...n.title].length >= 1 && [...n.title].length <= 80 && Number.isInteger(n.score) && n.score >= -2147483648
  && n.score <= 2147483647 && (!Object.hasOwn(n,"note") || typeof n.note === "string" && n.note.isWellFormed());

function validForest(data) {
  const ids = new Set(); let count = 0;
  const visit = (list,parent,depth) => {
    const keys = new Set();
    if (list.filter(n=>n.rune===2).length > 5) return false;
    for (const [i,node] of list.entries()) {
      if (++count > LIMITS.maxRecords || depth > LIMITS.maxDepth || ids.has(node.uid) || keys.has(node.stave) || !fieldsValid(node)) return false;
      ids.add(node.uid); keys.add(node.stave);
      if (![1,2,3].includes(node.rune) || ((node.rune===1 || node.rune===3) && parent && parent.rune!==1)) return false;
      if (indexed(parent) ? node.rune!==2 || node.stave!==`rtIdx${i}` : !validKey(node.stave) || node.stave==="rtIdxN") return false;
      if (!visit(node.branches ?? [],node,depth+1)) return false;
    }
    return true;
  };
  // Processing limits count root records as level one.
  return visit(data,null,1);
}

function primitive(state, op) {
  const all=locations(state), source=all.get(op.target), parent=op.parent===null?null:all.get(op.parent)?.node;
  if (op.kind === "add") {
    if (op.parent!==null && !parent) return false;
    const list=parent?(parent.branches ??= []):state.data;
    const node=structuredClone(op.node);list.push(node);return true;
  }
  if (!source) return false;
  const {node,list,index}=source;
  if (op.kind === "set") {
    if (!["title","score","note"].includes(op.field)) return false;
    node[op.field]=structuredClone(op.value);
  } else if (op.kind === "update") {
    if (Object.keys(op.patch).some(k=>!["uid","title","score","note"].includes(k))
      || Object.hasOwn(op.patch,"uid") && op.patch.uid!==node.uid) return false;
    if (op.overwrite) for (const key of ["title","score","note"]) delete node[key];
    Object.assign(node,structuredClone(op.patch));
  } else if (op.kind === "delete-field") {
    if (op.field!=="note") return false;
    delete node.note;
  } else if (op.kind === "remove") {
    list.splice(index,1);reindex(list,source.parent);
  } else if (op.kind === "rename") {
    if (indexed(source.parent) || !validKey(op.key)) return false;
    node.stave=op.key;
  } else if (op.kind === "move" || op.kind === "reorder") {
    const destination=op.kind==="reorder"?source.parent:parent;
    if (op.kind==="move" && op.parent!==null && !destination) return false;
    if (destination && (destination.uid===node.uid || all.get(destination.uid).path.startsWith(source.path+"/"))) return false;
    const to=destination?(destination.branches ??= []):state.data;
    const limit=to.length-(to===list?1:0), position=op.index===undefined?limit:op.index;
    if (!Number.isSafeInteger(position) || position<0 || position>limit) return false;
    if (!indexed(destination) && to.some(n=>n!==node && n.stave===node.stave)) return false;
    list.splice(index,1);to.splice(position,0,node);reindex(list,source.parent);reindex(to,destination);
  } else return false;
  return true;
}

export function transition(state, op) {
  let next=structuredClone(state), ok=true, changed=false, observed=false;
  const outcomes=[];
  if (op.kind === "transaction") {
    for (const step of op.steps) {
      const result=transition(next,step);outcomes.push(...result.outcomes);
      if (!result.ok && !step.allowFailure) {ok=false;break;}
      if (result.ok) {next=result.state;changed ||= result.changed;observed ||= result.observed;}
    }
    if (op.abort) ok=false;
  } else {
    ok=primitive(next,op) && validForest(next.data);
    changed=ok && !isDeepStrictEqual(project(state.data),project(next.data));
    if(ok){
      const before=locations(state),after=locations(next),touched=new Set();
      const touch=uid=>{for(let entry=after.get(uid);entry;entry=entry.parent?after.get(entry.parent.uid):undefined)touched.add(entry.node.uid);};
      if(op.kind==="set" || op.kind==="update" || op.kind==="delete-field" && changed)touch(op.target);
      if(changed && ["move","rename","reorder"].includes(op.kind)){
        touch(op.target);touch(before.get(op.target)?.parent?.uid);touch(after.get(op.target)?.parent?.uid);
      }
      if(changed && op.kind==="remove")touch(before.get(op.target)?.parent?.uid);
      if(changed && op.kind==="add")touch(op.parent);
      for(const [uid,entry]of after){
        // Contract re-indexing renames shifted siblings' metadata without treating them as edited records;
        // only the moved, renamed or reordered record and its ancestor chains advance modified.
        entry.node.rtInfo.name=entry.node.stave;
        if(touched.has(uid))entry.node.rtInfo.modified=op.at;
      }
      observed=changed || !isDeepStrictEqual(state.data,next.data);
    }
  }
  if (!ok) return {state,ok:false,changed:false,observed:false,outcomes:[...outcomes,{family:op.kind,outcome:"rejected"}]};
  // A transaction records effective writes, including a value changed and then restored.
  next.modified=changed?op.at:state.modified;
  return {state:next,ok:true,changed,observed,outcomes:[...outcomes,{family:op.kind,outcome:changed?"accepted":"noop"}]};
}

export function modelFor(initial) {return {data:structuredClone(initial.data),modified:initial.rtInfo.modified};}
