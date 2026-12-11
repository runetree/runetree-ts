// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import {expect, test} from 'vitest';
import {RuneTree, RuneFieldType, RUNETREE_SCHEMA, createInfoJD,
  tryCreatePortableRuneTree, tryParsePortableRuneTree, tryExtractSchemaDocument,
  tryInstantiateDataDocument, exportSchemaDocument} from '../../src/index.ts';
import {canonicalRuneSet} from '../fixtures/canonical-rune-set.mjs';
import {typedStoredRuneSet} from '../../src/runeset/typed-model.ts';
import {STORAGE_SNAPSHOT} from '../../src/core/internal.ts';
const value = '017F22E2-79B0-7CC3-98C4-DC0C0C07398F';
function file(required = true, constraint) {
  return {$id: RUNETREE_SCHEMA, rtInfo: createInfoJD('v7.rtj'),
    runeSet: {$id: 'https://schemas.runetree.dev/rtj/v1/rune-set-schema.json',
      rtInfo: createInfoJD('uuid_v7_test'), version: 1,
      fields: [{id: 2, key: 'eventId', type: RuneFieldType.UUID_V7, required, ...(constraint ? {constraint} : {})}],
      runes: [{id: 1, name: 'entry', fields: [2], parentIds: [0], minCount: 1}]},
    data: [{rune: 1, stave: 'root', eventId: value}]};
}
test('v7 trusted schema, schema extraction/instantiation, and public text reload preserve case', () => {
  const input = file(), trusted = typedStoredRuneSet(input.runeSet);
  expect(tryCreatePortableRuneTree(input, {expect: trusted}).ok).toBe(true);
  const schema = tryExtractSchemaDocument(input);
  expect(schema.ok).toBe(true);
  const before = exportSchemaDocument(schema.value);
  expect(tryInstantiateDataDocument(schema.value, [{rune: 1, stave: 'root'}]).ok).toBe(false);
  const created = tryInstantiateDataDocument(schema.value, input.data);
  expect(created.ok).toBe(true);
  const saved = created.value[STORAGE_SNAPSHOT]();
  expect(saved.data[0].eventId).toBe(value);
  expect(tryParsePortableRuneTree(JSON.stringify(saved)).ok).toBe(true);
  expect(exportSchemaDocument(schema.value)).toEqual(before);
  const changed = structuredClone(input); changed.runeSet.version = 2;
  expect(tryCreatePortableRuneTree(changed, {expect: trusted}).ok).toBe(false);
  expect(tryCreatePortableRuneTree(changed, {expect: trusted, versionPolicy: 'ignore'}).ok).toBe(true);
  changed.runeSet.fields[0].type = 'uuid';
  expect(tryCreatePortableRuneTree(changed, {expect: trusted, versionPolicy: 'ignore'}).ok).toBe(false);
});
test('v7 presence and case-sensitive choices retain atomic mutation semantics', () => {
  for (const constraint of [{minLength: 36, maxLength: 36}, {enum: [value]}, {const: value}]) {
    const doc = new RuneTree(file(true, constraint)), before = doc[STORAGE_SNAPSHOT]();
    expect(doc.data[0].deleteKey('eventId').ok).toBe(false);
    expect(doc.data[0].setKey('eventId', 'invalid').ok).toBe(false);
    expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
    expect(doc.data[0].setKey('eventId', value.toLowerCase()).ok).toBe(!('enum' in constraint || 'const' in constraint));
  }
  const input = file(false); delete input.data[0].eventId;
  const doc = new RuneTree(input);
  expect(doc.data[0].setKey('eventId', value).ok).toBe(true);
  expect(doc.data[0].deleteKey('eventId').ok).toBe(true);
  const required = file(); delete required.data[0].eventId;
  expect(() => new RuneTree(required)).toThrow();
});
test('builder applies string length bounds to uuid-v7', () => {
  const schema = canonicalRuneSet("uuid_v7_test", [
    {id: 2, key: "eventId", type: "uuid-v7", required: true, constraint: {minLength: 36, maxLength: 36}}
  ], [
    {id: 1, name: "entry", fields: [2]}
  ]);
  expect(schema.getField('eventId').type).toBe('uuid-v7');
  expect(schema.getField('eventId').constraint).toMatchObject({minLength: 36, maxLength: 36});
});
