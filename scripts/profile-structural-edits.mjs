// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Focused public-API benchmark. No build, install, corpus or publication side effects.
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {cpus} from 'node:os';
import {Session} from 'node:inspector';
import {buildWorkloadById} from '../test/workload/generators.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const options = {};
for (let i = 2; i < process.argv.length; i += 2) options[process.argv[i]] = process.argv[i + 1];
assert.ok(options['--package'] && options['--out'], 'Use --package DIRECTORY --out FILE');
const directory = path.resolve(options['--package']);
const output = path.resolve(options['--out']);
mkdirSync(path.dirname(output), {recursive: true});
const manifest = JSON.parse(readFileSync(path.join(directory, 'package.json')));
const api = await import(pathToFileURL(path.join(directory, 'dist/index.js')).href);
const iterations = Number(options['--iterations'] ?? 9);
const warmup = Number(options['--warmup'] ?? 2);
const ids = (options['--workloads'] ?? 'T1,T2,T3,T4').split(',');
const operations = (options['--operations'] ?? 'move,reorder,rename,noop,rejected').split(',');
const hash = value => createHash('sha256').update(value).digest('hex');
function fingerprint(folder, prefix = '') {
  return readdirSync(folder, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name)).flatMap(entry => {
    const name = prefix + entry.name, filename = path.join(folder, entry.name);
    return entry.isDirectory() ? fingerprint(filename, name + '/') : [[name, hash(readFileSync(filename))]];
  });
}
const report = {generatedAt: new Date().toISOString(), package: manifest.name, version: manifest.version,
  packageDirectory: directory, distSha256: hash(JSON.stringify(fingerprint(path.join(directory, 'dist')))),
  archiveSha256: options['--archive'] ? hash(readFileSync(path.resolve(options['--archive']))) : undefined,
  node: process.version, v8: process.versions.v8, platform: `${process.platform}-${process.arch}`,
  cpu: cpus()[0]?.model, protocol: {iterations, warmup, resets: 'untimed; identity-preserving inverse',
    statistic: 'nearest-rank p50/p95; limited samples are descriptive, not a latency guarantee'},
  harnessSha256: hash(readFileSync(fileURLToPath(import.meta.url))),
  generatorSha256: hash(readFileSync(path.join(root, 'test/workload/generators.mjs'))), results: []};
const post = (session, method) => new Promise((resolve, reject) => session.post(method, (error, result) => error ? reject(error) : resolve(result)));
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * p) - 1)];
function cpuSummary(profile) {
  const nodes = new Map(profile.nodes.map(node => [node.id, node]));
  const parents = new Map(profile.nodes.flatMap(node => (node.children ?? []).map(child => [child, node.id])));
  const counts = new Map();
  for (const sample of profile.samples ?? []) {
    const seen = new Set();
    for (let id = sample; id; id = parents.get(id)) {
      const frame = nodes.get(id).callFrame;
      const key = `${frame.functionName || '(anonymous)'} (${frame.url}:${frame.lineNumber + 1})`;
      if (!seen.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
      seen.add(key);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 35).map(([frame, samples]) => ({frame, samples,
    percent: Number((100 * samples / profile.samples.length).toFixed(2))}));
}

for (const id of ids) {
  const fixture = buildWorkloadById(api, id);
  for (const operation of operations) {
    const tree = api.tryParsePortableRuneTree(fixture.bytes, {expect: fixture.expectedRuneSetJD}).unwrap();
    const node = tree.getBranch(fixture.moveSourcePath).unwrap();
    const parent = node.parent;
    const originalIndex = node.index;
    const renameNode = parent.runeDefinition.childKeys === 'named' ? node : parent;
    const originalName = renameNode.stave;
    const before = tree.toRTJ();
    const run = () => {
      switch (operation) {
        case 'move': return tree.moveBranch('/' + node.path, fixture.moveDestPath);
        case 'reorder': return tree.reorderBranch('/' + node.path, parent.branches.length - 1);
        case 'rename': return tree.renameBranch('/' + renameNode.path, 'profileRenamed');
        case 'noop': return tree.moveBranch('/' + node.path, '/' + parent.path, node.index);
        case 'rejected': return tree.moveBranch('/' + parent.path, '/' + node.path);
        default: throw new Error('Unknown operation: ' + operation);
      }
    };
    const reset = () => {
      if (operation === 'move') tree.moveBranch('/' + node.path, '/' + parent.path, originalIndex).unwrap();
      if (operation === 'reorder') tree.reorderBranch('/' + node.path, originalIndex).unwrap();
      if (operation === 'rename') tree.renameBranch('/' + renameNode.path, originalName).unwrap();
    };
    let session;
    if (options['--profile'] === `${id}:${operation}`) {
      session = new Session(); session.connect(); await post(session, 'Profiler.enable'); await post(session, 'Profiler.start');
    }
    const samples = [];
    for (let sample = -warmup; sample < iterations; sample++) {
      const start = performance.now();
      const result = run();
      const elapsed = performance.now() - start;
      if (operation === 'rejected') assert.equal(result.ok, false);
      else {assert.equal(result.ok, true, result.error?.message); assert.equal(result.value, operation !== 'noop');}
      if (sample >= 0) samples.push(elapsed);
      reset();
      assert.equal(tree.getBranch('/' + node.path).unwrap(), node);
    }
    const result = {id, operation, records: fixture.records, depth: fixture.depth, fixtureSha256: hash(fixture.bytes),
      affectedSubtree: [...(function* count(at) {yield at; for (const child of at.branches) yield* count(child);})(operation === 'rename' ? renameNode : node)].length,
      samplesMs: samples, p50Ms: percentile(samples, .5), p95Ms: percentile(samples, .95)};
    if (session) {
      const {profile} = await post(session, 'Profiler.stop'); session.disconnect();
      const profilePath = output.replace(/\.json$/, '') + '.cpuprofile';
      writeFileSync(profilePath, JSON.stringify(profile));
      result.cpuProfile = profilePath; result.cpuSummary = cpuSummary(profile);
    }
    const after = tree.toRTJ();
    // Effective inverse operations update metadata, but preserve records, schema and live identity.
    assert.deepEqual(after.data, before.data);
    assert.equal(tree.findAll(node.runeId).includes(node), true);
    report.results.push(result);
    writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
    console.log(`${id} ${operation}: p50 ${result.p50Ms.toFixed(3)} ms; p95 ${result.p95Ms.toFixed(3)} ms`);
  }
}
