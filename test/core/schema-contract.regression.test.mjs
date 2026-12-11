// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test} from "vitest";
import descriptionSchema from "../../src/schema/rune-set-schema.json";
import schema from "../../src/schema/runetree-schema.json";

// Focused checks on JSON Schema keyword placement; not a complete schema validator.
test.each(["extendIds", "parentIds", "childIds", "fields"])(
  "%s uniqueness is enforced at the array level", key => {
    const definition = descriptionSchema.definitions.rune.properties[key];
    expect(definition.uniqueItems).toBe(true);
    expect(definition.items).not.toHaveProperty("uniqueItems");
  }
);

test("node metadata applies the info schema to the object itself", () => {
  const definition = schema.definitions.runeData.properties.rtInfo;
  expect(definition.$ref).toBe("#/definitions/recordInfo");
  expect(definition).not.toHaveProperty("items");
});
