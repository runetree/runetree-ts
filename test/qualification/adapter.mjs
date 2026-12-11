// SPDX-FileCopyrightText: 2026 Will Rudolph
// SPDX-License-Identifier: Apache-2.0
// TypeScript adapter for the neutral RTJ conformance suite (public-schemas/conformance/suite/ADAPTER.md): turns one
// fixture case into one observed verdict using only the runetree public API. Moved from conformance-rtj
// adapters/typescript/portable.mjs; the former stage-time addData rewrite is gone (no fixture uses it).
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import Ajv from 'ajv';


export function parseText(bytes){
 const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes),value=JSON.parse(text),stack=[];
 for(const [token]of text.matchAll(/"(?:[^"\\]|\\[\s\S])*"|[{}\[\]:,]|-?[0-9][0-9.eE+-]*|true|false|null/g)){
  if(token==='{')stack.push({keys:new Set(),nextKey:true});else if(token==='[')stack.push(null);
  else if(token==='}'||token===']')stack.pop();else if(token===','){const frame=stack.at(-1);if(frame)frame.nextKey=true;}
  else if(token.startsWith('"')){const string=JSON.parse(token);if(!string.isWellFormed())throw SyntaxError('Unpaired surrogate');const frame=stack.at(-1);if(frame?.nextKey){if(frame.keys.has(string))throw SyntaxError('Duplicate member');frame.keys.add(string);frame.nextKey=false;}}
 }
 return value;
}
const normalized=value=>JSON.parse(JSON.stringify(value));
const equal=(left,right)=>isDeepStrictEqual(normalized(left),normalized(right));
export function createAdapter(runtime, context){
 const {inputs,requirements,verifyFile}=context;
 const ajv=new Ajv({strict:false,allErrors:true,coerceTypes:false,useDefaults:false,removeAdditional:false});
 const schemaIds=new Map();
 for(const [source,text]of inputs)if(source.endsWith('.json')){const schema=JSON.parse(text);ajv.addSchema(schema);schemaIds.set(source,schema.$id);}
 function schemaFor(entry){const validate=ajv.getSchema(schemaIds.get(requirements.get(entry.requirement).source));assert.ok(validate,'No pinned schema for '+entry.id);return validate;}
 function verdict(result){if(result.ok)return {actual:'accept'};const {code,message}=result.error;return {actual:code===runtime.RuneTreeErrorCode.PROCESSING_LIMIT?'refuse':[runtime.RuneTreeErrorCode.OPERATION_FAILED,runtime.RuneTreeErrorCode.INT_VALIDATOR].includes(code)?'error':'reject',code,detail:message};}
 function assess(entry){
  const bytes=verifyFile(entry.input.path,entry.input.sha256);let input;
  if(entry.layer==='raw-parse')return {...verdict(runtime.tryParsePortableRuneTree(bytes)),stage:'runtime-parser'};
  try{input=parseText(bytes);}catch(error){return {actual:entry.layer==='parse'?'reject':'error',stage:'parse',detail:error.message};}
  if(entry.layer==='parse')return {actual:'accept',stage:'adapter-parser'};
  if(entry.layer==='schema'){const validate=schemaFor(entry);return validate(input)?{actual:'accept'}:{actual:'reject',detail:ajv.errorsText(validate.errors)};}
  const before=structuredClone(input),{maxBytes,...limits}=entry.limits??{},options=Object.keys(limits).length?{limits}:undefined;
  const rawOptions={...(options??{}),...(maxBytes!==undefined?{maxBytes}:{})};
  let loaded,handle;
  if(entry.profile==='schema-only')loaded=runtime.tryParseSchemaDocument(bytes,rawOptions);
  else if(entry.profile==='extract')loaded=runtime.tryExtractSchemaDocument(input,options);
  else if(entry.profile==='instantiate'){
   const schema=runtime.tryLoadSchemaDocument(input.schema);assert.ok(schema.ok,'Instantiation fixture must contain a valid schema');handle=schema.value;
   const handleBefore=runtime.exportSchemaDocument(handle);loaded=runtime.tryInstantiateDataDocument(handle,input.data,options);assert.ok(equal(runtime.exportSchemaDocument(handle),handleBefore),'Instantiation mutated schema');
  }else if(entry.layer==='edit'){
   const document=runtime.tryCreatePortableRuneTree(input.document);assert.ok(document.ok,'Edit fixture must load');const snapshot=document.value.toRTJ();
   assert.ok(['deleteBranch','addBranch','renameBranch','moveBranch'].includes(input.method),'Unsupported edit method');
   loaded=document.value[input.method](...input.args);
   if(!loaded.ok){assert.ok(equal(document.value.toRTJ(),snapshot),'Rejected edit mutated committed state');assert.ok(equal(input,before),'Edit mutated input');return verdict(loaded);}
   loaded={ok:true,value:document.value};
  }else loaded=runtime.tryParsePortableRuneTree(bytes,rawOptions);
  assert.ok(equal(input,before),'Validation mutated input');
  if(!loaded.ok)return verdict(loaded);
  const isSchema=['schema-only','extract'].includes(entry.profile);
  const exported=isSchema?runtime.exportSchemaDocument(loaded.value):loaded.value.toRTJ();
  if(entry.layer==='detachment'){
   const snapshot=structuredClone(exported);exported.rtInfo.name='detached.rtj';
   assert.ok(equal(runtime.exportSchemaDocument(loaded.value),snapshot),'Export shares state with handle');assert.ok(equal(input,before));return {actual:'accept'};
  }
  if(entry.layer==='stored-value'){assert.ok(equal(exported.data[0].value,entry.storedValue),'Stored value differs');assert.notEqual(Buffer.from(JSON.stringify(exported)).subarray(0,3).toString('hex'),'efbbbf');const reopened=runtime.tryParsePortableRuneTree(JSON.stringify(exported));assert.ok(reopened.ok);assert.ok(equal(reopened.value.toRTJ().data[0].value,entry.storedValue));return {actual:'accept'};}
  if(entry.expected!=='preserve')return {actual:'accept'};
  const expected=parseText(verifyFile(entry.output.path,entry.output.sha256));
  const reloaded=isSchema?runtime.tryParseSchemaDocument(JSON.stringify(exported),rawOptions):runtime.tryParsePortableRuneTree(JSON.stringify(exported),rawOptions);
  if(!reloaded.ok)return {actual:'error',stage:'reload',detail:reloaded.error.message};
  const reexported=isSchema?runtime.exportSchemaDocument(reloaded.value):reloaded.value.toRTJ();
  return equal(exported,expected)&&equal(reexported,expected)?{actual:'preserve'}:{actual:'different',exported,reexported};
 }
 return {assess,schemaFor};
}
