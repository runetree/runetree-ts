// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import {RuneTree, RuneSet, createInfoJD} from "../../src/index.ts";
import {assertJD, assertClassInst} from "../../src/core/class-checks.ts";
import {RuneClass, RUNE_SET_SCHEMA} from "../../src/core/statics.ts";
import {
  assertStructuralGrant, currentAuthorityLimits, grantCurrentScope,
  grantStructuralAuthority, revokeStructuralAuthority, runWithStructuralAuthority,
} from "../../src/core/structural-authority.ts";
import {assertRTJField, assertRTJRune, assertRTJRuneSet} from "../../src/io/rtj-rune-set.ts";
import {typedRuneSet, typedStoredRuneSet} from "../../src/runeset/typed-model.ts";
import {snapshotBatch, validateFields} from "../../src/classes/data-fields.ts";
import {RuneTreeDraft, closeDraft} from "../../src/tree/draft.ts";
import {RuneTreeError, RuneTreeErrorCode} from "../../src/util/error.ts";
import {assertRTData} from "../../src/io/rtj-data.ts";
import {compareRuneSets} from "../../src/runeset/rune-set-expect.ts";
import {compileFieldConstraints} from "../../src/core/builder.ts";
import {RuneStructure} from "../../src/tree/structure.ts";
import {compileFixedType} from "../../src/core/constraints.ts";
import {getBuiltinValidator} from "../../src/core/builtin-types.ts";

const record = {rune: 1, stave: "entry", title: "Original"};
const definition = () => ({ $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
  rtInfo: createInfoJD("coverage_set"),
  fields: [{id: 2, key: "title", type: "str"}],
  runes: [{id: 1, name: "entry", fields: [2], parentIds: [0]}],
});

test("RTJ data checks reject missing identity and non-array branches in nested records", () => {
  expect(() => assertRTData({...record, branches: [{rune: 1}]})).toThrow("record.identity.missing");
  expect(() => assertRTData({...record, branches: {...record}})).toThrow("record.branches.array");
});

test("public RuneSet comparison reports canonical paths and propagates invalid definitions", () => {
  const left = definition(), right = definition();
  expect(compareRuneSets(left, right)).toEqual({ok: true, value: {equal: true}});
  right.fields[0].constraint = {maxLength: 12};
  expect(compareRuneSets(left, right)).toMatchObject({ok: true, value: {
    equal: false, path: ["fields", "title", "constraint"],
  }});
  expect(compareRuneSets({}, right).ok).toBe(false);
  expect(compareRuneSets(left, {}).ok).toBe(false);
});

test("builder compiles explicit field constraints and shorthand bounds", () => {
  expect(compileFieldConstraints({constraint: {minLength: 2}, minLength: 3, max: 9}, "str"))
    .toEqual({minLength: 3, maxLength: 9});
  expect(compileFieldConstraints({min: 0, max: 12, multipleOf: 2}, "int32"))
    .toEqual({minimum: 0, maximum: 12, multipleOf: 2});
  expect(compileFieldConstraints({minimum: 0, maximum: 12, exclusiveMinimum: -1, exclusiveMaximum: 13}, "numb"))
    .toEqual({minimum: 0, maximum: 12, exclusiveMinimum: -1, exclusiveMaximum: 13});
  expect(compileFieldConstraints({minItems: 0, maxItems: 3, uniqueItems: false}, "ary-num"))
    .toEqual({minItems: 0, maxItems: 3, uniqueItems: false});
  expect(compileFieldConstraints({minProperties: 0, maxProperties: 2}, "obj-str"))
    .toEqual({minProperties: 0, maxProperties: 2});
  expect(compileFieldConstraints({const: false}, "bool")).toEqual({const: false});
});

test("fixed constraint compilation preserves custom validation and supports omitted constraints", () => {
  const builtin = getBuiltinValidator("uint32");
  expect(compileFixedType({...builtin, isValue: () => true})).toBeUndefined();
  const check = compileFixedType(builtin);
  expect(check(0)).toBe(true);
  expect(check(-1)).toBe(false);
  expect(() => compileFixedType(getBuiltinValidator("enum-int"))).toThrow();
});

test("prepared structural record validation checks the resolved field types", () => {
  const tree = new RuneTree({ rtInfo: createInfoJD("coverage.rtj"), runeSet: definition(), data: [record]});
  const structure = new RuneStructure(), rune = tree.runeSet.getRune(1);
  const validate = structure.prepareRecordValidator(rune);
  expect(() => validate(record)).not.toThrow();
  expect(() => validate({...record, unexpected: true})).toThrow("record.field.undeclared");
  expect(() => structure.assertStagedStructure(rune, {...record, branches: []})).not.toThrow();
});

test("batch field validation discards undeclared fields from the candidate", () => {
  const candidate = {...record, unexpected: true};
  expect(validateFields({fieldRefs: {}}, ["unexpected"], candidate, fail)).toEqual({ok: true, value: record});
});

test("dispatches JSON validation for each runtime class and rejects unknown classes", () => {
  const jd = definition();
  expect(assertJD(jd, RuneClass.RUNESET)).toBe(true);
  expect(assertJD(jd.runes[0], RuneClass.RUNE)).toBe(true);
  expect(assertJD(jd.fields[0], RuneClass.FIELD)).toBe(true);
  expect(assertJD(record, RuneClass.DATA)).toBe(true);
  expect(() => assertJD({}, "unknown")).toThrow("definition.class.unknown");
  expect(() => assertClassInst({}, RuneClass.DATA, true)).toThrow("instance.class");
});

test("structural scopes restore previous grants on revocation and exceptions", () => {
  const node = {}, limits = {maxDepth: 3};
  const attach = () => assertStructuralGrant(node, "allowAttach", "attach");
  expect(attach).toThrow("authority.grant.missing");
  const release = grantStructuralAuthority(node);
  runWithStructuralAuthority(() => {
    expect(attach).not.toThrow();
    expect(() => runWithStructuralAuthority(() => {
      expect(currentAuthorityLimits()).toBe(limits);
      grantCurrentScope(node, {allowAttach: false});
      expect(attach).toThrow("authority.revoked");
      revokeStructuralAuthority(node);
      expect(attach).not.toThrow();
      grantCurrentScope(node, {allowAttach: false});
      throw new Error("abort inner scope");
    })).toThrow("abort inner scope");
    expect(attach).not.toThrow();
    release();
    expect(attach).toThrow("authority.grant.explicit");
  }, limits);
  expect(currentAuthorityLimits()).toBeUndefined();
});

test("checks RTJ definition envelopes and optional properties", () => {
  expect(() => assertRTJField({type: "str"})).toThrow("field.shape");
  expect(() => assertRTJField({name: "title", type: "str", required: 1})).toThrow("field.required.type");
  expect(() => assertRTJRune({id: 1})).toThrow("rune.shape");
  expect(() => assertRTJRune({name: "entry", rule: "unknown"})).toThrow(/definition\.keys\.unknown/i);
  expect(() => assertRTJRuneSet({})).toThrow("runeset.shape");
  expect(() => assertRTJRuneSet({...definition(), $id: "wrong"})).toThrow(/schema\.id/);
  expect(() => assertRTJRuneSet({...definition(), runes: {}})).toThrow("runeset.sections.array");
});

test.each([
  ["public", typedRuneSet, true], ["stored", typedStoredRuneSet, false],
])("%s typed RuneSet validates and freezes a detached definition", (_, make, keepsSchema) => {
  const jd = definition(), input = { ...jd, $id: RUNE_SET_SCHEMA};
  const typed = make(input);
  expect(typed).toEqual(keepsSchema ? new RuneSet(input).toRTJ() : input);
  expect(typed.fields[0]).not.toBe(input.fields[0]);
  expect(Object.isFrozen(typed.runes[0].fields)).toBe(true);
  expect(() => make({...input, $id: "wrong"})).toThrow();
  expect(() => make({...input, fields: [{...input.fields[0], type: "unknown"}]})).toThrow();
});

test("draft propagates failed changes and rejects collection paths for single-node operations", () => {
  const tree = new RuneTree({ rtInfo: createInfoJD("coverage.rtj"), runeSet: definition(), data: [record]});
  const draft = new RuneTreeDraft(tree);
  for (const action of [
    () => draft.addData("/", record), () => draft.remove("/missing"), () => draft.get("/missing"),
    () => draft.move("/missing", "/entry/missing"), () => draft.move("/missing", "/missing"),
    () => draft.rename("/missing", "new_entry"), () => draft.update("/missing", {}),
    () => draft.set("/missing", "title", "new"), () => draft.update("/", {}),
    () => draft.set("/", "title", "new"), () => draft.get("/"),
    () => draft.update("/entry", {title: 42}), () => draft.set("/entry", "title", 42),
  ]) {
    expect(action).toThrow(RuneTreeError);
  }
  expect(draft.get("/entry").getKey("title")).toMatchObject({ok: true, value: "Original"});
  draft[closeDraft]();
  expect(() => draft.get("/entry")).toThrow("draft.ended");
});

const fail = (code, message, operation, cause) => new RuneTreeError(code, message, {cause, context: {operation}});

test("field snapshots reject non-plain patches and preserve snapshot errors", () => {
  expect(snapshotBatch(new Date(), "updateKeys", fail).error.code).toBe(RuneTreeErrorCode.INVALID_JD);
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  expect(snapshotBatch(revoked.proxy, "updateKeys", fail).error.code).toBe(RuneTreeErrorCode.JSON_CONVERSION);
});

test.each([
  ["input throws", () => { throw new Error("input"); }, () => true, RuneTreeErrorCode.OPERATION_FAILED],
  ["input produces non-JSON", () => Infinity, () => true, RuneTreeErrorCode.INVALID_JD],
  ["validator throws", () => [], () => { throw new Error("validation"); }, RuneTreeErrorCode.OPERATION_FAILED],
  ["validator corrupts its copy", () => [], value => { value.push(Infinity); return true; }, RuneTreeErrorCode.INVALID_JD],
])("batch field validation rejects %s without replacing the submitted value", (_, input, isValue, code) => {
  const rune = {fieldRefs: {title: {type: "str", validator: {input, isValue}}}};
  const candidate = {...record};
  expect(validateFields(rune, ["title"], candidate, fail).error.code).toBe(code);
  expect(candidate).toEqual(record);
});
