// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Runs documentation sources against an identified installed published package or local archive.
// No builds, corpus suites, installs, or changes to the installed package.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync, readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
assert.equal(process.argv[2], '--consumer', 'Usage: --consumer DIRECTORY [--artifact FILE --sha256 HASH --version VERSION]');
assert.ok(process.argv[3]);
const consumer = path.resolve(process.argv[3]);
const installed = path.join(consumer, 'node_modules/runetree');
const manifest = JSON.parse(readFileSync(path.join(installed, 'package.json')));
const lock = JSON.parse(readFileSync(path.join(consumer, 'package-lock.json')));
const registry = lock.packages['node_modules/runetree'];
const options = Object.fromEntries(Array.from({length:(process.argv.length - 4) / 2}, (_,i) => [process.argv[4 + 2*i], process.argv[5 + 2*i]]));
for (const key of Object.keys(options)) assert.ok(['--artifact','--sha256','--version'].includes(key));
const local = options['--artifact'];
let integrity = 'sha512-9ys3GIe9VrXa3MmbLKX36ppWmevckinbEKF9r9JNq8v09WA4g5hQfaTcYCrzR/hCnQYEePvk/CssqCQ2HPzD4A==';
if (local) {
  assert.match(options['--sha256'] ?? '', /^[a-f0-9]{64}$/);
  assert.ok(options['--version'], 'Local archive requires an explicit version');
  const bytes = readFileSync(path.resolve(local));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), options['--sha256']);
  integrity = 'sha512-' + createHash('sha512').update(bytes).digest('base64');
  assert.equal(manifest.version, options['--version']);
} else {
  assert.equal(Object.keys(options).length, 0, 'Artifact options must be supplied together');
  assert.equal(manifest.version, '0.9.4-alpha.1');
}
assert.equal(registry.integrity, integrity, 'Consumer must use the identified artifact');

function run(args) {
  const result = spawnSync(process.execPath, args, {cwd: consumer, encoding: 'utf8', windowsHide: true, timeout: 30000});
  assert.ifError(result.error);
  assert.equal(result.status, 0, args.join(' ') + '\n' + result.stdout + result.stderr);
  return result.stdout.trim();
}
const outputs = [];
// The README quickstart loads the schema it shows; the repository keeps the same file.
writeFileSync(path.join(consumer, 'taskRunes.rtj'), readFileSync(path.join(root, 'examples', 'taskRunes.rtj')));
const sources = ['README.md', 'docs/guides/workspace-tutorial.md', 'docs/runesets/runesets.md',
  'docs/trees/editing.md', 'docs/trees/persistence.md', 'docs/trees/extending.md'];
for (const source of sources) {
  const text = readFileSync(path.join(root, source), 'utf8');
  const snippets = [...text.matchAll(/```(js|ts)\r?\n([\s\S]*?)```/g)];
  for (const [index, snippet] of snippets.entries()) {
    const contextual = source === 'docs/trees/persistence.md' && snippet[2].startsWith('const loaded =');
    const typed = snippet[1] === 'ts';
    const named = /^\/\/ ([\w-]+\.mjs)/.exec(snippet[2]);
    const filename = named?.[1] ?? `${path.basename(source, '.md')}-${index}.${typed ? 'mts' : 'mjs'}`;
    const setup = contextual ? `import {readFileSync} from 'node:fs';
import {createInfoJD, RUNE_SET_SCHEMA, tryCreateRuneSet, tryParsePortableRuneTree} from 'runetree';
const uploadBytes = readFileSync('workspace.rtj');
const applicationRuneSet = tryCreateRuneSet({$id: RUNE_SET_SCHEMA, rtInfo: createInfoJD('taskRunes'), fields: [
  {id: 2, key: 'done', type: 'bool', required: true},
  {id: 3, key: 'name', type: 'str', required: true, constraint: {minLength: 1, maxLength: 64}},
  {id: 4, key: 'title', type: 'str', required: true, constraint: {minLength: 1, maxLength: 64}}
], runes: [
  {id: 1, name: 'task', parentIds: [2], fields: [2, 4]},
  {id: 2, name: 'taskList', fields: [3], childIds: [1], childKeys: 'indexed'}
]}).unwrap();\n` : '';
    writeFileSync(path.join(consumer, filename), setup + snippet[2]);
    if (typed) {
      run(['node_modules/typescript/bin/tsc', '--ignoreConfig', '--strict',
        '--module', 'NodeNext', '--target', 'ES2022', filename]);
    }
    const output = run([typed ? filename.replace(/\.mts$/, '.mjs') : filename]);
    if (!contextual && (source === 'README.md' || source === 'docs/guides/workspace-tutorial.md' || (source === 'docs/trees/persistence.md' && named))) {
      const expected = [...text.matchAll(/```text\r?\n([\s\S]*?)```/g)].map(m => m[1].trim().replaceAll('\r', ''));
      assert.ok(expected.some(block => output === block || output.endsWith('\n' + block)),
        `Output differs from documented text in ${source}:\n${output}`);
    }
    if (source === 'docs/trees/editing.md') {
      assert.ok(output.endsWith('Transaction rejected: true\nRolled back: true\nCommitted batches: 1\nRemaining tasks: 2'));
    }
    if (source === 'docs/trees/persistence.md' && !contextual && !named) {
      assert.ok(output.endsWith('Trusted load: true\nlimit.bytes\nruneset_mismatch\nVersion accepted: false\nVersion ignored: true'));
    }
    if (source === 'docs/runesets/runesets.md') {
      const expectedOutput = typed ? 'firstNote' : snippet[2].includes('exportSchemaDocument') ? 'rtIdx0, rtIdx1' : '1';
      assert.equal(output, expectedOutput);
    }
    if (source === 'docs/trees/extending.md') assert.equal(output, 'true');
    outputs.push({source, filename, output});
  }
}
const workspace = JSON.parse(readFileSync(path.join(consumer, 'workspace.rtj')));
assert.equal(workspace.data[0].branches[0].done, true);
const tutorial = JSON.parse(readFileSync(path.join(consumer, 'workspace-next.rtj')));
assert.equal(tutorial.data[0].branches.length, 2);
for (const [source, document] of [['docs/trees/rtj-format.md', workspace], ['docs/guides/workspace-tutorial.md', tutorial]]) {
  const text = readFileSync(path.join(root, source), 'utf8');
  const excerpt = /```json\r?\n("data":[\s\S]*?)```/.exec(text);
  assert.ok(excerpt, `Missing data excerpt in ${source}`);
  assert.deepEqual(JSON.parse('{' + excerpt[1] + '}').data, document.data, `Saved RTJ differs from ${source}`);
}

const exportsOutput = run(['--input-type=module', '-e', `
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
for (const subpath of ${JSON.stringify(Object.keys(manifest.exports))}) {
  require.resolve(subpath === '.' ? 'runetree' : 'runetree/' + subpath.slice(2));
}
await import('runetree/extend');
const rules = require('runetree/error-rules.json');
assert.ok(rules);
console.log('All exported subpaths resolve');`]);

const slug = text => text.toLowerCase().replace(/[`]/g, '').replace(/[^\p{L}\p{N}_ -]/gu, '').replaceAll(' ', '-');
function listMarkdown(dir, prefix = '') {
  return readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? listMarkdown(full, rel) : entry.name.endsWith('.md') ? [rel] : [];
  });
}
const files = ['README.md', 'CHANGELOG.md', 'SECURITY.md', ...listMarkdown(path.join(root, 'docs'), 'docs')];
const links = [];
for (const file of files) {
  const text = readFileSync(path.join(root, file), 'utf8');
  for (const match of text.matchAll(/(?<!!)\[[^\]\n]+\]\(([^)\s]+)\)/g)) {
    const target = match[1];
    if (/^(https?:|mailto:)/.test(target)) continue;
    const [relative, anchor] = target.split('#');
    const resolved = path.resolve(root, path.dirname(file), relative || path.basename(file));
    assert.ok(existsSync(resolved), `Missing ${target} in ${file}`);
    if (anchor) {
      const content = readFileSync(resolved, 'utf8');
      const anchors = [...content.matchAll(/^#{1,6} (.+)$/gm)].map(m => slug(m[1].trim()));
      anchors.push(...[...content.matchAll(/<a id="([^"]+)"><\/a>/g)].map(m => m[1]));
      assert.ok(anchors.includes(anchor), `Missing anchor ${target} in ${file}`);
    }
    const local = path.relative(root, resolved).replaceAll('\\', '/');
    const available = existsSync(path.join(installed, local));
    const repoHosted = /^(?:docs|evidence|examples|src)\//.test(local);
    assert.ok(available || repoHosted, `Not available in package or repository docs: ${target} in ${file}`);
    links.push({file, target, availableInPublishedPackage: available});
  }
}
const report = {
  package: manifest.name, version: manifest.version, identity: local ? 'unpublished local archive' : 'published alpha', archiveSha256: options['--sha256'], integrity: registry.integrity,
  resolved: registry.resolved, node: process.version, platform: process.platform + '-' + process.arch,
  typescript: JSON.parse(readFileSync(path.join(consumer, 'node_modules/typescript/package.json'))).version,
  nodeTypes: JSON.parse(readFileSync(path.join(consumer, 'node_modules/@types/node/package.json'))).version,
  typescriptOptions: {strict: true, module: 'NodeNext', target: 'ES2022', skipLibCheck: false},
  sources: files.map(file => ({file, sha256: createHash('sha256').update(readFileSync(path.join(root, file))).digest('hex')})),
  outputs, exportsOutput, linksChecked: links.length, links,
  fixtureRuns: 'not run; not requested', browser: 'not run; no new browser examples',
  readerReview: 'pending actual unfamiliar reader',
};
writeFileSync(path.join(consumer, 'documentation-report.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({examples: outputs.length, links: links.length, outputs}, null, 2));
