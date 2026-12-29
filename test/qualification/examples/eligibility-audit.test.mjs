// SPDX-FileCopyrightText: 2026 Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {readFileSync} from "node:fs";
import {test} from "vitest";
import {load} from "../actions.mjs";
import {auditEligibility} from "./eligibility.mjs";
import {exampleFiles, examplesDirectory} from "./fixtures.mjs";

for (const file of exampleFiles) test(`eligibility evidence: ${file.slice(examplesDirectory.length)}`, () => {
  const doc = load(JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")));
  auditEligibility(doc, file.slice(examplesDirectory.length));
});
