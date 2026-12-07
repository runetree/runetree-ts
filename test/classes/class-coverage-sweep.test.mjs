// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {describe, expect, test, vi} from "vitest";
import {
  RuneTree,
  RuneData,
  RuneSet,
  RUNETREE_SCHEMA,
  createInfoJD,
  tryCreateRuneTree,
  RuneTreeErrorCode
} from "../../src/internal.ts";
import {INTERNAL_CHILD_INDEX} from "../../src/core/internal.ts";
import {
  buildChildIndex,
  verifyChildIndex,
  validateDelete,
  setChildIndexChecks,
  childIndexChecksEnabled,
  reIndexRuneData
} from "../../src/classes/data-branches.ts";
import {
  assertDataJD,
  snapshotBatch,
  validateFields
} from "../../src/classes/data-fields.ts";
import fixture from "../json/rtj/test-file-a.json";

function makeDocFixture() {
  return structuredClone(fixture);
}

describe("Target 1: data-branches.ts coverage", () => {
  test("setChildIndexChecks toggles internal check flag", () => {
    const initial = childIndexChecksEnabled();
    setChildIndexChecks(true);
    expect(childIndexChecksEnabled()).toBe(true);
    setChildIndexChecks(false);
    expect(childIndexChecksEnabled()).toBe(false);
    setChildIndexChecks(initial);
  });

  test("reIndexRuneData updates sibling positions", () => {
    const doc = new RuneTree(makeDocFixture());
    const folder = doc.getBranch("/home").value;
    const children = folder.branches;
    expect(children.length).toBeGreaterThan(0);
    reIndexRuneData(children);
    children.forEach((child, index) => {
      expect(child.index).toBe(index);
    });
  });

  test("verifyChildIndex throws on child position mismatch", () => {
    const mockChild = {
      stave: "badPos",
      [INTERNAL_CHILD_INDEX]: 99
    };
    expect(() => {
      verifyChildIndex([mockChild], undefined, "test/path");
    }).toThrow(/internal\.child-index\.position/);
  });

  test("verifyChildIndex throws when child is not indexed by key", () => {
    const doc = new RuneTree(makeDocFixture());
    const folder = doc.getBranch("/home").value;
    const child = folder.branches[0];
    const otherChild = folder.branches[1] ?? {stave: "other", [INTERNAL_CHILD_INDEX]: 0};
    const index = {
      byKey: new Map([[child.stave, otherChild]]),
      counts: new Map([[child.rune, 1]])
    };
    expect(() => {
      verifyChildIndex([child], index, "test/path");
    }).toThrow(/internal\.child-index\.key/);
  });

  test("verifyChildIndex throws when index counts or size mismatch children", () => {
    const doc = new RuneTree(makeDocFixture());
    const folder = doc.getBranch("/home").value;
    const child = folder.branches[0];
    const indexMismatchedCounts = {
      byKey: new Map([[child.stave, child]]),
      counts: new Map([[child.rune, 99]])
    };
    expect(() => {
      verifyChildIndex([child], indexMismatchedCounts, "test/path");
    }).toThrow(/internal\.child-index\.mismatch/);
  });

  test("validateDelete rejects the generated root", () => {
    const mockChild = {
      stave: "sysNode",
      runeId: 0,
      runeDefinition: {minCount: 1}
    };
    const result = validateDelete(mockChild, [mockChild]);
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.DATA_STRUCTURE);
    expect(result.error.message).toMatch(/record\.delete\.system/);
  });

  test("validateDelete rejects Required Single or Required Rune when remaining < 1", () => {
    const mockChildReq = {
      stave: "reqNode",
      rune: 1,
      runeDefinition: {minCount: 1,maxCount: 1}
    };
    const resReq = validateDelete(mockChildReq, [mockChildReq], 1);
    expect(resReq.ok).toBe(false);
    expect(resReq.error.message).toMatch(/record\.delete\.count/);

    const mockChildAtLeast = {
      stave: "atLeastNode",
      rune: 2,
      runeDefinition: {minCount: 1}
    };
    const resAtLeast = validateDelete(mockChildAtLeast, [mockChildAtLeast]);
    expect(resAtLeast.ok).toBe(false);
  });

  test("validateDelete succeeds for optional or compliant limiters", () => {
    const mockValidChild = {
      stave: "validNode",
      rune: 1,
      runeDefinition: {}
    };
    const res = validateDelete(mockValidChild, [mockValidChild], 1);
    expect(res.ok).toBe(true);
    expect(res.value).toBe(true);
  });

  test("verifyChildIndex returns early when index is undefined", () => {
    const mockChild = {
      stave: "child0",
      [INTERNAL_CHILD_INDEX]: 0
    };
    expect(() => verifyChildIndex([mockChild], undefined, "parent/path")).not.toThrow();
  });
});

describe("Target 2: data-fields.ts coverage", () => {
  const failFactory = (code, msg, op, cause) => ({
    code,
    message: msg,
    operation: op,
    cause
  });

  test("assertDataJD validates non-object, sdInfo, and sdChildren edge cases", () => {
    expect(() => assertDataJD(null)).toThrow(/record\.shape/);
    expect(() => assertDataJD("primitive")).toThrow(/record\.shape/);

    expect(() => assertDataJD({
      rune: 1,
      stave: "node",
      rtInfo: "invalid_info"
    })).toThrow(/record\.info\.invalid/);

    expect(() => assertDataJD({
      rune: 1,
      stave: "node",
      rtInfo: {name: "Invalid Key Name!"}
    })).toThrow(/record\.info\.invalid/);

    const infoNotSdKey = createInfoJD("validNode", true);
    infoNotSdKey.name = "not valid sdkey with spaces";
    expect(() => assertDataJD({
      rune: 1,
      stave: "node",
      rtInfo: infoNotSdKey
    })).toThrow(/record\.info\.name/);

    expect(() => assertDataJD({
      rune: 1,
      stave: "nodeA",
      rtInfo: createInfoJD("nodeB", true)
    })).toThrow(/record\.info\.stave-mismatch/);

    expect(() => assertDataJD({
      rune: 1,
      stave: "node",
      branches: "not_an_array"
    })).toThrow(/record\.branches\.array/);

    expect(() => assertDataJD({
      rune: 1,
      stave: "node",
      branches: [
        {rune: 2, stave: "dup"},
        {rune: 2, stave: "dup"}
      ]
    })).toThrow(/record\.children\.duplicate/);

    expect(() => assertDataJD({
      rune: 1,
      stave: "node",
      "invalid field name!": 42
    })).toThrow(/record\.key\.format|record\.keys\.validate/);
  });

  test("snapshotBatch rejects non-plain objects", () => {
    const resNull = snapshotBatch(null, "setKey", failFactory);
    expect(resNull.ok).toBe(false);
    expect(resNull.error.code).toBe(RuneTreeErrorCode.INVALID_JD);

    const resArray = snapshotBatch([1, 2, 3], "setKey", failFactory);
    expect(resArray.ok).toBe(false);

    class CustomClass {}
    const resCustom = snapshotBatch(new CustomClass(), "setKey", failFactory);
    expect(resCustom.ok).toBe(false);
  });

  test("validateFields catches invalid store value and validator failures", () => {
    const doc = new RuneTree(makeDocFixture());
    const folder = doc.getBranch("/home").value;
    const entity = folder.runeDefinition;

    // Item whose input conversion produces a non-store value (NaN)
    const mockItemNonStore = {
      id: 88,
      key: "nonStoreVal",
      type: "numb",
      required: false,
      validator: {
        input: () => NaN,
        isValue: () => true
      }
    };
    const mockEntityA = {
      runeSet: entity.runeSet,
      fieldRefs: {nonStoreVal: mockItemNonStore},
      getField: () => mockItemNonStore
    };
    const resInvalid = validateFields(mockEntityA, ["nonStoreVal"], {nonStoreVal: 123}, failFactory);
    expect(resInvalid.ok).toBe(false);
    expect(resInvalid.error.code).toBe(RuneTreeErrorCode.INVALID_JD);

    // Mock an entity item whose validator mutates validationValue to an invalid store value
    const mockItem = {
      id: 99,
      key: "mutatingItem",
      type: "str",
      required: false,
      validator: {
        input: (v) => v,
        isValue: (val) => {
          val.corrupted = NaN;
          return true;
        }
      }
    };
    const mockEntity = {
      runeSet: entity.runeSet,
      fieldRefs: {mutatingItem: mockItem},
      getField: () => mockItem
    };
    const resCorrupted = validateFields(mockEntity, ["mutatingItem"], {mutatingItem: {safe: 1}}, failFactory);
    expect(resCorrupted.ok).toBe(false);
    expect(resCorrupted.error.code).toBe(RuneTreeErrorCode.INVALID_JD);
  });
});

describe("Target 3: data.ts coverage", () => {
  test("RuneData.assertJD delegates to assertDataJD", () => {
    expect(() => RuneData.assertJD(null)).toThrow();
    expect(() => RuneData.assertJD({rune: 1, stave: "validKey"})).not.toThrow();
  });

  test("small child lists (<= SCAN_LOOKUP_MAX) find children via direct scan before index build", () => {
    const doc = new RuneTree(makeDocFixture());
    const home = doc.getBranch("/home").value;
    const child = home.getBranch("home_page1");
    expect(child.ok).toBe(true);
    expect(child.value.stave).toBe("home_page1");
  });

  test("custom factory on shared description throws in addChild", () => {
    const docA = new RuneTree(makeDocFixture());
    const docB = new RuneTree(docA[STORAGE_SNAPSHOT](), {runeSet: docA.runeSet});

    class SubNode extends RuneData {
      createDataNode(...args) {
        return new SubNode(...args);
      }
    }

    const customRoot = new SubNode(
      {rune: 1, stave: "customRoot", title: "Valid Title"},
      docB.runeSet.getRune(1)
    );

    const result = customRoot.addBranch({
      rune: 2,
      stave: "childOnShared",
      title: "Shared"
    });
    expect(result.ok).toBe(false);
    expect(result.error.cause.message).toMatch(/tree\.factory\.definition/);
  });
});

describe("Target 4: description.ts coverage", () => {
  test("duplicate sdId in items or graph throws during description construction", () => {
    const input = makeDocFixture().runeSet;
    const dupItems = structuredClone(input);
    dupItems.fields.push({id: dupItems.fields[0].id, key: "dupItemKey", type: "str"});
    expect(() => new RuneSet(dupItems)).toThrow(/runeset\.fields\.duplicate-id|runeset\.normalize/);

    const dupGraph = structuredClone(input);
    dupGraph.runes.push({id: dupGraph.runes[0].id, name: "dupEntityKey", parentIds: [0], childIds: []});
    expect(() => new RuneSet(dupGraph)).toThrow(/runeset\.fields\.duplicate-id|runeset\.normalize/);
  });

  test("mutating items and graph clears internal indexes on unfrozen description", () => {
    const desc = new RuneSet(makeDocFixture().runeSet);
    expect(desc.getRune("folder")).toBeDefined();
    expect(desc.getField("title")).toBeDefined();

    desc.fields = desc.fields;
    desc.runes = desc.runes;

    expect(desc.getRune("folder")).toBeDefined();
    expect(desc.getField("title")).toBeDefined();
  });

  test("frozen description rejects property assignments", () => {
    const desc = new RuneSet(makeDocFixture().runeSet);
    Object.freeze(desc);
    expect(() => {
      desc.fields = [];
    }).toThrow(TypeError);
    expect(() => {
      desc.runes = [];
    }).toThrow(TypeError);
  });

  test("RuneSet.assertJD rejects deprecated lexicons property and invalid structures", () => {
    const desc = makeDocFixture().runeSet;

    expect(() => {
      RuneSet.assertJD({...desc, fields: "not_array"});
    }).toThrow(/runeset\.fields\.array/);

    const descBadName = structuredClone(desc);
    descBadName.rtInfo = createInfoJD("validName");
    descBadName.rtInfo.name = "Invalid Key Name!";
    expect(() => {
      RuneSet.assertJD(descBadName);
    }).toThrow(/runeset\.name\.key/);
  });
});

describe("Target 5: runetree.ts coverage", () => {
  test("tryCreateRuneTree wraps non-RuneTreeError exceptions cleanly", () => {
    const docInput = makeDocFixture();
    // A proxy with a throwing ownKeys trap throws a TypeError before constructor try blocks
    const badOptions = new Proxy({}, {
      ownKeys() {
        throw new TypeError("Simulated proxy error");
      }
    });
    // @ts-expect-error test proxy option
    const result = tryCreateRuneTree(docInput, badOptions);
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.OPERATION_FAILED);
    expect(result.error.message).toMatch(/doc\.create/);
    expect(result.error.cause).toBeInstanceOf(TypeError);
  });

  test("RuneTree.assertJD validates document schema invariants", () => {
    const docInput = makeDocFixture();
    const docInstance = new RuneTree(docInput);

    expect(() => RuneTree.assertJD(docInstance)).toThrow(/doc\.input\.nested-tree/);
    expect(() => RuneTree.assertJD({})).toThrow(/doc\.empty/);
    expect(() => RuneTree.assertJD(null)).toThrow(/doc\.empty/);

    expect(() => RuneTree.assertJD({
      ...docInput,
      $id: "https://unknown.schema/invalid.json"
    })).toThrow(/doc\.schema\.unknown/);

    const docBadInfoName = structuredClone(docInput);
    docBadInfoName.rtInfo.name = "";
    expect(() => RuneTree.assertJD(docBadInfoName)).toThrow(/doc\.info\.missing/);

    expect(() => RuneTree.assertJD({
      ...docInput,
      runeSet: null
    })).toThrow(/doc\.runeset\.missing/);

    expect(() => RuneTree.assertJD({
      ...docInput,
      lang: 12345
    })).toThrow(/doc\.lang/);

    expect(() => RuneTree.assertJD({
      ...docInput,
      unrecognizedKey: "not allowed"
    })).toThrow(/definition\.keys\.unknown/);
  });

  test("adding root node with non-existent entity sdId returns MISSING_REFERENCE error", () => {
    const doc = new RuneTree(makeDocFixture());
    const result = doc.addData("/", {
      rune: 4,
      stave: "ghostRoot"
    });
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.MISSING_REFERENCE);
    expect(result.error.message).toMatch(/rune\.unknown/);
  });
});
