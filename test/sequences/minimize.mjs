// SPDX-License-Identifier: Apache-2.0
// Bounded delta debugging. The predicate returns a stable failure signature, never just "any failure".
export function minimizeTrace(trace, observe, {signature,maxAttempts=200}={}) {
  if(!Number.isSafeInteger(maxAttempts) || maxAttempts<1)throw new Error("Invalid minimization budget");
  let best=structuredClone(trace),attempts=0;
  const probe=candidate=>{if(attempts>=maxAttempts)return undefined;attempts++;return observe(candidate);};
  const reproduced=probe(best),target=signature ?? reproduced;
  if(typeof target!=="string" || !target || reproduced!==target)throw new Error("Trace does not reproduce the requested stable sequence failure");
  const accept=candidate=>{
    if(probe(candidate)!==target)return false;
    best=candidate;return true;
  };
  const at=(object,path)=>path.reduce((value,key)=>value[key],object);
  function reduceList(path) {
    let granularity=2;
    while(at(best,path).length && attempts<maxAttempts){
      const list=at(best,path),size=Math.ceil(list.length/granularity);let reduced=false;
      for(let start=0;start<list.length && attempts<maxAttempts;start+=size){
        const candidate=structuredClone(best),parent=at(candidate,path.slice(0,-1));
        parent[path.at(-1)]=list.filter((_,i)=>i<start || i>=start+size);
        if(accept(candidate)){reduced=true;granularity=Math.max(2,granularity-1);break;}
      }
      if(!reduced){if(granularity>=list.length)break;granularity=Math.min(list.length,granularity*2);}
    }
  }
  reduceList(["operations"]);
  function commands(list,path) {
    for(let i=0;i<list.length && attempts<maxAttempts;i++){
      const commandPath=[...path,i];
      if(at(best,commandPath).kind==="transaction"){
        reduceList([...commandPath,"steps"]);
        commands(at(best,[...commandPath,"steps"]),[...commandPath,"steps"]);
      }
      const op=at(best,commandPath);
      const changes=[];
      if(op.kind==="set")for(const value of typeof op.value==="number"?[0,1,-1]:typeof op.value==="string"?["","x"]:[])changes.push(copy=>{copy.value=value;});
      if(op.kind==="update")for(const field of ["note","score","title"]){
        if(!Object.hasOwn(op.patch,field))continue;
        changes.push(copy=>{delete copy.patch[field];});
      }
      if(op.kind==="move" || op.kind==="reorder")changes.push(copy=>{copy.index=0;});
      for(const change of changes){
        if(attempts>=maxAttempts)break;
        const candidate=structuredClone(best);change(at(candidate,commandPath));
        if(JSON.stringify(candidate)!==JSON.stringify(best))accept(candidate);
      }
    }
  }
  commands(best.operations,["operations"]);
  // Recheck top-level deletion minimality after simplifying nested steps/arguments.
  reduceList(["operations"]);
  let oneMinimalAtTopLevel=attempts<maxAttempts;
  for(let i=0;i<best.operations.length && oneMinimalAtTopLevel;i++){
    if(attempts>=maxAttempts){oneMinimalAtTopLevel=false;break;}
    const candidate=structuredClone(best);candidate.operations.splice(i,1);
    if(probe(candidate)===target)oneMinimalAtTopLevel=false;
  }
  return {trace:best,signature:target,attempts,budgetExhausted:attempts>=maxAttempts,oneMinimalAtTopLevel,
    originalOperations:trace.operations.length,minimizedOperations:best.operations.length};
}
