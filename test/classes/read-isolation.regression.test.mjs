// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach,expect,test} from 'vitest';
import {} from '../../src/internal.ts';
import {customDocument} from '../custom.fixture.mjs';
afterEach(()=>undefined);
test('caller input and repeated public reads never alias stored records',()=>{
 const doc=customDocument(),root=doc.data[0],input={entry:'original'};
 expect(root.setKey('custom_value',input).ok).toBe(true);
 const before=doc[STORAGE_SNAPSHOT]();input.entry='caller changed';
 const first=root.getKey('custom_value'),second=root.getKey('custom_value');
 expect(first).toEqual({ok:true,value:{entry:'original'}});
 first.value.entry='read changed';root.data.custom_value.entry='snapshot changed';
 expect(second.value).toEqual({entry:'original'});expect(doc[STORAGE_SNAPSHOT]()).toEqual(before);
});
