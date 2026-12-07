// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {readFileSync} from 'node:fs';
import {expect, test} from 'vitest';
import {VERSION} from '../src/internal.ts';

test('package and runtime release identities agree', () => {
  const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
  const pkg = read('../package.json');
  expect(VERSION).toBe(pkg.version);
});
