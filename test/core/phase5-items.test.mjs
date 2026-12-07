// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {expect,test} from 'vitest';
import Ajv from 'ajv';
import descriptionSchema from '../../src/schema/rune-set-schema.json';
import documentSchema from '../../src/schema/runetree-schema.json';
import {RuneTree,RUNETREE_SCHEMA,createInfoJD,tryCreatePortableRuneTree} from '../../src/internal.ts';
import {resolveStoredRuneSetRules as resolveRuneSetRules} from "../../src/runeset/resolved-rules.ts";
import {getBuiltinValidator} from '../../src/core/builtin-types.ts';
import {compileFixedType} from '../../src/core/constraints.ts';
const cases=[
 ['uuid-v7',[
  // RFC 9562 Appendix A.6 and syntactic timestamp extremes.
  '017F22E2-79B0-7CC3-98C4-DC0C0C07398F','017f22e2-79b0-7cc3-98c4-dc0c0c07398f',
  '017f22E2-79B0-7cC3-98c4-Dc0C0c07398F',
  ...['8','9','a','b'].map(v=>`00000000-0000-7000-${v}000-000000000000`),
  'ffffffff-ffff-7fff-bfff-ffffffffffff'
 ],[
  '00000000-0000-0000-0000-000000000000','ffffffff-ffff-ffff-ffff-ffffffffffff',
  '919108f7-52d1-4320-9bac-f847db4148a8','017f22e2-79b0-6cc3-98c4-dc0c0c07398f',
  ...['0','7','c','f'].map(v=>`017f22e2-79b0-7cc3-${v}8c4-dc0c0c07398f`),
  '017f22e279b0-7cc3-98c4-dc0c0c07398f','017f22e2-79b0-7cc3-98c4-dc0c0c07398',
  '０17f22e2-79b0-7cc3-98c4-dc0c0c07398f','017f22e2-79b0-7cc3-98c4-dc0c0c07398f\n',
  '{017f22e2-79b0-7cc3-98c4-dc0c0c07398f}','urn:uuid:017f22e2-79b0-7cc3-98c4-dc0c0c07398f',
  '017f22e279b07cc398c4dc0c0c07398f',' 017f22e2-79b0-7cc3-98c4-dc0c0c07398f',
  '017f22e2-79b0-7cc3-98c4-dc0c0c07398f ',null,7,{},[],new String('017f22e2-79b0-7cc3-98c4-dc0c0c07398f')
 ]],
 ['date',['0001-01-01','9999-12-31','2000-02-29','2024-02-29','1900-02-28'],['0000-01-01','1900-02-29','2023-02-29','2024-04-31','2024-13-01','2024-00-01','2024-01-00','2024-1-01','２０２４-01-01','2024-01-01\n',new Date()]],
 ['uuid',['00000000-0000-0000-0000-000000000000','ABCDEF00-1234-4ABC-ABCD-1234567890AB'],['017f22e2-79b0-7cc3-98c4-dc0c0c07398f','abcdef00-1234-1abc-abcd-1234567890ab','abcdef00-1234-4abc-7bcd-1234567890ab','abcdef0012344abcabcd1234567890ab','00000000-0000-0000-0000-000000000000\n',null]],
 ['vec2',[[1,-0],[-1,2.5]],[[],[1],[1,2,3],[1,Infinity],[1,'2'],new Float64Array([1,2]),Array(2),Object.assign([1,2],{extra:1})]],
 ['timestamp-ms',[-8640000000000000,0,8640000000000000],[-8640000000000001,8640000000000001,0.5,Infinity,'0',new Number(0)]],
 ['int32',[-2147483648,-0,2147483647],[-2147483649,2147483648,0.5,NaN,'1',new Number(1)]],
 ['ary-safe-int',[[],[Number.MIN_SAFE_INTEGER,0,Number.MAX_SAFE_INTEGER]],[[Number.MAX_SAFE_INTEGER+1],[1.5],[NaN],[null],Array(1)]],
 ['obj-safe-int',[{},{minimum:Number.MIN_SAFE_INTEGER,maximum:Number.MAX_SAFE_INTEGER}],[{x:Number.MAX_SAFE_INTEGER+1},{x:1.5},{constructor:1},{x:null},{x:[1]}]],
 ['base64url',['','Zg','Zm8','Zm9v','_w','__8','AA'],['A','Zg=','Zh','Zm9','+w','/w','AA\n','AA ','ＡＡ',false]],
 ['hex',['','00','aAbB','DEADBEEF'],['0','0x00','00 ','00\n','gg','ＡＡ',0]]
];
const ajv=new Ajv({logger:false}),validDescription=ajv.compile(descriptionSchema),validDocument=ajv.compile(documentSchema);
function file(type,value){return { $id:RUNETREE_SCHEMA[0],rtInfo:createInfoJD('items.rtj'),runeSet:{ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", rtInfo:createInfoJD('items'),fields:[{id:2,key:'value',type}],runes:[{id:1,name:'entry',fields:[2],parentIds:[0,1],childIds:[1]}]},data:[{rune:1,stave:'root',value}]};}
test.each(cases)('%s agrees across intrinsic, compiled, resolved, load, mutation and portable paths',(type,valid,invalid)=>{
 const validator=getBuiltinValidator(type),compiled=compileFixedType(validator);
 expect(typeof compiled).toBe('function');
 for(const value of valid){
  expect(validator.isValue(value)).toBe(true);expect(compiled(value)).toBe(true);
  const doc=new RuneTree(file(type,value)),rules=resolveRuneSetRules(doc.runeSet);
  expect(rules.validator(2).isValue(value)).toBe(true);
  expect(doc.data[0].setKey('value',value).ok).toBe(true);expect(doc.data[0].updateKeys({value}).ok).toBe(true);
  expect(doc.addData('/',{rune:1,stave:'added',value}).ok).toBe(true);
  const saved=doc[STORAGE_SNAPSHOT]();expect(validDescription(saved.runeSet)).toBe(true);expect(validDocument(saved)).toBe(true);
  expect(tryCreatePortableRuneTree(saved).ok).toBe(true);expect(new RuneTree(saved)[STORAGE_SNAPSHOT]()).toEqual(JSON.parse(JSON.stringify(saved)));
 }
 const doc=new RuneTree(file(type,valid[0])),before=doc[STORAGE_SNAPSHOT]();
 for(const value of invalid){expect(validator.isValue(value)).toBe(false);expect(compiled(value)).toBe(false);expect(doc.data[0].setKey('value',value).ok).toBe(false);expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);}
});
test('byte encodings validate canonical pad bits and every byte value',()=>{
 const check=getBuiltinValidator('base64url').isValue;
 for(let byte=0;byte<256;byte++){const encoded=Buffer.from([byte]).toString('base64url');expect(check(encoded)).toBe(true);}
 for(let length=0;length<40;length++){const bytes=Buffer.from(Array.from({length},(_,i)=>(i*71)&255));expect(check(bytes.toString('base64url'))).toBe(true);}
});
test.each(['ary-bool','ary-num','ary-str','obj-bool','obj-num','obj-str','ary-safe-int','obj-safe-int'])('%s empty remains present and obeys zero maxima/positive minima',type=>{
 const empty=type.startsWith('ary')?[]:{},count=type.startsWith('ary')?'Items':'Properties';
 const input=file(type,empty);input.runeSet.fields[0].required=true;input.runeSet.fields[0].constraint={['max'+count]:0};
 const doc=new RuneTree(input);expect(doc.data[0].getKey('value').value).toEqual(empty);expect(doc.data[0].setKey('value',undefined).ok).toBe(false);
 input.runeSet.fields[0].constraint={['min'+count]:1};expect(()=>new RuneTree(input)).toThrow();
});
