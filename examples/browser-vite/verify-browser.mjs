import assert from 'node:assert/strict';
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {resolve, sep, extname} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const bundles = JSON.parse(readFileSync('reports/bundles.json','utf8'));
for (const source of bundles.sourceHashes) assert.equal(hash(readFileSync(source.path)), source.sha256, 'Changed measurement source: ' + source.path);
for (const asset of bundles.variants.find(variant => variant.mode === 'editor').assets)
  assert.equal(hash(readFileSync('dist/' + asset.path)),asset.sha256);
const browser = await chromium.launch({headless:true});
const context = await browser.newContext({acceptDownloads:true,viewport:{width:1000,height:900}});
const page = await context.newPage();
const errors = [];
page.on('pageerror',error => errors.push(String(error)));
page.on('console',message => { if (message.type() === 'error') errors.push(message.text()); });
const root = resolve('dist');
const assetsFor = mode => bundles.variants.find(variant => variant.mode === mode).assets;
await page.route('**/*', async route => {
  const url = new URL(route.request().url());
  for (const mode of ['small', 'full']) {
    if (url.pathname === '/' + mode + '.html') return route.fulfill({contentType:'text/html',body:'<!doctype html><script type="module" src="/__' + mode + '/' + assetsFor(mode)[0].path + '"></script>'});
    if (url.pathname.startsWith('/__' + mode + '/')) {
      const asset = assetsFor(mode).find(asset => url.pathname === '/__' + mode + '/' + asset.path);
      if (!asset) return route.abort();
      const bytes = readFileSync('dist-' + mode + '/' + asset.path);
      assert.equal(hash(bytes),asset.sha256);
      return route.fulfill({contentType:'application/javascript',body:bytes});
    }
  }
  const file = resolve(root,'.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
  if (url.origin !== 'http://localhost' || !file.startsWith(root + sep)) return route.abort();
  try {
    const contentType = {'.html':'text/html','.js':'application/javascript','.css':'text/css'}[extname(file)] ?? 'application/octet-stream';
    return route.fulfill({status:200,contentType,body:readFileSync(file)});
  } catch { return route.fulfill({status:404,body:'Not found'}); }
});
const checks = [];
const check = (name, condition) => { assert.ok(condition,name);checks.push({name,ok:true}); };
mkdirSync('reports',{recursive:true});
try {
  await page.goto('http://localhost/',{waitUntil:'networkidle'});
  check('secure localhost context', await page.evaluate(() => isSecureContext));
  check('save disabled before load',await page.locator('#save').isDisabled());
  await page.locator('#sample').click();
  check('sample loaded',await page.locator('#status').textContent() === 'Loaded task file.');
  await page.locator('#complete').click();
  check('valid edit committed',JSON.parse(await page.locator('#document').textContent()).data[0].branches[0].done === true);
  const before = await page.locator('#document').textContent();
  await page.locator('#reject').click();
  check('invalid edit rejected with rule', (await page.locator('#status').textContent()).includes('field.value.invalid'));
  check('rejected edit preserved document', before === await page.locator('#document').textContent());
  const pending = page.waitForEvent('download');await page.locator('#save').click();const download = await pending;
  await download.saveAs('reports/browser-tasks.rtj');
  const text = readFileSync('reports/browser-tasks.rtj','utf8');
  check('download has expected filename',download.suggestedFilename() === 'browser-tasks.rtj');
  check('export contains edited value',JSON.parse(text).data[0].branches[0].done === true);
  await page.locator('#sample').click();
  await page.locator('#file').setInputFiles({name:'saved.rtj',mimeType:'application/json',buffer:Buffer.from(text)});
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Loaded task file.' && JSON.parse(document.querySelector('#document').textContent).data[0].branches[0].done);
  check('download reopens through file input', true);
  const reopened = await page.locator('#document').textContent();
  await page.locator('#file').setInputFiles({name:'invalid.rtj',mimeType:'application/json',buffer:Buffer.from('{"broken":true}')});
  await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Load rejected:'));
  check('invalid file preserves previous document',reopened === await page.locator('#document').textContent());
  const benchmark = await page.evaluate(() => window.runRuneTreeBenchmark());
  const {fixture,...timings} = benchmark;
  writeFileSync('reports/fixture.rtj',fixture);
  const percentile = (samples,p) => [...samples].sort((a,b) => a-b)[Math.ceil(samples.length*p)-1];
  const summary = Object.fromEntries(Object.entries(timings.samples).map(([operation,samples]) => [operation,{p50Ms:percentile(samples,.5),p95Ms:percentile(samples,.95)}]));
  await page.goto('http://localhost/small.html', {waitUntil:'networkidle'});
  check('small validation build executes', await page.evaluate(text => globalThis.validateRTJ(text).ok, text));
  await page.goto('http://localhost/full.html', {waitUntil:'networkidle'});
  check('full public API build executes', await page.evaluate(text => new globalThis.runetree.RuneTree(JSON.parse(text)).getRootStaves().includes('weekend'), text));
  await page.goto('http://localhost/', {waitUntil:'networkidle'});
  await page.locator('#sample').click();
  check('no browser JavaScript errors',errors.length === 0);
  await page.screenshot({path:'reports/browser.png',fullPage:true});
  const report = {generatedAt:new Date().toISOString(), browser:browser.version(),userAgent:await page.evaluate(() => navigator.userAgent),
    secureContext:await page.evaluate(() => isSecureContext), headless:true,
    transport:'Real Chromium; Playwright routes localhost requests to measured static build bytes. No remote requests or network timing claims.',
    package:bundles.package,version:bundles.version,integrity:bundles.integrity,packageDistSha256:bundles.packageDistSha256,
    bundleReportSha256:hash(readFileSync('reports/bundles.json')),fixtureSha256:hash(fixture),fixtureBytes:Buffer.byteLength(fixture),fixtureRecordDepth:2,
    timings:{...timings,summary,protocol:'Warm operations on a two-record fixture; 3 warmups then 9 samples. Setup/reset excluded; parse includes expect checks; export includes toRTJ and JSON stringify. Timer precision and JIT/GC limit interpretation.'},
    checks,errors, qualification:'This pinned published-package example only; not other source revisions, all browsers, large-workload performance or cross-language exchange.'};
  writeFileSync('reports/browser.json',JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({browser:report.browser,checks:checks.length,summary},null,2));
} finally {await context.close();await browser.close();}
