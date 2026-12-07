// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {STORAGE_SNAPSHOT} from "../../src/core/internal.ts";
import {readFileSync} from "node:fs";
import Ajv from "ajv";
import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {RuneTree} from "../../src/internal.ts";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import documentSchema from "../../src/schema/runetree-schema.json";

// The complete document from specification section 15.1, kept as a standalone .rtj fixture.
const fixture = name => JSON.parse(readFileSync(new URL(`./${name}`, import.meta.url), "utf8")),
  minimal = fixture("minimal-document.fixture.json"),
  ajv = new Ajv({allErrors: true, logger: false, coerceTypes: false, useDefaults: false, removeAdditional: false});
ajv.addSchema(descriptionSchema);
const descriptionValid = ajv.getSchema(descriptionSchema.$id), documentValid = ajv.compile(documentSchema),
  loadTime = Date.UTC(2030, 0, 1);

const complete = () => fixture("spec-complete-document.fixture.rtj"),
  opportunity = input => input.data[0].branches.find(child => child.stave === "team_subscription");

beforeEach(() => {  vi.setSystemTime(new Date(loadTime)); });

test("the complete example validates, preserves its values and metadata, and reloads unchanged", () => {
  const input = complete(), before = structuredClone(input);
  expect(documentValid(input), ajv.errorsText(documentValid.errors)).toBe(true);
  expect(descriptionValid(input.runeSet), ajv.errorsText(descriptionValid.errors)).toBe(true);
  const doc = new RuneTree(input), normalized = doc[STORAGE_SNAPSHOT]();
  expect(input).toEqual(before);
  expect(normalized.data).toEqual(input.data);
  expect(normalized.rtInfo).toEqual(input.rtInfo);
  expect(normalized.runeSet).toEqual({version: 1, ...input.runeSet});
  expect(normalized.lang).toBe("en"); // An omitted document language loads as "en" and is always exported.
  expect(doc.runeSet.getRune(1).parentIds).toEqual([0]);
  expect(doc.runeSet.getRune(2).minCount).toBe(1);
  expect(doc.runeSet.getField(11).constraint).toEqual({maxLength: 10});
  expect(documentValid(normalized), ajv.errorsText(documentValid.errors)).toBe(true);

  vi.setSystemTime(new Date(Date.UTC(2031, 0, 1)));
  expect(new RuneTree(JSON.parse(JSON.stringify(normalized)))[STORAGE_SNAPSHOT]()).toEqual(normalized);
});

// Each change listed under the example's "Points to note" passes the representation schemas but not SDJ validation.
test.each([
  ["removing companyName", input => { delete input.data[0].companyName; }],
  ["accountStatus outside its enum", input => { input.data[0].accountStatus = "Partner"; }],
  ["an account without contacts", input => {
    input.data[0].branches = input.data[0].branches.filter(child => child.rune !== 2); }],
  ["a fractional amount subject to multipleOf 1", input => { opportunity(input).amount = 0.001; }],
  ["an expectedClose exceeding its string length", input => { opportunity(input).expectedClose = "a".repeat(11); }],
  ["a duplicate sibling key", input => { input.data[0].branches[1].stave = "avery"; }],
  ["a null optional field", input => { input.data[0].branches[1].phone = null; }]
])("the example rejects %s", (_label, mutate) => {
  const input = complete();
  mutate(input);
  expect(documentValid(input)).toBe(true); // Representation does not apply Item rules to records.
  expect(() => new RuneTree(input)).toThrow();
});

test("removing the opportunity metadata generates it once because the Entity sets dataInfo", () => {
  const input = complete(), supplied = opportunity(input).rtInfo;
  delete opportunity(input).rtInfo;
  const generated = opportunity(new RuneTree(input)[STORAGE_SNAPSHOT]()).rtInfo;
  expect(generated.name).toBe("team_subscription");
  expect(generated.uniqId).not.toBe(supplied.uniqId);
  expect(generated.created).toBe(loadTime);
  expect(generated.modified).toBe(loadTime);
});


test("a fixed enum Item uses only declared built-in choices", () => {
  const item = {id: 4, key: "product_code", type: "str", constraint: {enum: ["PC00001", "PC00002"]}};
  const description = { $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json", ...minimal.runeSet, fields: [item], runes: []};
  expect(descriptionValid(description)).toBe(true);
  expect(item.type).toBe("str");
  expect(item.constraint.enum).toEqual(["PC00001", "PC00002"]);
});
