import {INTERNAL_ADD_CHILD, RuneData, RuneSet, runWithStructuralAuthority} from "../src/internal.ts";
// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import fixture from "./json/rtj/test-file-a.json";

// Exercise RuneData independently of RuneTree's document assembly.
// Document construction remains covered by the JSON/integration suites.
export function createDataFixture(source = fixture) {
  const input = structuredClone(source);
  const description = new RuneSet(input.runeSet);
  return runWithStructuralAuthority(() => {
    const build = (jd, parent) => {
      const record = new RuneData(jd, description.getRune(jd.rune), parent);
      for (const child of jd.branches ?? []) record[INTERNAL_ADD_CHILD](build(child, record));
      return record;
    };
    return build(input.data[0]);
  });
}
