// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {expect, test} from "vitest";
import {tryParsePortableRuneTree} from "../../src/index.ts";
import {tryParsePortableRuneTree as tryParsePortableStoredRuneTree} from "../../src/internal.ts";

const root = new URL("../fixtures/numeric-bom/", import.meta.url);
const cases = JSON.parse(readFileSync(new URL("cases.json", root), "utf8")).map((fixture) =>
  // TypeScript has adopted the unified scale-to-integer multipleOf policy, which permits positive fractional divisors.
  fixture.id === "multiple-fractional-divisor" ? {...fixture, expected: "accept", storedValue: 1} : fixture);

test.each(cases)("$id through public byte and text readers", ({path, sha256, expected, storedValue}) => {
  const bytes = readFileSync(new URL(path, root));
  expect(createHash("sha256").update(bytes).digest("hex")).toBe(sha256);

  for (const read of [tryParsePortableRuneTree, tryParsePortableStoredRuneTree]) {
    for (const input of [bytes, new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(bytes)]) {
      const result = read(input);
      expect(result.ok).toBe(expected === "accept");
      if (result.ok) {
        const output = new TextEncoder().encode(JSON.stringify(result.value.toRTJ()));
        expect(output[0]).toBe(0x7b);
        const reloaded = read(output);
        expect(reloaded.ok).toBe(true);
        expect(reloaded.value.toRTJ().data[0].value).toBe(storedValue);
      }
    }
  }
});
