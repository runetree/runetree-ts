// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Attach independently executed real-browser evidence to an existing archive qualification.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

assert.equal(process.argv[2],'--report');
const root=fileURLToPath(new URL('../',import.meta.url)), file=path.resolve(process.argv[3]);
const read=file=>JSON.parse(readFileSync(file,'utf8'));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const report=read(file);
assert.equal(report.status,'browser pending');
assert.equal(hash(readFileSync(report.archive)),report.sha256);
assert.ok(report.checks.length===9 && report.checks.every(check=>check.ok));
for(const source of report.sourceFiles) assert.equal(hash(readFileSync(path.join(root,'src',source.path))),source.sha256);
const bundleFile=path.join(report.browserWork,'reports/bundles.json');
const browserFile=path.join(report.browserWork,'reports/browser.json');
const bundles=read(bundleFile), browser=read(browserFile);
assert.equal(browser.archiveSha256,report.sha256);
for(const data of [browser,bundles]) {
  assert.equal(data.version,report.version);
  assert.equal(data.integrity,report.integrity);
  assert.equal(data.packageDistSha256,report.packageDistSha256);
}
assert.equal(browser.bundleReportSha256,hash(readFileSync(bundleFile)));
assert.equal(browser.fixtureSha256,hash(readFileSync(path.join(report.browserWork,'reports/fixture.rtj'))));
assert.equal(browser.secureContext,true);
assert.equal(browser.checks.length,13);
assert.ok(browser.checks.every(check=>check.ok));
assert.deepEqual(browser.errors,[]);
for(const source of bundles.sourceHashes) assert.equal(hash(readFileSync(path.join(report.browserWork,source.path))),source.sha256);
for(const variant of bundles.variants) {
  const directory=variant.mode==='editor'?'dist':'dist-'+variant.mode;
  for(const asset of variant.assets) assert.equal(hash(readFileSync(path.join(report.browserWork,directory,asset.path))),asset.sha256);
}
report.checks.push({name:'real Chromium integration and all three exact-archive consumer bundles',ok:true,
  details:{browser:browser.browser,checks:browser.checks.length,browserReportSha256:hash(readFileSync(browserFile)),
    bundleReportSha256:hash(readFileSync(bundleFile)),variants:bundles.variants.map(({mode,totals})=>({mode,totals}))}});
report.harnessFiles=['scripts/qualify-package.mjs','scripts/qualify-successor.mjs','scripts/finalize-successor.mjs',
  'scripts/check-documentation.mjs','scripts/check-compatibility-doc.mjs','test/qualification/successor-runtime.mjs',
  ...['consumer.mts','typed-model.mts','resolved-rules-freeze-views.mts','inferred-adds.mts'].map(file=>'test/types/'+file)]
  .map(file=>({file,sha256:hash(readFileSync(path.join(root,file)))}));
report.downstreamEditorSource={file:'../runetree-dual-edit/projects/data-editor/src/services/editor.document.ts',
  sha256:hash(readFileSync(path.join(report.work,'consumer/editor-document.ts')))};
report.compatibilityNotes=[
  'addBranch and protected add preparations return live nodes; boolean-result consumers/overrides must migrate.',
  'Keep inferred schema-specific node types; unrestricted mutable IRuneData annotations are not a universal widening target.',
  'Utils source compiled and representative helpers ran; its published peer range still selects alpha.1 and was not changed.',
  'The actual EditorDocument restoration subclass passed; the complete editor application and its boolean command wrappers are not qualified unchanged.',
  'Browser evidence is one small-fixture Chromium integration, not large-document performance or other browsers.',
  'No corpus, independent-language exchange, publication, npm tag change or deployment is claimed.',
  'This is a staged production build/archive qualification; ordinary prepack lifecycle variants were not rerun in this step.'
];
report.status='qualified for recorded local scope';
report.completedAt=new Date().toISOString();
writeFileSync(file,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({report:file,version:report.version,archive:report.archive,sha256:report.sha256,status:report.status,checks:report.checks.length},null,2));
