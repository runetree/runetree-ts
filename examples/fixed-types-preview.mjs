// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

const uint32Max = 0xffffffff;

export const fixedTypeExamples = [
  {
    key: "position",
    preview: {type: "vec3"},
    current: {type: "ary-num", constraint: {minItems: 3, maxItems: 3}},
    valid: [[12.25, -0, 3], [-2, 0.125, 7], [0, -6, 14], [8, 0.5, -2]],
    // eslint-disable-next-line no-sparse-arrays -- Exercise rejection of a missing vector component.
    invalid: [[1, 2], [1, 2, 3, 4], [1, 2, Infinity], [1, , 3]]
  },
  {
    key: "rotation",
    preview: {type: "vec4"},
    current: {type: "ary-num", constraint: {minItems: 4, maxItems: 4}},
    valid: [[0, -0, 0, 1], [0, 0.6, 0, 0.8], [0, 1, 0, 0], [0, 0, 2, 2]],
    // eslint-disable-next-line no-sparse-arrays -- Exercise rejection of a missing vector component.
    invalid: [[1, 2, 3], [1, 2, 3, 4, 5], [1, 2, 3, NaN], [1, 2, , 4]]
  },
  {
    key: "generation",
    preview: {type: "uint32", constraint: {minimum: 1}},
    current: {type: "numb", constraint: {minimum: 1, maximum: uint32Max, multipleOf: 1}},
    valid: [1, 2, 128, uint32Max],
    invalid: [-0, -1, 2.5, uint32Max + 1]
  },
  {
    key: "combat_count",
    preview: {type: "safe-int", constraint: {minimum: 0}},
    current: {type: "numb", constraint: {minimum: 0, maximum: Number.MAX_SAFE_INTEGER, multipleOf: 1}},
    valid: [-0, 2, uint32Max + 1, Number.MAX_SAFE_INTEGER],
    invalid: [-1, 0.25, Number.MAX_SAFE_INTEGER + 1, Infinity]
  },
  {
    key: "kind",
    preview: {type: "enum-int", constraint: {enum: [0, 1, 2, 3]}},
    current: {type: "numb", constraint: {minimum: 0, maximum: 3, multipleOf: 1}},
    numericEnum: {type: "numb", constraint: {enum: [0, 1, 2, 3]}},
    valid: [-0, 1, 2, 3],
    invalid: [-1, 0.5, 4, "2"]
  },
  {
    key: "event_code",
    preview: {type: "enum-int", constraint: {enum: [1, 5, 9]}},
    current: {type: "numb", constraint: {enum: [1, 5, 9]}},
    valid: [1, 5, 9, 5],
    invalid: [0, 2, 5.5, "9"]
  }
];

/** Use distinct Description identities for the preview and comparison. */
export function fixedTypeDescription(createInfoJD, variant) {
  const items = fixedTypeExamples.map((example, index) => {
    return {
      id: index + 2,
      key: example.key,
      required: example.key !== "event_code",
      ...(example[variant] ?? example.current)
    };
  });
  return {$id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
    rtInfo: createInfoJD(`arena_fixed_${variant}`),
    fields: items,
    runes: [{id: 1, name: "arena_sample", fields: items.map((item) => item.id)}]
  };
}
