// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect,test} from 'vitest';
import * as constants from '../../src/core/statics.ts';
import * as interfaces from '../../src/core/interfaces.ts';
test('structural properties replace the old rule enumeration',()=>{
 expect(constants).not.toHaveProperty('FORMAT_VERSION');expect(constants).not.toHaveProperty('RuneRule');expect(interfaces).not.toHaveProperty('RuneRules');
});
