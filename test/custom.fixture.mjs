// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {RuneTree} from "../src/internal.ts";
import fixture from "./json/rtj/test-file-a.json";

export function customDocument(type = "obj-str") {

  const input = structuredClone(fixture);
  input.runeSet.fields.push({id: 4, key: "custom_value", type});
  for (const entity of input.runeSet.runes) entity.fields.push(4);
  return new RuneTree(input);
}
