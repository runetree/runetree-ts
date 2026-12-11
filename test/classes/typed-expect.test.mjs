// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from 'vitest';
import {tryCreateRuneTree, tryParsePortableRuneTree, tryCreatePortableRuneTree,
  createInfoJD, RuneTreeError, RuneTreeErrorCode, RUNE_SET_SCHEMA} from '../../src/internal.ts';
import {tryCreateRuneTree as createBuilderTree} from '../../src/index.ts';
import {canonicalRuneSet} from '../fixtures/canonical-rune-set.mjs';
import {compareRuneSets} from '../../src/extend.ts';
import {typedStoredRuneSet as typedRuneSet} from "../../src/runeset/typed-model.ts";
import {compareStoredRuneSets} from "../../src/runeset/rune-set-expect.ts";

const unwrap = result => { if (!result.ok) throw result.error; return result.value; };

const catalogJD = () => ({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
  rtInfo: createInfoJD('catalog_description'),
  fields: [
    {id: 2, key: 'title', type: 'str', required: true},
    {id: 3, key: 'notes', type: 'str', constraint: {maxLength: 299}}
  ],
  runes: [
    {id: 1, name: 'folder', fields: [2, 3], childIds: [2], dataInfo: true},
    {id: 2, name: 'entry', fields: [2, 3], parentIds: [1], dataInfo: true}
  ]
});
const catalog = typedRuneSet(catalogJD());

// Both runes track record metadata (dataInfo: true), so stored files carry rtInfo on every record.
const withInfo = record => ({...record, rtInfo: createInfoJD(record.stave, true),
  ...(record.branches ? {branches: record.branches.map(withInfo)} : {})});
const documentWith = (description, data = [{rune: 1, stave: 'office', title: 'Office',
  branches: [{rune: 2, stave: 'desk', title: 'Desk'}]}]) => ({
  $id: 'https://schemas.runetree.dev/rtj/v1/runetree-schema.json',
  rtInfo: createInfoJD('catalog.json'),
  runeSet: description,
  data: data.map(withInfo)
});
const looseJD = () => {
  const loose = catalogJD();
  loose.fields[0] = {id: 2, key: 'title', type: 'str'};
  return loose;
};

describe('typedRuneSet', () => {
  test('returns a validated, deeply frozen copy', () => {
    const source = catalogJD();
    const typed = typedRuneSet(source);
    expect(typed).not.toBe(source);
    expect(typed).toEqual(source);
    expect(Object.isFrozen(typed)).toBe(true);
    expect(Object.isFrozen(typed.fields[0])).toBe(true);
    expect(Object.isFrozen(typed.runes[0].fields)).toBe(true);
  });
  test('retains the schema identifier without extra format metadata', () => {
    const typed = typedRuneSet({ ...catalogJD(), $id: RUNE_SET_SCHEMA});
    expect(typed.$id).toBe(RUNE_SET_SCHEMA);expect(typed).not.toHaveProperty('formatVersion');
  });
  test('throws RuneTreeError for invalid descriptions and unknown identifiers', () => {
    const broken = catalogJD();
    broken.runes[0].fields = [99];
    expect(() => typedRuneSet(broken)).toThrow(RuneTreeError);
    expect(() => typedRuneSet({...catalogJD(), $id: 'urn:other'})).toThrow(RuneTreeError);
  });
  test('creates an empty document usable through the ordinary API', () => {
    const doc = unwrap(createBuilderTree(catalog));
    unwrap(doc.addBranch('.', {rune: 1, stave: 'office', title: 'Office'}));
    unwrap(doc.addBranch('/office', {rune: 2, stave: 'desk', title: 'Desk'}));
    expect(unwrap(unwrap(doc.getBranch('/office/desk')).getKey('title'))).toBe('Desk');
  });
});

describe('isRune', () => {
  test('matches the node Entity by key or id', () => {
    const doc = unwrap(tryCreateRuneTree(documentWith(catalogJD())));
    const office = unwrap(doc.getBranch('/office'));
    const desk = unwrap(doc.getBranch('/office/desk'));
    expect(office.isRune('folder')).toBe(true);
    expect(office.isRune(1)).toBe(true);
    expect(office.isRune('entry')).toBe(false);
    expect(desk.isRune('entry')).toBe(true);
    expect(desk.isRune(1)).toBe(false);
  });
});

describe('expect: exact', () => {
  test('loads a document whose Description matches, ignoring metadata and language', () => {
    const embedded = {...catalogJD(), rtInfo: createInfoJD('renamed_description'), lang: 'fr'};
    const doc = unwrap(tryCreateRuneTree(documentWith(embedded), {expect: catalog}));
    expect(doc.getRootStaves()).toEqual(['office']);
  });
  test('ignores definition order and key order', () => {
    const reordered = catalogJD();
    reordered.fields.reverse();
    reordered.runes.reverse();
    reordered.runes[0] = {dataInfo: true, parentIds: [1], fields: [3, 2], name: 'entry', id: 2};
    expect(tryCreateRuneTree(documentWith(reordered), {expect: catalog}).ok).toBe(true);
  });
  test('rejects a looser embedded Description and names the difference', () => {
    const result = tryCreateRuneTree(documentWith(looseJD()), {expect: catalog});
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe('runeset_mismatch');
    expect(result.error.context.path).toEqual(['fields', 'title', 'required']);
    expect(result.error.message).toContain("at fields.title.required");
    expect(result.error.message).not.toMatch(/\b(items|graph)\./);
  });
  test('rejects added definitions', () => {
    const extra = catalogJD();
    extra.fields.push({id: 4, key: 'price', type: 'numb'});
    const result = tryCreateRuneTree(documentWith(extra), {expect: catalog});
    expect(result.error.code).toBe('runeset_mismatch');
    expect(result.error.context.path).toEqual(['fields', 'price']);
    expect(result.error.message).toContain("at fields.price");
  });
  test('returns the ordinary load error before comparing', () => {
    const result = tryCreateRuneTree(documentWith(catalogJD(), [{rune: 1, stave: 'office'}]), {expect: catalog});
    expect(result.ok).toBe(false);
    expect(result.error.code).not.toBe('runeset_mismatch');
  });
  test('accepts a plain (untyped) expected Description', () => {
    expect(tryCreateRuneTree(documentWith(catalogJD()), {expect: catalogJD()}).ok).toBe(true);
  });
});

describe('expect: enforce', () => {
  test('validates records against the expected rules, not the embedded ones', () => {
    const missingTitle = [{rune: 1, stave: 'office'}];
    expect(tryCreateRuneTree(documentWith(looseJD(), missingTitle)).ok).toBe(true);
    const result = tryCreateRuneTree(documentWith(looseJD(), missingTitle), {expect: catalog, expectMode: 'enforce'});
    expect(result.ok).toBe(false);
  });
  test('replaces the embedded Description', () => {
    const doc = unwrap(tryCreateRuneTree(documentWith(looseJD()), {expect: catalog, expectMode: 'enforce'}));
    expect(unwrap(compareRuneSets(catalog, doc.runeSet)).equal).toBe(true);
  });
  test('accepts records-only input and keeps supplied metadata', () => {
    const sdInfo = createInfoJD('records.json');
    const doc = unwrap(tryCreateRuneTree({rtInfo: sdInfo, lang: 'de', data: [{rune: 1, stave: 'office', title: 'Office'}]},
      {expect: catalog, expectMode: 'enforce'}));
    expect(doc.rtInfo.name).toBe('records.json');
    expect(doc.lang).toBe('de');
    const bare = unwrap(tryCreateRuneTree({data: []}, {expect: catalog, expectMode: 'enforce'}));
    expect(bare.data).toEqual([]);
  });
  test('rejects unknown keys, accessors and non-objects', () => {
    const enforce = {expect: catalog, expectMode: 'enforce'};
    expect(tryCreateRuneTree({data: [], extra: 1}, enforce).error.code).toBe('invalid_jd');
    expect(tryCreateRuneTree(catalogJD(), enforce).error.code).toBe('invalid_jd');
    expect(tryCreateRuneTree([], enforce).error.code).toBe('invalid_jd');
    let reads = 0;
    const tricky = {get data() { reads++; return []; }};
    expect(tryCreateRuneTree(tricky, enforce).error.code).toBe('invalid_jd');
    expect(reads).toBe(0);
  });
});

describe('expect options', () => {
  test.each([
    [{expect: catalog, expectMode: 'loose'}],
    [{expect: {}}],
    [{expect: null}],
    [{expect: catalog, runeSet: undefined}],
    [{expect: catalog, other: true}],
    [{expect: {...catalogJD(), $id: 'urn:other'}}]
  ])('rejects invalid settings %#', options => {
    const result = tryCreateRuneTree(documentWith(catalogJD()), options);
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe('config_error');
  });
  test('rejects accessor settings without invoking them', () => {
    let reads = 0;
    const options = {get expect() { reads++; return catalog; }};
    expect(tryCreateRuneTree(documentWith(catalogJD()), options).error.code).toBe('config_error');
    expect(reads).toBe(0);
  });
  test('combines with processing limits', () => {
    const result = tryCreateRuneTree(documentWith(catalogJD()), {expect: catalog, limits: {maxRecords: 1}});
    expect(result.ok).toBe(false);
    expect(result.error.code).not.toBe('runeset_mismatch');
    expect(tryCreateRuneTree(documentWith(catalogJD()), {expect: catalog, limits: {maxRecords: 10}}).ok).toBe(true);
  });
});

describe('expect with portable loaders', () => {
  const text = description => JSON.stringify(documentWith(description));
  test('parse rejects a mismatched file and accepts a matching one', () => {
    expect(tryParsePortableRuneTree(text(looseJD()), {expect: catalog}).error.code).toBe('runeset_mismatch');
    expect(tryParsePortableRuneTree(text(catalogJD()), {expect: catalog, maxBytes: 100000}).ok).toBe(true);
  });
  test('enforce applies the expected rules to a portable file', () => {
    const file = JSON.stringify(documentWith(looseJD(), [{rune: 1, stave: 'office'}]));
    expect(tryParsePortableRuneTree(file).ok).toBe(true);
    expect(tryParsePortableRuneTree(file, {expect: catalog, expectMode: 'enforce'}).ok).toBe(false);
    expect(tryCreatePortableRuneTree(JSON.parse(file), {expect: catalog, expectMode: 'enforce'}).ok).toBe(false);
  });
  test('portable options still reject unknown keys', () => {
    expect(tryCreatePortableRuneTree(JSON.parse(text(catalogJD())), {expected: catalog}).ok).toBe(false);
  });
});

describe('compareRuneSets and compareStoredRuneSets', () => {
  test.each([
    ['compareRuneSets', compareRuneSets],
    ['compareStoredRuneSets', compareStoredRuneSets]
  ])('%s reports equality and the first difference with fields/runes paths', (_name, compare) => {
    expect(unwrap(compare(catalogJD(), catalog))).toEqual({equal: true});
    expect(unwrap(compare(catalog, looseJD()))).toEqual({equal: false,
      path: ['fields', 'title', 'required'], expected: 'true', actual: '(absent)'});
    expect(compare(catalog, {}).ok).toBe(false);
  });
  test.each([
    ['compareRuneSets', compareRuneSets],
    ['compareStoredRuneSets', compareStoredRuneSets]
  ])('%s detects version mismatch and respects versionPolicy', (_name, compare) => {
    const v1 = {...catalogJD(), version: 1};
    const v2 = {...catalogJD(), version: 2};
    // Default: exact version match required
    const diffExact = unwrap(compare(v2, v1));
    expect(diffExact).toEqual({equal: false, path: ['version'], expected: '2', actual: '1'});

    // versionPolicy: "ignore" allows version drift if rules match
    const diffIgnore = unwrap(compare(v2, v1, {versionPolicy: 'ignore'}));
    expect(diffIgnore).toEqual({equal: true});

    // Custom predicate: allow actual <= expected
    const diffPredOk = unwrap(compare(v2, v1, {versionPolicy: (actual, expected) => actual <= expected}));
    expect(diffPredOk).toEqual({equal: true});

    const diffPredFail = unwrap(compare(v1, v2, {versionPolicy: (actual, expected) => actual <= expected}));
    expect(diffPredFail).toEqual({equal: false, path: ['version'], expected: '1', actual: '2'});

    // Structural rule differences are still reported even with versionPolicy: "ignore"
    const diffStructural = unwrap(compare(catalog, {...looseJD(), version: 99}, {versionPolicy: 'ignore'}));
    expect(diffStructural.equal).toBe(false);
    expect(diffStructural.path).toEqual(['fields', 'title', 'required']);
  });

  test('consistent rune/field paths and named references across comparators and exact loaders', () => {
    // 1. Field reference shift (adding a field shifts later field IDs)
    const taskRunes = canonicalRuneSet("taskRunes", [
      {id: 2, key: "done", type: "bool", required: true},
      {id: 3, key: "name", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
      {id: 4, key: "title", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}}
    ], [
      {id: 1, name: "task", parentIds: [2], fields: [2, 4]},
      {id: 2, name: "taskList", fields: [3], childIds: [1], childKeys: "indexed"}
    ]);
    const taskRunesWithDue = canonicalRuneSet("taskRunes", [
      {id: 2, key: "done", type: "bool", required: true},
      {id: 3, key: "due", type: "date", required: true, constraint: {minLength: 1, maxLength: 64}},
      {id: 4, key: "name", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
      {id: 5, key: "title", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}}
    ], [
      {id: 1, name: "task", parentIds: [2], fields: [2, 3, 5]},
      {id: 2, name: "taskList", fields: [4], childIds: [1], childKeys: "indexed"}
    ]);
    const expectedDiff = {
      equal: false,
      path: ['runes', 'task', 'fields', 'due'],
      expected: 'field "due" (id 3)',
      actual: 'field "title" (id 4)'
    };
    expect(unwrap(compareRuneSets(taskRunesWithDue, taskRunes))).toEqual(expectedDiff);
    expect(unwrap(compareStoredRuneSets(taskRunesWithDue, taskRunes))).toEqual(expectedDiff);

    const doc = documentWith(taskRunes.toRTJ(), [{
      rune: 2, stave: 'weekend', name: 'Weekend',
      branches: [{rune: 1, stave: 'rtIdx0', title: 'Buy', done: false}]
    }]);
    for (const loaded of [
      tryCreateRuneTree(doc, {expect: taskRunesWithDue.toRTJ()}),
      tryCreatePortableRuneTree(doc, {expect: taskRunesWithDue.toRTJ()}),
      tryParsePortableRuneTree(JSON.stringify(doc), {expect: taskRunesWithDue.toRTJ()})
    ]) {
      expect(loaded.ok).toBe(false);
      expect(loaded.error.code).toBe('runeset_mismatch');
      expect(loaded.error.context.path).toEqual(['runes', 'task', 'fields', 'due']);
      expect(loaded.error.context.rule).toBe('expect.mismatch');
      expect(loaded.error.context.args).toEqual({expected: 'field "due" (id 3)', actual: 'field "title" (id 4)'});
      expect(loaded.error.message.startsWith('[runetree] expect.mismatch at runes.task.fields.due: ')).toBe(true);
      expect(loaded.error.message).not.toMatch(/\b(items|graph)\./);
    }
  });

  test('reports same key/name with changed ID, parent/child rune refs, absent refs, colliding IDs, and preserves numeric constraints', () => {
    // Same field key with different ID stays unequal and reports both IDs with field key
    const base = catalogJD();
    const shiftedFieldId = catalogJD();
    shiftedFieldId.fields = [
      {id: 2, key: 'title', type: 'str', required: true},
      {id: 3, key: 'extra', type: 'str'},
      {id: 4, key: 'notes', type: 'str', constraint: {maxLength: 299}}
    ];
    shiftedFieldId.runes[0].fields = [2, 4];
    shiftedFieldId.runes[1].fields = [2, 4];
    expect(unwrap(compareRuneSets(base, shiftedFieldId))).toEqual({
      equal: false,
      path: ['runes', 'folder', 'fields', 'notes'],
      expected: 'field "notes" (id 3)',
      actual: 'field "notes" (id 4)'
    });
    expect(unwrap(compareStoredRuneSets(base, shiftedFieldId))).toEqual({
      equal: false,
      path: ['runes', 'folder', 'fields', 'notes'],
      expected: 'field "notes" (id 3)',
      actual: 'field "notes" (id 4)'
    });

    // Colliding/reassigned IDs: each side resolves labels from its own map
    const leftCollision = {
      $id: RUNE_SET_SCHEMA,
      rtInfo: createInfoJD('left_collision'),
      fields: [
        {id: 2, key: 'alpha', type: 'str'},
        {id: 3, key: 'beta', type: 'str'}
      ],
      runes: [{id: 1, name: 'item', fields: [2], parentIds: [0]}]
    };
    const rightCollision = {
      $id: RUNE_SET_SCHEMA,
      rtInfo: createInfoJD('right_collision'),
      fields: [
        {id: 2, key: 'beta', type: 'str'},
        {id: 3, key: 'gamma', type: 'str'}
      ],
      runes: [{id: 1, name: 'item', fields: [3], parentIds: [0]}]
    };
    expect(unwrap(compareRuneSets(leftCollision, rightCollision))).toEqual({
      equal: false,
      path: ['runes', 'item', 'fields', 'alpha'],
      expected: 'field "alpha" (id 2)',
      actual: 'field "gamma" (id 3)'
    });

    // Added/removed reference marks the absent side and names the present member
    const extraFieldRef = catalogJD();
    extraFieldRef.runes[0].fields = [2];
    expect(unwrap(compareRuneSets(base, extraFieldRef))).toEqual({
      equal: false,
      path: ['runes', 'folder', 'fields', 'notes'],
      expected: 'field "notes" (id 3)',
      actual: '(absent)'
    });
    expect(unwrap(compareRuneSets(extraFieldRef, base))).toEqual({
      equal: false,
      path: ['runes', 'folder', 'fields', 'notes'],
      expected: '(absent)',
      actual: 'field "notes" (id 3)'
    });

    // Parent/child rune reference differences use each side's rune map (including built-in rtRootBase)
    const rootAllowed = catalogJD();
    rootAllowed.runes[1].parentIds = [0, 1];
    expect(unwrap(compareRuneSets(base, rootAllowed))).toEqual({
      equal: false,
      path: ['runes', 'entry', 'parentIds', 'folder'],
      expected: 'rune "folder" (id 1)',
      actual: 'rune "rtRootBase" (id 0)'
    });
    const noChildren = catalogJD();
    noChildren.runes[0].childIds = [];
    expect(unwrap(compareRuneSets(base, noChildren))).toEqual({
      equal: false,
      path: ['runes', 'folder', 'childIds', 'entry'],
      expected: 'rune "entry" (id 2)',
      actual: '(absent)'
    });

    // Non-reference numeric values (counts, constraints, enums) remain plain numbers
    const differentLimit = catalogJD();
    differentLimit.fields[1].constraint = {maxLength: 500};
    expect(unwrap(compareRuneSets(base, differentLimit))).toEqual({
      equal: false,
      path: ['fields', 'notes', 'constraint', 'maxLength'],
      expected: '299',
      actual: '500'
    });
    const enumA = {
      $id: RUNE_SET_SCHEMA,
      rtInfo: createInfoJD('enum_a'),
      fields: [{id: 2, key: 'status', type: 'enum-int', constraint: {enum: [1, 2]}}],
      runes: [{id: 1, name: 'item', fields: [2], parentIds: [0]}]
    };
    const enumB = {
      $id: RUNE_SET_SCHEMA,
      rtInfo: createInfoJD('enum_b'),
      fields: [{id: 2, key: 'status', type: 'enum-int', constraint: {enum: [1, 3]}}],
      runes: [{id: 1, name: 'item', fields: [2], parentIds: [0]}]
    };
    expect(unwrap(compareRuneSets(enumA, enumB))).toEqual({
      equal: false,
      path: ['fields', 'status', 'constraint', 'enum', '1'],
      expected: '2',
      actual: '3'
    });

    // Deterministic first-difference selection when both runes and fields differ: runes first
    const bothChanged = looseJD();
    bothChanged.runes[0].maxCount = 5;
    expect(unwrap(compareRuneSets(base, bothChanged))).toEqual({
      equal: false,
      path: ['runes', 'folder', 'maxCount'],
      expected: '(absent)',
      actual: '5'
    });
  });
});

describe('expect with versionPolicy in tryCreateRuneTree', () => {
  test('rejects version mismatch by default and accepts with versionPolicy', () => {
    const descV1 = {...catalogJD(), version: 1};
    const descV2 = {...catalogJD(), version: 2};
    const docWithV1 = documentWith(descV1, [{rune: 1, stave: 'entry', title: 'test'}]);

    // Default exact: fails because doc has version 1 but expect has version 2
    const resDefault = tryCreateRuneTree(docWithV1, {expect: descV2});
    expect(resDefault.ok).toBe(false);
    expect(resDefault.error.code).toBe(RuneTreeErrorCode.RUNESET_MISMATCH);

    // versionPolicy: "ignore": succeeds
    const resIgnore = tryCreateRuneTree(docWithV1, {expect: descV2, versionPolicy: 'ignore'});
    expect(resIgnore.ok).toBe(true);
    expect(resIgnore.value.runeSet.version).toBe(1);

    // versionPolicy callback: (actual, expected) => actual <= expected
    const resCbOk = tryCreateRuneTree(docWithV1, {expect: descV2, versionPolicy: (act, exp) => act <= exp});
    expect(resCbOk.ok).toBe(true);
  });
});

describe('expect with a RuneSet instance', () => {
  test('tryCreateRuneTree and tryParsePortableRuneTree accept defined RuneSet as expect', () => {
    const schema = canonicalRuneSet("DefinedExpect", [
      {id: 2, key: "title", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}}
    ], [
      {id: 1, name: "Folder", fields: [2], childIds: [2]},
      {id: 2, name: "Task", parentIds: [1], fields: [2]}
    ]);

    const matchingDoc = documentWith(schema.toRTJ(), [{
      rune: 1,
      stave: 'inbox',
      title: 'Inbox',
      branches: [{rune: 2, stave: 't1', title: 'Write tests'}]
    }]);

    const exactRes = tryCreateRuneTree(matchingDoc, {expect: schema});
    expect(exactRes.ok).toBe(true);

    const enforceRes = tryCreateRuneTree(
      {rtInfo: createInfoJD('enforced.json'), data: [{rune: 'Folder', stave: 'inbox', title: 'Inbox'}]},
      {expect: schema, expectMode: 'enforce'}
    );
    expect(enforceRes.ok).toBe(true);

    const portableRes = tryParsePortableRuneTree(JSON.stringify(matchingDoc), {expect: schema});
    expect(portableRes.ok).toBe(true);

    const mismatchedDoc = documentWith(catalogJD());
    const mismatchRes = tryCreateRuneTree(mismatchedDoc, {expect: schema});
    expect(mismatchRes.ok).toBe(false);
    expect(mismatchRes.error.code).toBe(RuneTreeErrorCode.RUNESET_MISMATCH);
  });
});
