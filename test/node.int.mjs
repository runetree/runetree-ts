// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {afterEach, test} from "node:test";
import {RuneTree} from "../dist/index.js";


for (const fileName of ["studioPlanning.rtj", "projectWorkspace.rtj"]) {
  test(`compiled ESM round-trips ${fileName} in native Node`, async () => {
    const fixture = JSON.parse(await readFile(new URL(fileName === "studioPlanning.rtj" ? "./fixtures/studioPlanning.rtj" : `../examples/${fileName}`, import.meta.url), "utf8"));
    const document = new RuneTree(fixture);
    for (const root of document.data) {
      const found = document.getBranch("/" + root.stave);
      assert.equal(found.ok, true);
      assert.equal(found.value, root);
    }
    assert.deepEqual(document.toRTJ().data, fixture.data);

    const serialized = JSON.parse(JSON.stringify(document));

    const restored = new RuneTree(serialized);
    assert.deepEqual(restored.toRTJ(), serialized);
    assert.deepEqual(restored.getRootStaves(), fixture.data.map((record) => record.stave));
  });
}
