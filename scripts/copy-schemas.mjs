// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {copyFileSync, mkdirSync} from 'node:fs';
// Package-local mirrors adopt reviewed bytes from runetree/public-schemas.
// Public schema tooling checks mirror drift; this build needs no sibling checkout.
const destination = new URL('../dist/schema/', import.meta.url);
mkdirSync(destination, {recursive: true});
for (const name of ['runetree-schema.json', 'rune-set-schema.json', 'SHA256SUMS']) {
  copyFileSync(new URL(`../src/schema/${name}`, import.meta.url), new URL(name, destination));
}
const errors = new URL('../dist/errors/', import.meta.url);
mkdirSync(errors, {recursive: true});
copyFileSync(new URL('../src/errors/error-rules.json', import.meta.url), new URL('error-rules.json', errors));
