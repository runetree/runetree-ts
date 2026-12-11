// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {readFileSync} from 'node:fs';
import Ajv from 'ajv';
import {expect, test} from 'vitest';
import {tryCreatePortableRuneTree, tryInstantiateDataDocument, tryParsePortableRuneTree, tryParseSchemaDocument} from '../../src/index.ts';
import {structuralPresets, structuralOptions} from '../fixtures/structural-presets.mjs';
import runeSetSchema from '../../src/schema/rune-set-schema.json';
import documentSchema from '../../src/schema/runetree-schema.json';
const read = file => JSON.parse(readFileSync(new URL('../../examples/'+file,import.meta.url),'utf8'));
const unwrap = result => {if(!result.ok)throw result.error;return result.value;};
const ajv = new Ajv({strict:false});ajv.addSchema(runeSetSchema);const validate=ajv.compile(documentSchema);
const example=read('runeStructures.rtj');
test.each(structuralPresets.map((preset,i)=>[preset.name,preset,i+1]))('%s example resolves its exact structural properties',(_,preset,id)=>{
 const doc=unwrap(tryCreatePortableRuneTree(example));
 expect(structuralOptions(doc.runeSet.getRune(id))).toEqual(structuralOptions(preset));
 expect(doc.runeSet.getRune(id).toRTJ()).not.toHaveProperty('rule');
});
test('common-name guide and sample-data guide agree with all eight presets',()=>{
 for(const path of ['../../docs/runesets/runes.md','../../examples/sample-data.md']){
  const text=readFileSync(new URL(path,import.meta.url),'utf8');
  for(const p of structuralPresets)expect(text).toContain(`| ${p.name} | ${p.minCount} | ${p.maxCount} | ${p.childKeys} |`);
 }
});
test('all-eight example is schema valid and round trips with nested indexed lists',()=>{
 expect(validate(example),JSON.stringify(validate.errors)).toBe(true);
 const doc=unwrap(tryParsePortableRuneTree(JSON.stringify(example)));
 const cell=unwrap(doc.getBranch('/requiredSingleListRune/0/0'));
 expect(cell.runeId).toBe(11);
 expect(doc.deleteBranch('/requiredSingleListRune/0').ok).toBe(false);
 expect(doc.deleteBranch('/requiredSingleListRune/0/0').ok).toBe(false);
 expect(tryCreatePortableRuneTree(doc.toRTJ()).ok).toBe(true);
});
test.each(['projectWorkspace.rtj','indexedReadingQueue.rtj'])('%s uses structural declarations',file=>{
 const input=read(file);expect(validate(input),JSON.stringify(validate.errors)).toBe(true);
 const doc=unwrap(tryCreatePortableRuneTree(input));
 expect(doc.toRTJ()).not.toHaveProperty('formatVersion');expect(doc.toRTJ().runeSet).not.toHaveProperty('formatVersion');
});

test('README quickstart executes with its documented output and saved document',()=>{
 const readme=readFileSync(new URL('../../README.md',import.meta.url),'utf8');
 const fence=String.fromCharCode(96).repeat(3);
 const schemaText=readFileSync(new URL('../../examples/taskRunes.rtj',import.meta.url),'utf8');
 // The README shows the quickstart schema verbatim.
 expect(readme.match(new RegExp(fence+'json\\r?\\n([\\s\\S]*?)'+fence))[1]).toBe(schemaText.replaceAll('\r',''));
 const code=readme.match(new RegExp(fence+'js\\r?\\n([\\s\\S]*?)'+fence))[1].replace(/^import [\s\S]*?;\r?$/gm,'');
 const files=new Map([['taskRunes.rtj',schemaText]]),logs=[];
 new Function('tryInstantiateDataDocument','tryParsePortableRuneTree','tryParseSchemaDocument','readFileSync','writeFileSync','console',code)(
  tryInstantiateDataDocument,tryParsePortableRuneTree,tryParseSchemaDocument,name=>files.get(name),(name,value)=>files.set(name,value),
  {log:line=>logs.push(line)});
 const documentedOutput=readme.match(new RegExp(fence+'text\\r?\\n([\\s\\S]*?)'+fence))[1].trim().split(/\r?\n/);
 expect(logs).toEqual(documentedOutput);
 expect(tryParsePortableRuneTree(files.get('workspace.rtj')).ok).toBe(true);
});
test('package excludes docs and includes its referenced examples',()=>{
 const pkg=JSON.parse(readFileSync(new URL('../../package.json',import.meta.url),'utf8'));
 expect(pkg.files).not.toContain('docs');
 for(const file of ['runeStructures.rtj','projectWorkspace.rtj','indexedReadingQueue.rtj'])expect(pkg.files).toContain('examples/'+file);
});

