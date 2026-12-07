// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import Ajv from "ajv";
import {describe, expect, test} from "vitest";
import runesetSchema from "../../src/schema/rune-set-schema.json" with {type: "json"};
import runetreeSchema from "../../src/schema/runetree-schema.json" with {type: "json"};
import {
  createInfoJD,
  RuneTree,
  RuneSet,
  RuneData,
  RUNETREE_SCHEMA,
  RUNE_SET_SCHEMA,
  tryCreatePortableRuneTree,
  tryParsePortableRuneTree
} from "../../src/index.ts";
import {Rune, RuneField} from "../../src/extend.ts";

describe("RTJ v1 Wire Format & Serialization", () => {
  const ajv = new Ajv({logger: false, coerceTypes: false, useDefaults: false, removeAdditional: false});
  ajv.addSchema(runesetSchema);
  const validateTree = ajv.compile(runetreeSchema);

  test("schemas are valid JSON Schema Draft-07 documents", () => {
    expect(ajv.validateSchema(runesetSchema)).toBe(true);
    expect(ajv.validateSchema(runetreeSchema)).toBe(true);
  });

  test("RuneField, Rune, RuneSet, RuneData, and RuneTree serialize to valid RTJ v1 format", () => {
    // 1. Construct RuneSet using modern RTJ-aligned definitions
    const set = new RuneSet({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
      rtInfo: createInfoJD("test_runeset"),
      fields: [
        {id: 2, key: "title", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
        {id: 3, key: "children", type: "numb", required: false}
      ],
      runes: [
        {
          id: 1,
          name: "folder",
          childKeys: "indexed",
          fields: [2],
          parentIds: [0, 1],
          childIds: [2],
          dataInfo: true
        },
        {
          id: 2,
          name: "item",

          fields: [2, 3],
          parentIds: [1],
          dataInfo: false
        }
      ]
    });

    expect(set.fields.length).toBe(4); // system fields (0, 1) + 2 user fields
    expect(set.fields.filter((f) => f.id > 1)).toHaveLength(2);
    expect(set.runes.length).toBe(3); // root (id: 0) + 2 runes

    const folderRune = set.getRune(1);
    expect(folderRune).toBeDefined();
    expect(folderRune?.name).toBe("folder");
    expect(folderRune?.childKeys).toBe("indexed");

    const titleField = set.getField(2);
    expect(titleField).toBeDefined();
    expect(titleField?.key).toBe("title");
    expect(titleField?.required).toBe(true);

    // Check individual toRTJ()
    const fieldRTJ = titleField?.toRTJ();
    expect(fieldRTJ).toEqual({
      id: 2,
      key: "title",
      type: "str",
      required: true,
      constraint: {minLength: 1, maxLength: 64}
    });

    const runeRTJ = folderRune?.toRTJ();
    expect(runeRTJ).toEqual({
      id: 1,
      name: "folder",
      childKeys: "indexed",
      fields: [2],
      parentIds: [0, 1],
      childIds: [2],
      dataInfo: true
    });

    const setRTJ = set.toRTJ();
    expect(setRTJ.$id).toBe(RUNE_SET_SCHEMA);
    expect(setRTJ.fields).toHaveLength(2);
    expect(setRTJ.runes).toHaveLength(2);

    // 2. Build RuneTree
    const tree = new RuneTree({
      $id: RUNETREE_SCHEMA[0],
      rtInfo: createInfoJD("my_project.rtj"),
      runeSet: setRTJ,
      data: [
        {
          stave: "root_folder",
          rune: 1,
          title: "Root Folder",
          branches: [
            {
              stave: "rtIdx0",
              rune: 2,
              title: "First Item",
              children: 42
            }
          ]
        }
      ]
    });

    expect(tree.data).toHaveLength(1);
    const rootNode = tree.data[0];
    expect(rootNode.stave).toBe("root_folder");
    expect(rootNode.rune).toBe("folder");
    expect(rootNode.runeId).toBe(1);
    expect(rootNode.isRune("folder")).toBe(true);
    expect(rootNode.isRune(1)).toBe(true);
    expect(rootNode.branches).toHaveLength(1);
    expect(rootNode.branches[0].stave).toBe("rtIdx0");
    expect(rootNode.branches[0].rune).toBe("item");
    expect(rootNode.branches[0].runeId).toBe(2);
    expect(rootNode.branches[0].isRune("item")).toBe(true);
    expect(rootNode.branches[0].isRune(2)).toBe(true);

    // Check node toRTJ()
    const nodeRTJ = rootNode.toRTJ(true);
    expect(nodeRTJ.stave).toBe("root_folder");
    expect(nodeRTJ.rune).toBe(1);
    expect(nodeRTJ.title).toBe("Root Folder");
    expect(nodeRTJ.rtInfo).toBeDefined();
    expect(nodeRTJ.branches).toHaveLength(1);
    expect(nodeRTJ.branches?.[0].stave).toBe("rtIdx0");
    expect(nodeRTJ.branches?.[0].rune).toBe(2);
    expect(nodeRTJ.branches?.[0].title).toBe("First Item");
    expect(nodeRTJ.branches?.[0].children).toBe(42);
    // Ensure legacy keys are not serialized in RTJ node
    expect("sdKey" in nodeRTJ).toBe(false);
    expect("sdId" in nodeRTJ).toBe(false);
    expect("sdChildren" in nodeRTJ).toBe(false);
    expect("sdInfo" in nodeRTJ).toBe(false);

    // Check tree toRTJ()
    const treeRTJ = tree.toRTJ();
    expect(treeRTJ.$id).toBe(RUNETREE_SCHEMA[0]);
    expect(treeRTJ.rtInfo.name).toBe("my_project.rtj");
    expect(treeRTJ.runeSet).toBeDefined();
    expect(treeRTJ.data).toHaveLength(1);

    // Validate entire RTJ structure against Ajv schema
    const isValid = validateTree(treeRTJ);
    if (!isValid) {
      console.error(validateTree.errors);
    }
    expect(isValid).toBe(true);
    const reloaded = tryParsePortableRuneTree(JSON.stringify(treeRTJ));
    expect(reloaded.ok).toBe(true);
    expect(reloaded.value.toRTJ().data[0].branches[0].children).toBe(42);
  });

  test("tryCreatePortableRuneTree and tryParsePortableRuneTree round-trip .rtj format", () => {
    const originalTree = new RuneTree({
      $id: RUNETREE_SCHEMA[0],
      rtInfo: createInfoJD("roundtrip.rtj"),
      runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
        rtInfo: createInfoJD("roundtrip_runeset"),
        fields: [
          {id: 2, key: "title", type: "str", required: true}
        ],
        runes: [
          {id: 1, name: "section",  fields: [2], parentIds: [0]}
        ]
      },
      data: [
        {
          stave: "main_section",
          rune: 1,
          title: "Main Content"
        }
      ]
    });

    const rtjPayload = originalTree.toRTJ();
    const jsonString = JSON.stringify(rtjPayload);

    // Parse portable from string / bytes
    const parseResult = tryParsePortableRuneTree(jsonString);
    expect(parseResult.ok).toBe(true);
    if (!parseResult.ok) return;

    const reloadedTree = parseResult.value;
    expect(reloadedTree.rtInfo.name).toBe("roundtrip.rtj");
    expect(reloadedTree.data).toHaveLength(1);

    const reloadedNode = reloadedTree.data[0];
    expect(reloadedNode.stave).toBe("main_section");
    expect(reloadedNode.rune).toBe("section");
    expect(reloadedNode.runeId).toBe(1);
    expect(reloadedNode.isRune("section")).toBe(true);
    expect(reloadedNode.isRune(1)).toBe(true);
    expect(reloadedNode.getKey("title")).toEqual({ok: true, value: "Main Content"});

    // Check that reloadedTree.toRTJ() matches original payload
    const reloadedRTJ = reloadedTree.toRTJ();
    expect(reloadedRTJ.data[0].stave).toBe("main_section");
    expect(reloadedRTJ.data[0].rune).toBe(1);
    expect(reloadedRTJ.data[0].title).toBe("Main Content");

    // Validate with Ajv
    expect(validateTree(reloadedRTJ)).toBe(true);
  });

  test("portable loader enforces schema and structural invariants for .rtj", () => {
    const validRTJ = {
      $id: RUNETREE_SCHEMA[0],
      rtInfo: createInfoJD("valid.rtj"),
      runeSet: { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
        rtInfo: createInfoJD("valid_set"),
        fields: [{id: 2, key: "title", type: "str"}],
        runes: [{id: 1, name: "item", parentIds: [0], fields: [2]}]
      },
      data: [{stave: "root", rune: 1, title: "Hello"}]
    };

    // Valid file loads
    const okResult = tryCreatePortableRuneTree(validRTJ);
    expect(okResult.ok).toBe(true);

    // Invalid $id is rejected
    const badId = structuredClone(validRTJ);
    badId.$id = "http://example.com/invalid-schema.json";
    const badIdResult = tryCreatePortableRuneTree(badId);
    expect(badIdResult.ok).toBe(false);

    // Invalid field type is rejected
    const badFieldType = structuredClone(validRTJ);
    badFieldType.runeSet.fields[0].type = "unsupported_unknown_type";
    const badTypeResult = tryCreatePortableRuneTree(badFieldType);
    expect(badTypeResult.ok).toBe(false);
  });
});
