// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from 'vitest';
import {defineRuneSet, RuneTree, tryParsePortableRuneTree, tryParseSchemaDocument} from '../../src/index.ts';

const documentId = 'https://schemas.runetree.dev/rtj/v1/runetree-schema.json';
const setId = 'https://schemas.runetree.dev/rtj/v1/rune-set-schema.json';
const makeDocument = () => new RuneTree(defineRuneSet('identity', [{entry: {fields: {title: 'str'}}}])).toRTJ();

describe('canonical hosted schema identities', () => {
  test('builders and both portable document modes emit and accept the new namespace', () => {
    const doc = makeDocument();
    expect(doc.$id).toBe(documentId);
    expect(doc.runeSet.$id).toBe(setId);
    expect(tryParsePortableRuneTree(JSON.stringify(doc)).ok).toBe(true);
    expect(tryParseSchemaDocument(JSON.stringify(doc)).ok).toBe(true);
  });

  test.each([
    ['https://runetree.dev/schema/runetree-schema.json', setId],
    [documentId, 'https://runetree.dev/schema/rune-set-schema.json'],
    ['https://runetree.dev/schema/runetree-schema.json', 'https://runetree.dev/schema/rune-set-schema.json'],
    ['https://example.invalid/unknown.json', setId],
    [documentId, 'https://example.invalid/unknown.json'],
  ])('rejects unsupported or mixed envelope IDs: %s / %s', (outer, inner) => {
    const doc = makeDocument();
    doc.$id = outer;
    doc.runeSet.$id = inner;
    expect(tryParsePortableRuneTree(JSON.stringify(doc)).ok).toBe(false);
    expect(tryParseSchemaDocument(JSON.stringify(doc)).ok).toBe(false);
  });
});
