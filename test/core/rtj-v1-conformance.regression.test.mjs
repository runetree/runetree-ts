// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, test} from "vitest";
import {
  RuneSet,
  RuneTree,
  RuneTreeError,
  RuneTreeErrorCode,
  RUNE_SET_SCHEMA,
  RUNETREE_SCHEMA,
  createInfoJD,
  isInfo,
  tryCreatePortableRuneTree,
  tryCreateRuneTree,
  tryInstantiateDataDocument,
  tryLoadSchemaDocument,
  tryParsePortableRuneTree,
  typedRuneSet
} from "../../src/index.ts";
import {UUID} from "../../src/util/std-funcs.ts";

function makeRuneSet(dataInfo) {
  return {
    $id: RUNE_SET_SCHEMA,
    rtInfo: createInfoJD("conformance_set"),
    fields: [{id: 2, key: "title", type: "str", required: true}],
    runes: [
      {id: 1, name: "folder", fields: [2], childIds: [2], ...(dataInfo ? {dataInfo: true} : {})},
      {id: 2, name: "entry", fields: [2], parentIds: [1], ...(dataInfo ? {dataInfo: true} : {})}
    ]
  };
}

function makeDoc(embeddedDataInfo, data) {
  return {
    $id: RUNETREE_SCHEMA,
    rtInfo: createInfoJD("conformance.rtj"),
    runeSet: makeRuneSet(embeddedDataInfo),
    data
  };
}

describe("RTJ v1 conformance: portable expectMode enforce metadata rules (Issue 1)", () => {
  test.each(["jd", "instance", "typed"])(
    "rejects missing root rtInfo when expect (%s) sets dataInfo: true and embedded omits it",
    (kind) => {
      const expectedJD = makeRuneSet(true);
      const expected = kind === "instance" ? new RuneSet(expectedJD)
        : kind === "typed" ? typedRuneSet(expectedJD)
          : expectedJD;
      const doc = makeDoc(false, [{rune: 1, stave: "root", title: "Root"}]);
      const text = JSON.stringify(doc);
      const schemaDoc = tryLoadSchemaDocument(makeDoc(false, [])).unwrap();

      for (const result of [
        tryCreatePortableRuneTree(doc, {expect: expected, expectMode: "enforce"}),
        tryParsePortableRuneTree(text, {expect: expected, expectMode: "enforce"}),
        tryParsePortableRuneTree(new TextEncoder().encode(text), {expect: expected, expectMode: "enforce"}),
        tryInstantiateDataDocument(schemaDoc, doc.data, {expect: expected, expectMode: "enforce"})
      ]) {
        expect(result.ok).toBe(false);
        expect(result.error.code).toBe(RuneTreeErrorCode.INVALID_JD);
        expect(result.error.context.rule).toBe("record.info.required");
        expect(result.error.context.path).toEqual(["data", 0, "rtInfo"]);
      }
    }
  );

  test("rejects missing nested branch rtInfo when expect sets dataInfo: true and embedded omits it", () => {
    const expected = makeRuneSet(true);
    const doc = makeDoc(false, [{
      rune: 1,
      stave: "root",
      title: "Root",
      rtInfo: createInfoJD("root", true),
      branches: [{rune: 2, stave: "leaf", title: "Leaf"}]
    }]);
    const text = JSON.stringify(doc);
    const schemaDoc = tryLoadSchemaDocument(makeDoc(false, [])).unwrap();

    for (const result of [
      tryCreatePortableRuneTree(doc, {expect: expected, expectMode: "enforce"}),
      tryParsePortableRuneTree(text, {expect: expected, expectMode: "enforce"}),
      tryInstantiateDataDocument(schemaDoc, doc.data, {expect: expected, expectMode: "enforce"})
    ]) {
      expect(result.ok).toBe(false);
      expect(result.error.code).toBe(RuneTreeErrorCode.INVALID_JD);
      expect(result.error.context.rule).toBe("record.info.required");
      expect(result.error.context.path).toEqual(["data", 0, "branches", 0, "rtInfo"]);
    }
  });

  // RTJ v1: every stored record of a rune with dataInfo: true in the file's own RuneSet carries rtInfo.
  // An enforced expectation can require more metadata, never less.
  test("rejects omitted rtInfo when embedded sets dataInfo: true even if expect sets dataInfo: false", () => {
    const expected = makeRuneSet(false);
    const doc = makeDoc(true, [{
      rune: 1,
      stave: "root",
      title: "Root",
      branches: [{rune: 2, stave: "leaf", title: "Leaf"}]
    }]);
    const text = JSON.stringify(doc);
    const schemaDoc = tryLoadSchemaDocument(makeDoc(true, [])).unwrap();

    for (const result of [
      tryCreatePortableRuneTree(doc, {expect: expected, expectMode: "enforce"}),
      tryParsePortableRuneTree(text, {expect: expected, expectMode: "enforce"}),
      tryInstantiateDataDocument(schemaDoc, doc.data, {expect: expected, expectMode: "enforce"})
    ]) {
      expect(result.ok).toBe(false);
      expect(result.error.code).toBe(RuneTreeErrorCode.INVALID_JD);
      expect(result.error.context.rule).toBe("record.info.required");
      expect(result.error.context.path).toEqual(["data", 0, "rtInfo"]);
    }
  });

  test("validates then discards embedded-required rtInfo when expect sets dataInfo: false", () => {
    const expected = makeRuneSet(false);
    const doc = makeDoc(true, [{
      rune: 1,
      stave: "root",
      title: "Root",
      rtInfo: createInfoJD("root", true),
      branches: [{rune: 2, stave: "leaf", title: "Leaf", rtInfo: createInfoJD("leaf", true)}]
    }]);
    for (const result of [
      tryCreatePortableRuneTree(doc, {expect: expected, expectMode: "enforce"}),
      tryParsePortableRuneTree(JSON.stringify(doc), {expect: expected, expectMode: "enforce"})
    ]) {
      expect(result.ok).toBe(true);
      const saved = result.value.toRTJ();
      expect(saved.data[0]).not.toHaveProperty("rtInfo");
      expect(saved.data[0].branches[0]).not.toHaveProperty("rtInfo");
    }
  });

  test("preserves supplied valid rtInfo when expect sets dataInfo: true and embedded omits it", () => {
    const expected = makeRuneSet(true);
    const rootInfo = createInfoJD("root", true);
    const leafInfo = createInfoJD("leaf", true);
    const doc = makeDoc(false, [{
      rune: 1,
      stave: "root",
      title: "Root",
      rtInfo: rootInfo,
      branches: [{rune: 2, stave: "leaf", title: "Leaf", rtInfo: leafInfo}]
    }]);
    const text = JSON.stringify(doc);
    const schemaDoc = tryLoadSchemaDocument(makeDoc(false, [])).unwrap();

    for (const result of [
      tryCreatePortableRuneTree(doc, {expect: expected, expectMode: "enforce"}),
      tryParsePortableRuneTree(text, {expect: expected, expectMode: "enforce"}),
      tryInstantiateDataDocument(schemaDoc, doc.data, {expect: expected, expectMode: "enforce"})
    ]) {
      expect(result.ok).toBe(true);
      const saved = result.value.toRTJ();
      expect(saved.data[0].rtInfo).toEqual(rootInfo);
      expect(saved.data[0].branches[0].rtInfo).toEqual(leafInfo);
    }
  });

  test("still rejects invalid present rtInfo even when expect sets dataInfo: false", () => {
    const expected = makeRuneSet(false);
    const doc = makeDoc(true, [{
      rune: 1,
      stave: "root",
      title: "Root",
      rtInfo: {...createInfoJD("root", true), uniqId: UUID.GetEmpty(true)}
    }]);
    expect(tryCreatePortableRuneTree(doc, {expect: expected, expectMode: "enforce"}).ok).toBe(false);
    expect(tryParsePortableRuneTree(JSON.stringify(doc), {expect: expected, expectMode: "enforce"}).ok).toBe(false);
  });

  test("returns CONFIG_ERROR for invalid expect under expectMode enforce", () => {
    const doc = makeDoc(false, [{rune: 1, stave: "root", title: "Root"}]);
    const result = tryCreatePortableRuneTree(doc, {expect: {}, expectMode: "enforce"});
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe(RuneTreeErrorCode.CONFIG_ERROR);
  });
});

describe("RTJ v1 conformance: isInfo stored metadata validation (Issue 2)", () => {
  test.each(["$id", "rtIdx", "rtRootBase"])(
    "compact isInfo rejects reserved actual-record name %s",
    (reserved) => {
      expect(isInfo(createInfoJD(reserved, true), true)).toBe(false);
    }
  );

  test.each([false, true])("isInfo rejects non-plain containers (compact=%s)", (compact) => {
    const valid = createInfoJD("valid_item", compact);
    class Box {}
    const fromArray = Object.assign([], valid);
    const fromDate = Object.assign(new Date(), valid);
    const fromClass = Object.assign(new Box(), valid);
    let getterReads = 0;
    const withGetter = {
      get name() {
        getterReads += 1;
        return valid.name;
      },
      uniqId: valid.uniqId,
      created: valid.created,
      modified: valid.modified
    };
    const withSymbol = {...valid, [Symbol("extra")]: true};

    expect(isInfo(fromArray, compact)).toBe(false);
    expect(isInfo(fromDate, compact)).toBe(false);
    expect(isInfo(fromClass, compact)).toBe(false);
    expect(isInfo(withGetter, compact)).toBe(false);
    expect(getterReads).toBe(0);
    expect(isInfo(withSymbol, compact)).toBe(false);
  });

  test.each([false, true])("isInfo rejects all-zero nil UUID stored metadata (compact=%s)", (compact) => {
    const valid = createInfoJD("valid_item", compact);
    expect(isInfo({...valid, uniqId: UUID.GetEmpty(compact)}, compact)).toBe(false);
    expect(isInfo(Object.assign(Object.create(null), valid), compact)).toBe(true);
  });

  test.each(["$id", "rtIdx", "rtRootBase"])(
    "non-compact isInfo still accepts reserved record tokens as document display labels (%s)",
    (label) => {
      expect(isInfo(createInfoJD(label, false), false)).toBe(true);
    }
  );
});

describe("RTJ v1 conformance: RuneTree rejects malformed document rtInfo (Issue 3)", () => {
  test.each([
    ["non-string name", {name: 123}],
    ["empty object", {}],
    ["array", []],
    ["null name", {name: null}],
    ["boolean name", {name: true}],
    ["empty string name", {name: ""}],
    ["lone surrogate name", {name: "\ud800"}]
  ])("new RuneTree and tryCreateRuneTree reject malformed rtInfo (%s)", (_label, badInfo) => {
    const doc = makeDoc(false, []);
    doc.rtInfo = badInfo;

    expect(() => new RuneTree(structuredClone(doc))).toThrow(RuneTreeError);
    const created = tryCreateRuneTree(structuredClone(doc));
    expect(created.ok).toBe(false);
    expect(created.error.code).toBe(RuneTreeErrorCode.INVALID_JD);

    const enforced = tryCreateRuneTree({rtInfo: structuredClone(badInfo), data: []},
      {expect: makeRuneSet(false), expectMode: "enforce"});
    expect(enforced.ok).toBe(false);
    expect(enforced.error.code).toBe(RuneTreeErrorCode.INVALID_JD);
  });

  test("new RuneTree still accepts valid {name} shorthand for document rtInfo", () => {
    const doc = makeDoc(false, []);
    doc.rtInfo = {name: "Custom Document"};
    const tree = new RuneTree(doc);
    expect(tree.rtInfo.name).toBe("Custom Document");
    expect(isInfo(tree.rtInfo)).toBe(true);
  });
});

// RTJ v1 requires readers to validate the complete RuneSet (references, inheritance, ID contiguity) before
// accepting a document. These cases confirm whether expectMode "enforce" also rejects a file whose embedded
// RuneSet is semantically invalid, rather than validating its nodes against `expect` only.
describe("RTJ v1 conformance: enforce mode validates the embedded RuneSet (Issue 4)", () => {
  const plainSet = () => ({
    $id: RUNE_SET_SCHEMA,
    rtInfo: createInfoJD("conformance_set"),
    fields: [{id: 2, key: "title", type: "str"}],
    runes: [{id: 1, name: "folder", fields: [2]}]
  });
  const invalidEmbedded = {
    "inheritance diamond": () => {
      const set = plainSet();
      set.runes.push({id: 2, name: "left", extendIds: [1]}, {id: 3, name: "right", extendIds: [1]},
        {id: 4, name: "joined", extendIds: [2, 3]});
      return set;
    },
    "rune ID gap": () => {
      const set = plainSet();
      set.runes.push({id: 3, name: "gapped"});
      return set;
    },
    "missing field reference": () => {
      const set = plainSet();
      set.runes[0].fields = [2, 3];
      return set;
    },
    "mandatory child cycle": () => {
      const set = plainSet();
      set.runes.push({id: 2, name: "loop_a", childIds: [3], parentIds: [3], minCount: 1},
        {id: 3, name: "loop_b", childIds: [2], parentIds: [2], minCount: 1});
      return set;
    }
  };

  test.each(Object.keys(invalidEmbedded))("rejects an embedded RuneSet with %s", (label) => {
    const doc = {
      $id: RUNETREE_SCHEMA,
      rtInfo: createInfoJD("conformance.rtj"),
      runeSet: invalidEmbedded[label](),
      data: [{rune: 1, stave: "root", title: "Root"}]
    };
    const text = JSON.stringify(doc);

    // Control: without expect, the reader rejects the file.
    const unpinned = tryParsePortableRuneTree(text);
    expect(unpinned.ok).toBe(false);
    expect(unpinned.error.code).toBe(RuneTreeErrorCode.INVALID_JD);

    for (const result of [
      tryCreatePortableRuneTree(doc, {expect: plainSet(), expectMode: "enforce"}),
      tryParsePortableRuneTree(text, {expect: plainSet(), expectMode: "enforce"})
    ]) {
      expect(result.ok).toBe(false);
      expect(result.error.code).toBe(RuneTreeErrorCode.INVALID_JD);
    }
  });
});
