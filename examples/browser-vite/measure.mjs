import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cpus} from 'node:os';
import {readFileSync, readdirSync, mkdirSync, writeFileSync} from 'node:fs';
import {gzipSync, brotliCompressSync, constants} from 'node:zlib';
import {build} from 'vite';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const readJSON = path => JSON.parse(readFileSync(path, 'utf8'));
const installed = readJSON('node_modules/runetree/package.json');
const lock = readJSON('package-lock.json');
const expected = 'sha512-9ys3GIe9VrXa3MmbLKX36ppWmevckinbEKF9r9JNq8v09WA4g5hQfaTcYCrzR/hCnQYEePvk/CssqCQ2HPzD4A==';
assert.equal(installed.version, '0.9.4-alpha.1');
assert.equal(lock.packages['node_modules/runetree'].integrity, expected);
const files = (folder, prefix = '') => readdirSync(folder, {withFileTypes:true}).sort((a,b) => a.name.localeCompare(b.name)).flatMap(entry =>
  entry.isDirectory() ? files(folder + '/' + entry.name, prefix + entry.name + '/') : [{path:prefix + entry.name, bytes:readFileSync(folder + '/' + entry.name)}]);
const size = bytes => ({rawBytes:bytes.length, gzipBytes:gzipSync(bytes, {level:9}).length,
  brotliBytes:brotliCompressSync(bytes, {params:{[constants.BROTLI_PARAM_QUALITY]:11}}).length});
const variants = [];
for (const mode of ['small', 'editor', 'full']) {
  await build({mode});
  const output = mode === 'editor' ? 'dist' : 'dist-' + mode;
  const assets = files(output).filter(file => file.path.endsWith('.js')).map(file => ({path:file.path, sha256:hash(file.bytes), ...size(file.bytes)}));
  const modules = readJSON('reports/modules-' + mode + '.json');
  variants.push({mode, assets, totals:Object.fromEntries(['rawBytes','gzipBytes','brotliBytes'].map(key => [key, assets.reduce((sum,asset) => sum + asset[key],0)])),
    retainedModules:modules.filter(module => module.renderedLength > 0),
    nativeInitialization:modules.filter(module => module.id.endsWith('/global/native.js'))});
}
const prebuilt = readFileSync('node_modules/runetree/dist/runetree.esm.js');
const sources = ['package.json','package-lock.json','tsconfig.json','vite.config.mjs','index.html','main.ts','small.ts','full.ts','measure.mjs','verify-browser.mjs'];
const report = {generatedAt:new Date().toISOString(), package:installed.name, version:installed.version,
  integrity:expected, resolved:lock.packages['node_modules/runetree'].resolved,
  packageDistSha256:hash(JSON.stringify(files('node_modules/runetree/dist').map(file => [file.path,hash(file.bytes)]))),
  lockfileSha256:hash(readFileSync('package-lock.json')),
  tools:Object.fromEntries(['vite','rolldown','typescript','playwright'].map(name => [name,readJSON('node_modules/' + name + '/package.json').version])),
  node:process.version, platform:process.platform + '-' + process.arch, cpu:cpus()[0].model,
  settings:{target:'es2022',minify:'oxc',sourcemap:false,modulePreloadPolyfill:false,base:'./', packageSideEffects:installed.sideEffects,
    compression:'Each emitted JS asset compressed separately: gzip level 9, Brotli quality 11. HTML/CSS excluded.'},
  sourceHashes:sources.map(path => ({path,sha256:hash(readFileSync(path))})),
  variants, prebuilt:{path:'runetree/dist/runetree.esm.js',sha256:hash(prebuilt), ...size(prebuilt)}};
mkdirSync('reports',{recursive:true});writeFileSync('reports/bundles.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({variants:variants.map(({mode,totals,nativeInitialization}) => ({mode,totals,nativeInitialization})),prebuilt:report.prebuilt},null,2));
