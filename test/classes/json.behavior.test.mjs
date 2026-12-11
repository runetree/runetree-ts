// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {afterEach, beforeEach, describe, expect, test} from "vitest";
import {RuneTree} from "../../src/internal.ts";
import fixture from "../json/rtj/test-file-a.json";

describe("RuneTree document lifecycle", () => {


  test("preserves edited nested data through JSON serialization and reconstruction", () => {
    const document = new RuneTree(structuredClone(fixture));
    document.getBranch("/home/home_page1/article1").value.setKey("title", "Edited article");
    const serialized = JSON.parse(JSON.stringify(document[STORAGE_SNAPSHOT]())),
      restored = new RuneTree(serialized);
    expect(restored[STORAGE_SNAPSHOT]()).toEqual(serialized);
    expect(restored.getBranch("/home/home_page1/article1").value.getKey("title")).toEqual({ok: true, value: "Edited article"});
    expect(restored.getRootStaves()).toEqual(["home"]);
  });

  test("rejects duplicate sibling keys without modifying the supplied document", () => {
    const input = structuredClone(fixture);
    input.data[0].branches[1].stave = input.data[0].branches[0].stave;
    const before = structuredClone(input);
    expect(() => new RuneTree(input)).toThrow(expect.objectContaining({
      name: "RuneTreeError", code: "invalid_jd",
      context: expect.objectContaining({jdType: "RuneTree", operation: "new"}),
      // The document's structure check reports the duplicate sibling staves itself.
      cause: expect.objectContaining({
        code: "data_structure",
        context: expect.objectContaining({jdType: "RuneTree", rule: "record.structure"}),
        cause: expect.objectContaining({
          code: "invalid_jd",
          context: expect.objectContaining({rule: "record.children.duplicate", args: {stave: input.data[0].stave}})
        })
      })
    }));
    expect(input).toEqual(before);
  });
});
