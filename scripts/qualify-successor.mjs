// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Explicit archive checks only. No fixture discovery, publication, tags or dependency installs.
import assert from 'node:assert/strict';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
assert.equal(process.argv[2], '--package-report');
const qualification = JSON.parse(readFileSync(path.resolve(process.argv[3]), 'utf8'));
const extraNodes = [];
for (let i = 4; i < process.argv.length; i += 2) {
  assert.equal(process.argv[i], '--node'); assert.ok(process.argv[i + 1]); extraNodes.push(path.resolve(process.argv[i + 1]));
}
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
const parent = path.join(root, 'tmp/successor-qualification'); mkdirSync(parent, {recursive:true});
const work = mkdtempSync(path.join(parent, 'run-'));
const consumer = path.join(work, 'consumer'), installed = path.join(consumer, 'node_modules/runetree');
mkdirSync(installed, {recursive:true});
const bytes = readFileSync(qualification.archive);
assert.equal(hash(bytes), qualification.sha256);
assert.equal('sha512-' + createHash('sha512').update(bytes).digest('base64'), qualification.integrity);
assert.equal(qualification.version, json(path.join(root, 'package.json')).version);
const report = {status:'running', generatedAt:new Date().toISOString(), work,
  archive:qualification.archive, sha256:qualification.sha256, integrity:qualification.integrity, version:qualification.version,
  packageReport:path.resolve(process.argv[3]), installation:'verified archive extraction; development tools reused through isolated dependency links',
  fixtureRuns:'not run; explicitly excluded', publication:'none; no registry or Git tag changes', checks:[]};
const save = () => write(path.join(work, 'report.json'), report);
save();
function run(executable, args, cwd = consumer, timeout = 120000) {
  const result = spawnSync(executable, args, {cwd, encoding:'utf8', windowsHide:true, timeout, maxBuffer:16 * 1024 * 1024});
  assert.ifError(result.error); assert.equal(result.status, 0, `${executable} ${args.join(' ')}\n${result.stdout}\n${result.stderr}`);
  return result.stdout.trim();
}
const node = (args, cwd = consumer) => run(process.execPath, args, cwd);
const passed = (name, details) => {report.checks.push({name, ok:true, details});save();console.log('PASS ' + name);};
function link(from, to) {
  if (!existsSync(to)) {mkdirSync(path.dirname(to), {recursive:true});symlinkSync(from, to, process.platform === 'win32' ? 'junction' : 'dir');}
}
function files(folder, prefix = '') {
  return readdirSync(folder, {withFileTypes:true}).sort((a,b) => a.name.localeCompare(b.name)).flatMap(entry =>
    entry.isDirectory() ? files(path.join(folder,entry.name), prefix + entry.name + '/') : [{path:prefix + entry.name, sha256:hash(readFileSync(path.join(folder,entry.name)))}]);
}
try {
  const members = run('tar', ['-tf', qualification.archive]).split(/\r?\n/);
  for (const member of members) assert.ok(member.startsWith('package/') && !member.includes(':') && !member.split(/[\\/]/).includes('..'));
  run('tar', ['-xf', qualification.archive, '-C', installed, '--strip-components=1']);
  const manifest = json(path.join(installed,'package.json'));
  assert.equal(manifest.version, report.version);
  write(path.join(consumer,'package.json'), {name:'successor-archive-consumer',private:true,type:'module'});
  write(path.join(consumer,'package-lock.json'), {lockfileVersion:3,packages:{'node_modules/runetree':{version:report.version,resolved:pathToFileURL(report.archive).href,integrity:report.integrity}}});
  link(path.join(root,'node_modules/typescript'),path.join(consumer,'node_modules/typescript'));
  link(path.join(root,'tmp/documentation-consumer/node_modules/@types'),path.join(consumer,'node_modules/@types'));
  const snapshot = files(path.join(qualification.stage,'src'));
  assert.deepEqual(snapshot,files(path.join(root,'src')), 'Source changed after the archive build');
  report.sourceSha256 = hash(JSON.stringify(snapshot)); report.sourceFiles = snapshot;
  report.packageDistSha256 = hash(JSON.stringify(files(path.join(installed,'dist')).map(file => [file.path,file.sha256])));
  passed('archive identity, version and unchanged source snapshot', {node:process.version,typescript:json(path.join(root,'node_modules/typescript/package.json')).version});

  const typeFiles = ['consumer.mts','typed-model.mts','resolved-rules-freeze-views.mts','inferred-adds.mts'];
  for (const file of typeFiles) cpSync(path.join(root,'test/types',file),path.join(consumer,file));
  cpSync(path.resolve(root,'../runetree-dual-edit/projects/data-editor/src/services/editor.document.ts'),path.join(consumer,'editor-document.ts'));
  writeFileSync(path.join(consumer,'migration.mts'), `import {RuneTree,typedRuneSet,createInfoJD,resultOk,type Result,type IRuneData} from 'runetree';
const tree = new RuneTree(typedRuneSet({rtInfo:createInfoJD('migration'),fields:[{id:2,key:'done',type:'bool',required:true}],
  runes:[{id:1,name:'entry',fields:[2]}]}));
// @ts-expect-error success values are nodes, not booleans
const oldBoolean: Result<boolean> = tree.addBranch('/', {rune:'entry',stave:'entry',done:false});
const node = tree.addBranch('/', {rune:'entry',stave:'another',done:false}).unwrap();
// @ts-expect-error a schema-specific mutable node must not be widened to the unrestricted interface
const unrestricted: IRuneData = node;
// A command boundary may deliberately translate node-valued success to its own boolean contract.
const added = tree.addBranch('/', {rune:'entry',stave:'third',done:false});
const command: Result<boolean> = added.ok ? resultOk(true) : added;
void node; void command; void oldBoolean; void unrestricted;
`);
  for (const exact of [false,true]) {
    write(path.join(consumer,'tsconfig.types.json'),{compilerOptions:{strict:true,exactOptionalPropertyTypes:exact,noUncheckedIndexedAccess:true,
      noEmit:true,skipLibCheck:false,types:[],module:'NodeNext',moduleResolution:'NodeNext',target:'ES2022'},files:[...typeFiles,'editor-document.ts','migration.mts']});
    node([path.join(root,'node_modules/typescript/bin/tsc'),'-p','tsconfig.types.json']);
  }
  passed('installed strict declarations and exact-optional contracts', {fixtures:[...typeFiles,'editor-document.ts','migration.mts'],modes:['strict','strict + exactOptionalPropertyTypes'],skipLibCheck:false});

  for (const file of ['schema/runetree-schema.json','schema/rune-set-schema.json','schema/SHA256SUMS'])
    assert.deepEqual(readFileSync(path.join(installed,'dist',file)),readFileSync(path.join(root,'tmp/documentation-consumer/node_modules/runetree/dist',file)),file);
  passed('schema bytes unchanged from published alpha', 'two schemas and schema inventory');

  const guide = readFileSync(path.join(root,'docs/releases/migration.md'),'utf8');
  writeFileSync(path.join(consumer,'next-alpha-api.mts'), /```ts\r?\n([\s\S]*?)```/.exec(guide)[1]);
  write(path.join(consumer,'tsconfig.guide.json'),{compilerOptions:{strict:true,skipLibCheck:false,types:[],module:'NodeNext',target:'ES2022'},files:['next-alpha-api.mts','editor-document.ts']});
  node([path.join(root,'node_modules/typescript/bin/tsc'),'-p','tsconfig.guide.json']);
  assert.equal(node(['next-alpha-api.mjs']),'false undefined task 1');
  passed('packed successor guide compiles and executes', 'false undefined task 1');

  cpSync(path.join(root,'test/runtime-smoke'),path.join(installed,'test/runtime-smoke'),{recursive:true});
  const smokeUrl = pathToFileURL(path.join(installed,'test/runtime-smoke/run-node.mjs')).href;
  const runtimeResults = [];
  for (const executable of [process.execPath,...extraNodes]) {
    const result = JSON.parse(run(executable,['--input-type=module','-e',`const {runNodeTargets}=await import(${JSON.stringify(smokeUrl)});console.log(JSON.stringify(await runNodeTargets()));`]));
    assert.equal(result.length,4); assert.ok(result.every(target => target.ok),JSON.stringify(result));
    runtimeResults.push({executable,node:run(executable,['--version']),targets:result});
  }
  passed('exact-archive runtime entry and bundle smokes',runtimeResults);

  const runtime = path.join(root,'test/qualification/successor-runtime.mjs');
  cpSync(runtime,path.join(consumer,'successor-runtime.mjs'));
  passed('packed adds, structural identity, rollback, metadata and actual EditorDocument',node(['successor-runtime.mjs']));

  node([path.join(root,'scripts/check-documentation.mjs'),'--consumer',consumer,'--artifact',report.archive,'--sha256',report.sha256,'--version',report.version]);
  passed('documentation examples against candidate archive',json(path.join(consumer,'documentation-report.json')));
  const compatibility = JSON.parse(node([path.join(root,'scripts/check-compatibility-doc.mjs'),'--artifact',report.archive,'--sha256',report.sha256,'--version',report.version],root));
  passed('packed compatibility guide',compatibility);

  const utilsSource = path.resolve(root,'../runetree-ts-utils'), utils = path.join(work,'utils');
  mkdirSync(utils);cpSync(path.join(utilsSource,'src'),path.join(utils,'src'),{recursive:true});
  cpSync(path.join(utilsSource,'package.json'),path.join(utils,'package.json'));
  const utilsConfig = json(path.join(utilsSource,'tsconfig.json'));utilsConfig.compilerOptions.skipLibCheck = false;
  write(path.join(utils,'tsconfig.json'),utilsConfig);
  link(installed,path.join(utils,'node_modules/runetree'));
  for (const entry of readdirSync(path.join(utilsSource,'node_modules'),{withFileTypes:true})) {
    if (!entry.name.startsWith('.') && entry.name !== 'runetree') link(path.join(utilsSource,'node_modules',entry.name),path.join(utils,'node_modules',entry.name));
  }
  node([path.join(root,'node_modules/typescript/bin/tsc'),'-p',path.join(utils,'tsconfig.json')],utils);
  const utilsFiles = files(path.join(utils,'src'));assert.deepEqual(utilsFiles,files(path.join(utilsSource,'src')));
  writeFileSync(path.join(utils,'consumer.mjs'), `import assert from 'node:assert/strict';
import {RuneTree,tryCreateRuneSet,createInfoJD,RUNE_SET_SCHEMA} from 'runetree';
import {placeHolderRune} from './dist/authoring/index.js';
import {formatRuneTreeError} from './dist/errors/index.js';
const rules=tryCreateRuneSet({$id:RUNE_SET_SCHEMA,rtInfo:createInfoJD('utilityProbe'),
  fields:[{id:2,key:'done',type:'bool',required:true}],runes:[{id:1,name:'entry',fields:[2]}]}).unwrap();
const placeholder=placeHolderRune(rules.toRTJ(),'entry');
assert.equal(typeof placeholder.value.rune,'number');assert.equal(typeof placeholder.value.done,'boolean');
const tree=new RuneTree(rules.toRTJ());
const node=tree.addBranch('/',{rune:'entry',stave:'entry',done:false}).unwrap();
const rejected=node.setKey('done','yes');assert.equal(rejected.ok,false);
const message=formatRuneTreeError(rejected.error);assert.ok(typeof message==='string' && message.length>0);
assert.equal(node.getKey('done').unwrap(),false);
console.log(JSON.stringify({placeholderRune:placeholder.value.rune,formattedError:message}));`);
  const utilityOutput = node(['consumer.mjs'],utils);
  passed('unchanged downstream utils source builds and representative helpers run', {version:json(path.join(utils,'package.json')).version,sourceSha256:hash(JSON.stringify(utilsFiles)),sourceFiles:utilsFiles,output:utilityOutput,
    scope:'source compatibility only; published utils peer range remains pinned to alpha.1; no downstream package publication or peer migration'});

  const browser = path.join(work,'browser');mkdirSync(browser);
  const example = path.join(root,'examples/browser-vite');
  for (const file of readdirSync(example,{withFileTypes:true}).filter(entry => entry.isFile())) cpSync(path.join(example,file.name),path.join(browser,file.name));
  const browserManifest = json(path.join(browser,'package.json'));browserManifest.dependencies.runetree = pathToFileURL(report.archive).href;write(path.join(browser,'package.json'),browserManifest);
  const lock = json(path.join(browser,'package-lock.json'));
  lock.packages[''].dependencies.runetree = pathToFileURL(report.archive).href;
  lock.packages['node_modules/runetree'] = {version:report.version,resolved:pathToFileURL(report.archive).href,integrity:report.integrity};write(path.join(browser,'package-lock.json'),lock);
  link(installed,path.join(browser,'node_modules/runetree'));
  for (const name of ['vite','rolldown','typescript','playwright']) link(path.join(example,'node_modules',name),path.join(browser,'node_modules',name));
  const measure = path.join(browser,'measure.mjs');
  writeFileSync(measure,readFileSync(measure,'utf8').replace("assert.equal(installed.version, '0.9.4-alpha.1')",`assert.equal(installed.version, '${report.version}')`)
    .replace('sha512-9ys3GIe9VrXa3MmbLKX36ppWmevckinbEKF9r9JNq8v09WA4g5hQfaTcYCrzR/hCnQYEePvk/CssqCQ2HPzD4A==',report.integrity));
  const verify = path.join(browser,'verify-browser.mjs');
  writeFileSync(verify,readFileSync(verify,'utf8').replace('This pinned published-package example only; not unreleased core,', 'This exact unpublished successor archive example only; not other builds,')
    .replace('package:bundles.package,version:bundles.version,', `archiveSha256:'${report.sha256}',package:bundles.package,version:bundles.version,`));
  node([path.join(root,'node_modules/typescript/bin/tsc'),'-p',path.join(browser,'tsconfig.json')],browser);
  node(['measure.mjs'],browser);
  report.browserWork=browser; report.status='browser pending';save();
  console.log(JSON.stringify({report:path.join(work,'report.json'),browserWork:browser,next:'Run node verify-browser.mjs in browserWork, then attach reports/browser.json to the qualification record.'},null,2));
} catch (error) {
  report.status='failed';report.failure=error.stack;save();throw error;
}
