// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Compile-time contract for typed Descriptions. Checked by test/typescript-consumer.test.mjs
// against the built declarations: once with strict, once adding exactOptionalPropertyTypes.
import {typedRuneSet, defineRuneSet, tryCreateRuneTree, tryParsePortableRuneTree, createInfoJD, RuneFieldType,
  type TypedRuneTree, type TypedRuneData, type ModelOfRuneSet, type RuneFields,
  type RuneRecordInput, type IRuneTree, type Result} from 'runetree';

const mixedSet = typedRuneSet({rtInfo: createInfoJD('mixed'), fields: [
  {id: 2, key: 'value', type: 'str', required: true},
  {id: 3, key: 'value', type: 'numb', required: true},
  {id: 4, key: 'url', type: 'str', required: true}
], runes: [
  {id: 1, name: 'list', childKeys: 'indexed', childIds: [2, 3], parentIds: [0]},
  {id: 2, name: 'paragraph', fields: [2], parentIds: [1]},
  {id: 3, name: 'image', fields: [3, 4], parentIds: [1]}
]});
type Mixed = ModelOfRuneSet<typeof mixedSet>;
declare const mixedList: TypedRuneData<Mixed, 'list'>;
mixedList.addBranch({rune: 2, stave: 'rtIdxN', value: 'text'});
mixedList.addBranch({rune: 3, stave: 'rtIdxN', value: 2, url: 'image'});
mixedList.updateBranch({rune: 3, stave: 'rtIdx0', url: 'new'});
// @ts-expect-error image requires url
mixedList.addBranch({rune: 3, stave: 'rtIdxN', value: 2});
// @ts-expect-error wrong variant field type
mixedList.addBranch({rune: 2, stave: 'rtIdxN', value: 2});
// @ts-expect-error list is not a permitted child
mixedList.addBranch({rune: 1, stave: 'rtIdxN'});
const mixedChild = mixedList.getBranch(0);
if (mixedChild.ok) {
  const value: Result<string | number> = mixedChild.value.getKey('value');
  // @ts-expect-error value must be valid for both variants until narrowed
  mixedChild.value.setKey('value', 'text');
  // @ts-expect-error patch must be valid for both variants until narrowed
  mixedChild.value.updateKeys({value: 2});
  // @ts-expect-error variant-only field
  mixedChild.value.getKey('url');
  if (mixedChild.value.isRune('image')) {
    mixedChild.value.setKey('value', 2);
    mixedChild.value.updateKeys({url: 'image'});
  }
  void value;
}

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
const assertType = <T extends true>(): T | void => undefined;

const catalog = typedRuneSet({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
  rtInfo: createInfoJD('catalog_description'),
  fields: [
    {id: 2, key: 'title', type: RuneFieldType.STRING, required: true},
    {id: 3, key: 'notes', type: 'str', constraint: {maxLength: 299}},
    {id: 4, key: 'price', type: 'numb', required: true},
    {id: 5, key: 'tags', type: 'ary-str'},
    {id: 6, key: 'pos', type: 'vec3'},
    {id: 7, key: 'flags', type: 'obj-bool', required: true},
    {id: 8, key: 'level', type: 'enum-int', constraint: {enum: [1, 2, 3]}}
  ],
  runes: [
    {id: 1, name: 'folder', fields: [2, 3], childIds: [1, 2, 3], parentIds: [0, 1]},
    {id: 2, name: 'entry', fields: [4, 5], extendIds: [4], parentIds: [1]},
    // Not a child of folder: folder lists it, but it does not list folder as a parent.
    {id: 3, name: 'orphan', fields: [2], parentIds: [2]},
    {id: 4, name: 'base', fields: [2, 6, 7, 8], parentIds: []}
  ]
});

type Model = ModelOfRuneSet<typeof catalog>;
assertType<Equal<keyof Model['runes'], 'folder' | 'entry' | 'orphan' | 'base'>>();
assertType<Equal<RuneFields<Model, 'folder'>, {title: string; notes?: string}>>();
// entry inherits base's items through extendIds.
assertType<Equal<RuneFields<Model, 'entry'>, {price: number; title: string; flags: Record<string, boolean>;
  tags?: string[]; pos?: [number, number, number]; level?: number}>>();
assertType<Equal<Model['runes']['folder']['branches'], 'folder' | 'entry'>>();
assertType<Equal<Model['runes']['entry']['branches'], never>>();
assertType<Equal<Model['runes']['folder']['root'], true>>();
assertType<Equal<Model['runes']['base']['root'], true>>();
assertType<Equal<Model['runes']['entry']['root'], false>>();

const created = tryCreateRuneTree(catalog);
if (created.ok) {
  const doc: TypedRuneTree<Model> = created.value;
  doc.addData('.', {rune: 1, stave: 'office', title: 'Office'});
  doc.addData('/', {rune: 4, stave: 'base_one', title: 'Base', flags: {}});
  // @ts-expect-error entry is not a root Entity
  doc.addData('.', {rune: 2, stave: 'desk', price: 1, title: 'Desk', flags: {}});
  // @ts-expect-error required field missing
  doc.addData('.', {rune: 1, stave: 'office'});
  // @ts-expect-error misspelled field
  doc.addData('.', {rune: 1, stave: 'office', title: 'Office', titel: 'x'});
  // @ts-expect-error wrong value type
  doc.addData('.', {rune: 1, stave: 'office', title: 3});
  doc.addData('/office', {rune: 2, stave: 'desk', price: 10, title: 'Desk', flags: {a: true}, pos: [0, 1, 2]});
  // @ts-expect-error vec3 needs three numbers
  doc.addData('/office', {rune: 2, stave: 'desk', price: 10, title: 'Desk', flags: {}, pos: [0, 1]});
  // @ts-expect-error unknown Entity id
  doc.addData('/office', {rune: 9, stave: 'x'});
  // Nested input is typed through the folder's children.
  const nested: RuneRecordInput<Model, 'folder'> = {rune: 1, stave: 'outer', title: 'Outer',
    branches: [{rune: 2, stave: 'inner', price: 1, title: 'Inner', flags: {}}]};
  // @ts-expect-error orphan is not an allowed child of folder
  const badNested: RuneRecordInput<Model, 'folder'> = {rune: 1, stave: 'outer', title: 'Outer', branches: [{rune: 3, stave: 'o', title: 'O'}]};

  for (const root of doc.data) {
    // Roots are folder | base: only shared fields are available before narrowing.
    const shared: Result<string> = root.getKey('title');
    // @ts-expect-error notes exists only on folder
    root.getKey('notes');
    if (root.isRune('folder')) {
      const folder: TypedRuneData<Model, 'folder'> = root;
      const notes: Result<string | undefined> = folder.getKey('notes');
      const title: Result<string> = folder.getKey('title');
      folder.setKey('title', 'Renamed');
      folder.setKey('notes', undefined);
      folder.deleteKey('notes');
      // @ts-expect-error required fields cannot be deleted
      folder.deleteKey('title');
      // @ts-expect-error required fields cannot be set to undefined
      folder.setKey('title', undefined);
      // @ts-expect-error value type is checked
      folder.setKey('title', 5);
      folder.updateKeys({notes: 'n'});
      // @ts-expect-error patch values are checked
      folder.updateKeys({notes: 1});
      const child = folder.getBranch('desk');
      if (child.ok) {
        const kind: 1 | 2 = child.value.runeId;
        if (child.value.isRune('entry')) {
          const price: Result<number> = child.value.getKey('price');
          const pos: Result<[number, number, number] | undefined> = child.value.getKey('pos');
        }
      }
      folder.addBranch({rune: 2, stave: 'chair', price: 5, title: 'Chair', flags: {}});
      // @ts-expect-error base is not a child of folder
      folder.addBranch({rune: 4, stave: 'b', title: 'B', flags: {}});
      const snapshot: {rune: 1; stave: string; title: string; notes?: string} = folder.data;
    }
  }
  // The typed view is the ordinary runtime document.
  const plain: IRuneTree = doc as unknown as IRuneTree;
}

declare const incoming: unknown;
const loaded = tryCreateRuneTree(incoming, {expect: catalog, expectMode: 'enforce', limits: {maxRecords: 100}});
if (loaded.ok) {
  const typed: TypedRuneTree<Model> = loaded.value;
}
// @ts-expect-error expect cannot be combined with a reusable description
tryCreateRuneTree(incoming, {expect: catalog, runeSet: (null as unknown as IRuneTree).runeSet});
// @ts-expect-error unknown expect modes are rejected
tryCreateRuneTree(incoming, {expect: catalog, expectMode: 'loose'});
const parsed = tryParsePortableRuneTree('{}', {expect: catalog, maxBytes: 1000});
if (parsed.ok) {
  const typed: TypedRuneTree<Model> = parsed.value;
}
// A plain Description pins rules at runtime without compile-time types.
declare const plainDescription: import('runetree').RuneSetJD;
const untyped: Result<IRuneTree> = tryCreateRuneTree(incoming, {expect: plainDescription});
// Untyped construction is unchanged.
declare const docInput: import('runetree').RuneTreeJD;
const ordinary: Result<IRuneTree> = tryCreateRuneTree(docInput);

// @ts-expect-error item types must be canonical names
typedRuneSet({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", rtInfo: createInfoJD('x'), fields: [{id: 2, key: 'a1', type: 'string'}], runes: []});

// ModelOfDeclaration aligns with RuneFieldTypeMap, extends inheritance, and symmetric mustBeInside.
const declared = defineRuneSet('DeclaredSchema', [
  {BaseNode: {
    fields: {
      title: {type: 'string', required: true},
      pos: {type: 'vec3', required: false},
      flags: {type: 'obj-bool', required: true},
      level: {type: 'enum-int', required: false}
    },
    mustBeInside: []
  }},
  {Folder: {
    extends: ['BaseNode']
  }},
  {Task: {
    extends: ['BaseNode'],
    fields: {
      done: {type: 'boolean', required: false}
    },
    mustBeInside: ['Folder']
  }}
]);

type DeclaredModel = ModelOfRuneSet<typeof declared>;
assertType<Equal<RuneFields<DeclaredModel, 'Folder'>['title'], string>>();
assertType<Equal<RuneFields<DeclaredModel, 'Folder'>['pos'], [number, number, number] | undefined>>();
assertType<Equal<RuneFields<DeclaredModel, 'Folder'>['flags'], Record<string, boolean>>>();
assertType<Equal<RuneFields<DeclaredModel, 'Folder'>['level'], number | undefined>>();
assertType<Equal<RuneFields<DeclaredModel, 'Task'>['title'], string>>();
assertType<Equal<RuneFields<DeclaredModel, 'Task'>['done'], boolean | undefined>>();
assertType<Equal<DeclaredModel['runes']['Folder']['branches'], 'Task'>>();
assertType<Equal<DeclaredModel['runes']['Task']['root'], false>>();

const profileSet = defineRuneSet('newRuneSet', [
  {userProfile: {fields: {displayName: 'str', email: {type: 'string', required: false}}}},
  {preferences: {fields: {alerts: {type: 'boolean'}}}}
]);
type ProfileModel = ModelOfRuneSet<typeof profileSet>;
assertType<Equal<keyof ProfileModel['runes'], 'userProfile' | 'preferences'>>();
assertType<Equal<RuneFields<ProfileModel, 'userProfile'>['displayName'], string>>();
assertType<Equal<RuneFields<ProfileModel, 'userProfile'>['email'], string | undefined>>();
assertType<Equal<RuneFields<ProfileModel, 'preferences'>['alerts'], boolean>>();

// @ts-expect-error The builder requires positional name and rune entries.
defineRuneSet({name: 'oldStyle', runes: {item: {}}});

const structural = defineRuneSet('structural', [
  {queue: {minCount: 2, maxCount: 5, childKeys: 'indexed', canContain: ['entry', 'picture']}},
  {entry: {mustBeInside: ['queue']}},
  {picture: {mustBeInside: ['queue'], fields: {url: 'str'}}}
]);
type Structural = ModelOfRuneSet<typeof structural>;
assertType<Equal<Structural['runes']['queue']['minCount'], 2>>();
assertType<Equal<Structural['runes']['queue']['maxCount'], 5>>();
assertType<Equal<Structural['runes']['queue']['childKeys'], 'indexed'>>();
assertType<Equal<Structural['runes']['queue']['branches'], 'entry' | 'picture'>>();
assertType<Equal<Structural['runes']['entry']['maxCount'], 0>>();
assertType<Equal<Structural['runes']['entry']['childKeys'], 'named'>>();
// @ts-expect-error childKeys is a closed enum
const badLayout: import('runetree').ChildKeys = 'positional';

const quickRules = defineRuneSet('quickRules', [
  {summary: {rule: 'req_single'}},
  {queue: {rule: 'req_single_list', canContain: ['entry']}},
  {entry: {mustBeInside: ['queue']}}
]);
type QuickRules = ModelOfRuneSet<typeof quickRules>;
assertType<Equal<QuickRules['runes']['summary']['minCount'], 1>>();
assertType<Equal<QuickRules['runes']['summary']['maxCount'], 1>>();
assertType<Equal<QuickRules['runes']['summary']['childKeys'], 'named'>>();
assertType<Equal<QuickRules['runes']['queue']['childKeys'], 'indexed'>>();
// @ts-expect-error shorthand names are a closed union
defineRuneSet('badRules', [{entry: {rule: 'required_single'}}]);
const quickRuleName: import('runetree').RuneRulesShorthand = 'req_single';

const v7Set = defineRuneSet('v7', [{entry: {fields: {
  eventId: {type: RuneFieldType.UUID_V7, min: 36, max: 36},
  optionalId: {type: 'uuid-v7', required: false}
}}}]);
type V7Model = ModelOfRuneSet<typeof v7Set>;
assertType<Equal<RuneFields<V7Model, 'entry'>['eventId'], string>>();
assertType<Equal<RuneFields<V7Model, 'entry'>['optionalId'], string | undefined>>();
declare const v7Entry: TypedRuneData<V7Model, 'entry'>;
v7Entry.setKey('eventId', '017f22e2-79b0-7cc3-98c4-dc0c0c07398f');
// @ts-expect-error uuid-v7 is a string
v7Entry.setKey('eventId', 7);
