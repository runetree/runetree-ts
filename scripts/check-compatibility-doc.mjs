// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Focused documentation checks only: no corpus, build, install or qualification runner.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const project=fileURLToPath(new URL('../',import.meta.url));
const options={};
for(let i=2;i<process.argv.length;i+=2){
 const key=process.argv[i],value=process.argv[i+1];
 assert.ok(['--artifact','--sha256','--version'].includes(key)&&value&&!value.startsWith('--'),'Expected --artifact FILE --sha256 DIGEST');
 assert.ok(!Object.hasOwn(options,key),'Duplicate option');options[key]=value;
}
assert.ok(options['--artifact']&&/^[a-f0-9]{64}$/.test(options['--sha256']??''),'Supply an identified packed artifact');
const archive=path.resolve(options['--artifact']),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
assert.equal(sha(readFileSync(archive)),options['--sha256'],'Archive digest mismatch');
const temp=path.join(project,'tmp');mkdirSync(temp,{recursive:true});
const work=mkdtempSync(path.join(temp,'compatibility-doc-')),consumer=path.join(work,'consumer');
mkdirSync(consumer,{recursive:true});writeFileSync(path.join(consumer,'package.json'),JSON.stringify({private:true,type:'module'}));
const installed=path.join(consumer,'node_modules/runetree');mkdirSync(installed,{recursive:true});
function run(command,args,cwd=consumer){
 const result=spawnSync(command,args,{cwd,encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:8*1024*1024});
 assert.ifError(result.error);assert.equal(result.status,0,result.stdout+result.stderr);
 return result.stdout.trim();
}
const entries=run('tar',['-tf',archive]).split(/\r?\n/);
for(const entry of entries)assert.ok(entry.startsWith('package/')&&!entry.split(/[\\/]/).includes('..')&&!entry.includes(':'),'Unsafe archive member');
run('tar',['-xf',archive,'-C',installed,'--strip-components=1']);
const manifest=JSON.parse(readFileSync(path.join(installed,'package.json')));
const expectedVersion=options['--version']??JSON.parse(readFileSync(path.join(project,'package.json'))).version;
assert.equal(manifest.name,'runetree');assert.equal(manifest.version,expectedVersion);
assert.deepEqual(Object.keys(manifest.exports).sort(),['.','./extend','./schema/runetree-schema.json','./schema/rune-set-schema.json','./error-rules.json','./package.json'].sort());
assert.equal(Object.keys(manifest.dependencies??{}).length,0);
const runesetsDoc=readFileSync(path.join(project,'docs/runesets/runesets.md'),'utf8');
const extendingDoc=readFileSync(path.join(project,'docs/trees/extending.md'),'utf8');
const compatibilityDoc=readFileSync(path.join(project,'docs/reference/compatibility.md'),'utf8');
const jsSnippets=[...runesetsDoc.matchAll(/```js\r?\n([\s\S]*?)```/g)].map(s=>s[1]);
const js=jsSnippets.find(code=>code.includes('exportSchemaDocument'));
const ts=[...extendingDoc.matchAll(/```ts\r?\n([\s\S]*?)```/g)][0]?.[1];
assert.ok(js&&ts,'Missing saved-definition JS or extension TS example');
writeFileSync(path.join(consumer,'saved-definition.mjs'),js);
const jsOutput=run(process.execPath,['saved-definition.mjs']);assert.equal(jsOutput,'rtIdx0, rtIdx1');
writeFileSync(path.join(consumer,'extension.mts'),ts);
const tsc=path.join(project,'node_modules/typescript/bin/tsc');
run(process.execPath,[tsc,'--ignoreConfig','--strict','--skipLibCheck','--module','NodeNext','--moduleResolution','NodeNext','--target','ES2022','--outDir','typed','extension.mts']);
const tsOutput=run(process.execPath,['typed/extension.mjs']);assert.equal(tsOutput,'true');
const slug=text=>text.toLowerCase().replace(/[`]/g,'').replace(/[^\p{L}\p{N}_ -]/gu,'').replaceAll(' ','-');
const links=[];
function checkLink(from,target){
 if(/^(https?:|mailto:)/.test(target))return;
 const [relative,anchor]=target.split('#'),file=path.resolve(path.dirname(from),relative||path.basename(from));
 assert.ok(existsSync(file),'Missing link '+target+' in '+from);
 if(anchor){
  const text=readFileSync(file,'utf8'),headings=[...text.matchAll(/^#{1,6} (.+)$/gm)].map(m=>slug(m[1].trim()))
    .concat([...text.matchAll(/<a id="([^"]+)"><\/a>/g)].map(m=>m[1]));
  assert.ok(headings.includes(anchor),'Missing anchor '+target);
 }
 const relativeFile=path.relative(project,file).replaceAll('\\','/');
 const selectedBy=entry=>relativeFile===entry||relativeFile.startsWith(entry+'/');
 const selected=manifest.files.some(entry=>!entry.startsWith('!')&&selectedBy(entry));
 const excluded=manifest.files.some(entry=>entry.startsWith('!')&&selectedBy(entry.slice(1)));
 const packageLocal=!relativeFile.startsWith('../')&&
  (['README.md','package.json'].includes(relativeFile)||(selected&&!excluded));
 links.push({from:path.relative(project,from),target,scope:packageLocal?'package-local':'repository documentation or evidence'});
}
function markdownFiles(directory){
 return readdirSync(directory,{withFileTypes:true}).flatMap(entry=>{
  const file=path.join(directory,entry.name);
  return entry.isDirectory()?markdownFiles(file):file.endsWith('.md')?[file]:[];
 });
}
for(const from of [path.join(project,'README.md'),...markdownFiles(path.join(project,'docs'))]){
 const text=readFileSync(from,'utf8');
 for(const match of text.matchAll(/\[[^\]]+\]\(([^)]+)\)/g))checkLink(from,match[1]);
}
for(const relative of ['README.md','docs/trees/rtj-format.md','docs/releases/runtime-support.md','docs/reference/limits.md']){
 const from=path.join(project,relative),text=readFileSync(from,'utf8');
 const inbound=[...text.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)].filter(m=>m[1].includes('compatibility.md'));
 assert.ok(inbound.length,'Missing compatibility guidance in '+relative);
 for(const match of inbound)checkLink(from,match[1]);
}
const report={date:new Date().toISOString(),scope:'Focused snippets/declarations/links against the supplied digest-identified release archive',archive,sha256:options['--sha256'],version:manifest.version,node:process.version,documentationSha256:sha(Buffer.from(compatibilityDoc)),savedDefinition:{passed:true,output:jsOutput},extension:{strictTypes:true,passed:true,output:tsOutput},links,corpusTests:'not run',work};
writeFileSync(path.join(work,'report.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:true,version:report.version,examples:2,links:links.length,report:path.join(work,'report.json')}));
