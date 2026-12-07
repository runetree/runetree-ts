// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import Ajv from 'ajv';
import {expect, test} from 'vitest';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import descriptionSchema from '../../src/schema/rune-set-schema.json';
import documentSchema from '../../src/schema/runetree-schema.json';
import fixture from '../json/rtj/test-file-a.json';

const ajv = new Ajv({allErrors: true, logger: false});
const validateDescription = ajv.compile(descriptionSchema);
const validateDocument = ajv.compile(documentSchema);

test('the standalone description schema satisfies draft-07 and needs no document schema', () => {
  expect(ajv.validateSchema(descriptionSchema)).toBe(true);
  const input = structuredClone(fixture.runeSet), before = structuredClone(input);
  expect(validateDescription(input)).toBe(true);
  expect(input).toEqual(before);
  expect(validateDescription(fixture)).toBe(false);
});

test.each(["rtInfo", 'fields', 'runes'])('both entry points reject a description missing %s', key => {
  const input = structuredClone(fixture);
  delete input.runeSet[key];
  expect(validateDescription(input.runeSet)).toBe(false);
  expect(validateDocument(input)).toBe(false);
});

test.each([
  ['extra property', input => { input.extra = true; }],
  ['invalid metadata', input => { input.rtInfo.created = 'today'; }],
  ['invalid item', input => { input.fields[0].type = 42; }],
  ['duplicate relationship', input => { input.runes[0].parentIds = [0, 0]; }]
])('standalone and embedded descriptions reject %s identically', (_name, change) => {
  const input = structuredClone(fixture);
  change(input.runeSet);
  expect(validateDescription(input.runeSet)).toBe(false);
  expect(validateDocument(input)).toBe(false);
});

test('schema copy packages both resources with resolvable offline references', () => {
  const result = spawnSync(process.execPath, ['scripts/copy-schemas.mjs'], {encoding: 'utf8'});
  expect(result.status, result.stderr).toBe(0);
  const standalone = JSON.parse(readFileSync('dist/schema/rune-set-schema.json', 'utf8'));
  const document = JSON.parse(readFileSync('dist/schema/runetree-schema.json', 'utf8'));
  expect(standalone).toEqual(descriptionSchema);
  expect(document).toEqual(documentSchema);
  const consumer = new Ajv({logger: false});
  consumer.addSchema(standalone);
  expect(consumer.compile(document)(fixture)).toBe(true);
});
