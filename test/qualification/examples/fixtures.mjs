// SPDX-FileCopyrightText: 2026 Will Rudolph
// SPDX-License-Identifier: Apache-2.0
// Example fixtures for the auxiliary audits, read only through the neutral suite in public-schemas. The qualification
// driver supplies RTJ_ROOT (the public-schemas checkout) and the pinned manifest path and SHA-256; there is no fallback.
import path from "node:path";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";

for (const name of ["RTJ_ROOT", "RTJ_FIXTURES_MANIFEST", "RTJ_FIXTURES_SHA256"])
  if (!process.env[name]) throw new Error(`Run through a qualification driver: ${name} is not set`);
const {readFixtures} = await import(pathToFileURL(path.join(process.env.RTJ_ROOT, "conformance/suite/fixtures.mjs")).href);
export const fixtures = readFixtures(process.env.RTJ_FIXTURES_MANIFEST, process.env.RTJ_FIXTURES_SHA256);
export const exampleFiles = fixtures.examples.map(entry => entry.absolute);
export const examplesDirectory = fixtures.examplesDirectory;
export const examplesURL = pathToFileURL(examplesDirectory + path.sep);
export function readExample(name) {
  const entry = fixtures.examples.find(e => e.id === name);
  if (!entry) throw new Error("Example not listed in the fixture manifest: " + name);
  return JSON.parse(readFileSync(entry.absolute, "utf8"));
}
