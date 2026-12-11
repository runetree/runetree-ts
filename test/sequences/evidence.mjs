// SPDX-License-Identifier: Apache-2.0
import {createHash} from "node:crypto";
import {mkdirSync,writeFileSync,readFileSync,readdirSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {runTrace,SequenceFailure,validateTrace} from "./run.mjs";
import {minimizeTrace} from "./minimize.mjs";

const root=fileURLToPath(new URL("../../",import.meta.url));
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const sourceFiles=["test/sequences/model.mjs","test/sequences/generate.mjs","test/sequences/run.mjs","test/sequences/minimize.mjs","test/sequences/evidence.mjs"];
function coreInventory(directory=path.join(root,"src"),result={}) {
  for(const entry of readdirSync(directory,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
    const file=path.join(directory,entry.name);
    if(entry.isDirectory())coreInventory(file,result);
    else if(/\.(?:ts|json)$/.test(file))result[path.relative(root,file).replaceAll("\\","/")]=hash(readFileSync(file));
  }
  return result;
}

export function loadTrace(file) {
  const raw=readFileSync(file);
  if(raw.length>2*1024*1024)throw new Error("Replay file exceeds 2 MiB");
  return validateTrace(JSON.parse(raw.toString("utf8")));
}

export function writeFailure(trace,error,directory,{minimization}={}) {
  const identity=hash(JSON.stringify(trace)).slice(0,16),output=path.resolve(directory);
  mkdirSync(output,{recursive:true});
  const name=`seed-${trace.seed}-${identity}${minimization?"-minimized":""}`;
  const evidence={...structuredClone(trace),failure:{signature:error.signature,step:error.step,message:error.message,
    environment:{node:process.version,platform:process.platform,arch:process.arch},
    packageVersion:JSON.parse(readFileSync(path.join(root,"package.json"),"utf8")).version,
    sourceSha256:Object.fromEntries(sourceFiles.map(name=>[name,hash(readFileSync(path.join(root,name)))])),coreSourceSha256:coreInventory(),
    ...(minimization?{minimization}:{})}};
  // Never replace an earlier failure record, even if its source version differs.
  for(let attempt=0;;attempt++){
    const file=path.join(output,`${name}${attempt?`-${attempt}`:""}.json`);
    try{writeFileSync(file,JSON.stringify(evidence,null,2)+"\n",{flag:"wx"});return file;}
    catch(failure){if(failure.code!=="EEXIST")throw failure;}
  }
}

export function runWithEvidence(trace,{failureDirectory=path.join(root,"tmp/sequence-failures"),minimize=true,...options}={}) {
  try{return runTrace(trace,options);}catch(error){
    if(!(error instanceof SequenceFailure))throw error;
    const prefix={...trace,operations:trace.operations.slice(0,error.step+1)};
    let original,minimized;
    try{original=writeFailure(prefix,error,failureDirectory);}catch(recordingError){
      error.message+=`\nReplay recording failed: ${recordingError.message}`;throw error;
    }
    if(minimize)try{
      const result=minimizeTrace(prefix,candidate=>{
        try{runTrace(candidate,options);return undefined;}catch(failure){return failure instanceof SequenceFailure?failure.signature:undefined;}
      },{signature:error.signature});
      const {trace:smaller,...statistics}=result;
      let confirmed;
      try{runTrace(smaller,options);}catch(failure){if(failure instanceof SequenceFailure && failure.signature===error.signature)confirmed=failure;}
      if(!confirmed)throw new Error("Minimized trace did not reproduce the original signature");
      minimized=writeFailure(smaller,confirmed,failureDirectory,{minimization:statistics});
    }catch(minimizationError){error.message+=`\nMinimization incomplete: ${minimizationError.message}`;}
    error.message+=`\nOriginal replay: ${original}${minimized?`\nMinimized replay: ${minimized}`:""}`;
    throw error;
  }
}
