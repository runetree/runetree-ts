// SPDX-License-Identifier: Apache-2.0
import {mkdtempSync,readdirSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {expect,test} from "vitest";
import {RuneTree} from "../../src/index.ts";
import {BASE_TIME} from "./model.mjs";
import {generateTrace} from "./generate.mjs";
import {runTrace,SequenceFailure,validateTrace} from "./run.mjs";
import {minimizeTrace} from "./minimize.mjs";
import {loadTrace,runWithEvidence} from "./evidence.mjs";

function control(nested=false) {
  const trace=generateTrace(42,30);
  const steps=[{kind:"rename",target:"left",key:"unrelated"},
    {kind:"set",target:"anchor",field:"note",value:"armed"},
    {kind:"set",target:"anchor",field:"score",value:777}];
  trace.operations=nested?[{kind:"transaction",steps}]:steps;
  const stamp=op=>{op.at=BASE_TIME+1000;op.steps?.forEach(stamp);};
  if(nested)trace.operations.forEach(stamp);
  else trace.operations.forEach((op,i)=>{op.at=BASE_TIME+(i+1)*1000;});
  return trace;
}

function falseSuccess(tree) {
  const node=tree.getBranch("/anchor").unwrap(),original=node.setKey.bind(node);
  node.setKey=(key,value)=>key==="score" && value===777 && node.getKey("note").value==="armed"
    ? {ok:true,value:true}:original(key,value);
}

function failure(trace) {
  try{runTrace(trace,{installFault:falseSuccess});return undefined;}
  catch(error){if(!(error instanceof SequenceFailure))throw error;return error.signature;}
}

test.each([false,true])("minimization retains the same defect and required setup (nested=%s)", nested=>{
  const trace=control(nested),original=JSON.stringify(trace),signature=failure(trace);
  expect(signature).toBe(`${nested?"transaction":"set"}:value:anchor:score`);
  const result=minimizeTrace(trace,failure,{signature,maxAttempts:100});
  const commands=nested?result.trace.operations[0].steps:result.trace.operations;
  expect(commands).toHaveLength(2);
  expect(commands[0].value).toBe("armed");expect(commands[1].value).toBe(777);
  expect(result.budgetExhausted).toBe(false);expect(result.oneMinimalAtTopLevel).toBe(true);
  expect(failure(JSON.parse(JSON.stringify(result.trace)))).toBe(signature);
  expect(JSON.stringify(trace)).toBe(original);
  expect(()=>runTrace(result.trace)).not.toThrow(); // Fault injection is a test-only oracle control.
});

test("minimization cannot substitute a different failing invariant",()=>{
  const trace=control(),observe=candidate=>candidate.operations.some(op=>op.value===777)?"target-defect":"unrelated-defect";
  const result=minimizeTrace(trace,observe,{maxAttempts:100});
  expect(result.trace.operations).toHaveLength(1);
  expect(result.trace.operations[0].value).toBe(777);
  expect(result.signature).toBe("target-defect");
});

test("minimization budgets are explicit and never claim unverified minimality",()=>{
  const trace=control(),result=minimizeTrace(trace,failure,{maxAttempts:1});
  expect(result.attempts).toBe(1);expect(result.budgetExhausted).toBe(true);expect(result.oneMinimalAtTopLevel).toBe(false);
  expect(result.trace).toEqual(trace);
  expect(()=>minimizeTrace(trace,()=>undefined)).toThrow(/does not reproduce/);
  expect(()=>minimizeTrace(trace,failure,{signature:"wrong-defect"})).toThrow(/does not reproduce/);
});

test("failure recording saves the prefix and minimized replay without overwriting evidence",()=>{
  const directory=mkdtempSync(path.join(tmpdir(),"runetree-sequence-evidence-"));
  try{
    const trace=control();
    expect(()=>runWithEvidence(trace,{installFault:falseSuccess,failureDirectory:directory})).toThrow(/Original replay:/);
    const files=readdirSync(directory),minimized=files.find(name=>name.includes("-minimized"));
    expect(files).toHaveLength(2);
    const replay=loadTrace(path.join(directory,minimized));
    expect(replay.operations).toHaveLength(2);expect(failure(replay)).toBe("set:value:anchor:score");
    expect(replay.failure.sourceSha256["test/sequences/run.mjs"]).toMatch(/^[a-f0-9]{64}$/);
    const originalBytes=readFileSync(path.join(directory,files[0]));
    expect(()=>runWithEvidence(trace,{installFault:falseSuccess,failureDirectory:directory})).toThrow();
    expect(readdirSync(directory)).toHaveLength(4);
    expect(readFileSync(path.join(directory,files[0]))).toEqual(originalBytes);
  }finally{
    expect(path.resolve(directory).startsWith(path.resolve(tmpdir())+path.sep)).toBe(true);
    expect(path.basename(directory).startsWith("runetree-sequence-evidence-")).toBe(true);
    rmSync(directory,{recursive:true,force:true});
  }
});

test("identity replacement is detected even when serialized values are unchanged",()=>{
  const trace=generateTrace(1,30);
  expect(()=>runTrace(trace,{installFault:tree=>{
    const replacement=new RuneTree(tree.toRTJ());
    Object.defineProperty(tree,"data",{get:()=>replacement.data});
  }})).toThrow(/identity:left/);
});

test("rollback corruption is detected independently of the returned failed result",()=>{
  const trace=generateTrace(1,30);
  expect(()=>runTrace(trace,{afterStep:({tree,command,result})=>{
    if(command.kind==="transaction" && command.abort==="throw" && !result.ok)tree.getBranch("/anchor").unwrap().setKey("score",999);
  }})).toThrow(/value:anchor:score/);
});

test("trace validation rejects wrong formats, unknown commands and nondeterministic clocks",()=>{
  const trace=control();
  expect(()=>validateTrace({...trace,format:"rtj"})).toThrow(/header/);
  expect(()=>validateTrace({...trace,operations:[{...trace.operations[0],kind:"evaluate-code"}]})).toThrow(/command/);
  expect(()=>validateTrace({...trace,operations:[trace.operations[1],trace.operations[0]]})).toThrow(/timestamps/);
  expect(()=>validateTrace({...trace,operations:[{...trace.operations[1],field:"uid"}]})).toThrow(/identifiers are immutable/);
  expect(()=>validateTrace({...trace,operations:[{kind:"add",parent:null,node:trace.initial.data[0],at:BASE_TIME+1000}]})).toThrow(/duplicate logical/);
});

test("sequence clocks are restored after both successful replay and detected failure",()=>{
  const original=Date.now;
  runTrace(control());expect(Date.now).toBe(original);
  expect(()=>runTrace(control(),{installFault:falseSuccess})).toThrow(SequenceFailure);
  expect(Date.now).toBe(original);
});
