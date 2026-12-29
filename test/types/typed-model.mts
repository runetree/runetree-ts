// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Compile-time contract for typed Descriptions. Checked by test/typescript-consumer.test.mjs
// against the built declarations: once with strict, once adding exactOptionalPropertyTypes.
import {typedRuneSet, tryCreateRuneTree, tryParsePortableRuneTree, createInfoJD, RuneFieldType,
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
mixedList.updateBranch(0, {rune: 3, stave: 'rtIdx0', url: 'new'});
mixedList.updateBranch('rtIdx0', {rune: 3, url: 'new', rtInfo: createInfoJD('rtIdx0', true)});
// @ts-expect-error rtInfo must be Info when provided on a patch
mixedList.updateBranch('rtIdx0', {rune: 3, url: 'new', rtInfo: 'bad'});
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
  const synchronousValue: Result<number> = doc.manage(() => 42);
  // @ts-expect-error Typed transactions require synchronous callbacks.
  doc.manage(async () => 42);
  doc.addBranch('.', {rune: 1, stave: 'office', title: 'Office'});
  doc.addBranch('/', {rune: 4, stave: 'base_one', title: 'Base', flags: {}});
  // @ts-expect-error entry is not a root Entity
  doc.addBranch('.', {rune: 2, stave: 'desk', price: 1, title: 'Desk', flags: {}});
  // @ts-expect-error required field missing
  doc.addBranch('.', {rune: 1, stave: 'office'});
  // @ts-expect-error misspelled field
  doc.addBranch('.', {rune: 1, stave: 'office', title: 'Office', titel: 'x'});
  // @ts-expect-error wrong value type
  doc.addBranch('.', {rune: 1, stave: 'office', title: 3});
  doc.addBranch('/office', {rune: 2, stave: 'desk', price: 10, title: 'Desk', flags: {a: true}, pos: [0, 1, 2]});
  // @ts-expect-error vec3 needs three numbers
  doc.addBranch('/office', {rune: 2, stave: 'desk', price: 10, title: 'Desk', flags: {}, pos: [0, 1]});
  // @ts-expect-error unknown Entity id
  doc.addBranch('/office', {rune: 9, stave: 'x'});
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
      folder.updateKeys({notes: 'n', rtInfo: createInfoJD('office', true)});
      // @ts-expect-error patch rtInfo must be Info
      folder.updateKeys({rtInfo: 123});
      // @ts-expect-error patch values are checked
      folder.updateKeys({notes: 1});
      doc.manage(draft => {
        draft.update('/office', {title: 'Updated', rtInfo: createInfoJD('office', true)});
        // @ts-expect-error draft update rtInfo must be Info
        draft.update('/office', {rtInfo: false});
      });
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

// The builder (defineRuneSet / ModelOfDeclaration) contracts moved with it to runetree-utils
// (test/builder/types/declared-model.mts).

// @ts-expect-error childKeys is a closed enum
const badLayout: import('runetree').ChildKeys = 'positional';
void badLayout;
