// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Shared local JavaScript regression inputs; not a language-neutral corpus or manifest.
export const numbers = [
  ["1.0", undefined, 1, true], ["1e0", {const: 1}, 1, true],
  ["9007199254740993", {const: 9007199254740992}, 9007199254740992, true],
  ["1e-4000", {const: 0}, 0, true], ["-1e-4000", {const: 0}, -0, true],
  ["1.00000000000000001", {multipleOf: 1}, 1, true],
  // The unified scale-to-integer multipleOf policy uses zero fractional digits for scientific notation and rounds this value to zero.
  ["5e-324", {multipleOf: 1}, Number.MIN_VALUE, true],
  ["1.0000000000000002", {maximum: 1}, 1.0000000000000002, false],
  ["1", {minimum: 1, maximum: 1}, 1, true],
  ["1", {exclusiveMinimum: 1}, 1, false], ["1", {exclusiveMaximum: 1}, 1, false]
];
export const strings = [["\u{1f600}", 1], ["e\u0301", 2], ["\u00e9", 1]];
// Unpaired surrogates are not Unicode scalar values (I-JSON); storage rejects them.
export const illFormedStrings = ["\ud800", "\udc00", "a\ud800b", "\udc00\ud800"];

// Valid Unicode-mode syntax outside the linear-time portable dialect: rejected as definitions.


