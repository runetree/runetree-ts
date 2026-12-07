// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {expect,test} from 'vitest';
import {builtinInput,preInputValidator} from '../../src/core/validators.ts';
import {RuneTree, tryCreateRuneTree, tryCreatePortableRuneTree} from '../../src/internal.ts';
import fixture from '../json/rtj/test-file-a.json';
test.each([null,{entry:null},[null]])('null is rejected without conversion: %j',value=>{expect(()=>builtinInput(value)).toThrow();expect(()=>preInputValidator(value)).toThrow();});
test('root undefined is still absence',()=>expect(builtinInput(undefined)).toBeUndefined());

test('null rejects on field edits, batches and reloads without changing live values',()=>{
  const doc=new RuneTree(structuredClone(fixture)),node=doc.data[0],before=doc[STORAGE_SNAPSHOT]();
  expect(node.setKey('title',null).ok).toBe(false);
  expect(node.updateKeys({title:null}).ok).toBe(false);
  expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
  const input=structuredClone(before);input.data[0].title=null;
  expect(tryCreateRuneTree(input).ok).toBe(false);
  expect(tryCreatePortableRuneTree(input).ok).toBe(false);
});
