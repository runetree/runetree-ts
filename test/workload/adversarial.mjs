// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Deterministic failure-path & adversarial upload fixtures for the Typical Workload Profile.

import {buildSettingsWorkload, buildWorkspaceWorkload} from "./generators.mjs";
import {canonicalRuneSet} from "./schemas.mjs";

export function buildAdversarialCases(api) {
  const t1 = buildSettingsWorkload(api);
  const t2 = buildWorkspaceWorkload(api);

  // 1. Duplicate JSON key (top-level & embedded inside realistic 500-record payload)
  const dupTopBytes = new TextEncoder().encode('{"data":[],"data":[]}');
  const dupNestedText = t2.json.replace('"done":false', '"done":false,"done":true');
  const dupNestedBytes = new TextEncoder().encode(dupNestedText);

  // 2. Oversized payload exceeding configured maxBytes (100 KiB payload against 64 KiB cap)
  const oversizedBytes = t2.bytes; // > 64 KiB

  // 3. Nesting-depth bomb exceeding pre-parse bracket depth limit (2 * maxDepth + 9)
  const depth = 160;
  const depthBombBytes = new TextEncoder().encode("[".repeat(depth) + "0" + "]".repeat(depth));

  // 4. Schema mismatch under `expect` (evolved settings RuneSet adds a field)
  const evolvedSettings = canonicalRuneSet(api, "appSettingsRunes", [
    {id: 2, key: "active", type: "bool", required: true},
    {id: 3, key: "appName", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
    {id: 4, key: "displayName", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
    {id: 5, key: "enabled", type: "bool", required: true},
    {id: 6, key: "experimentalFlag", type: "bool"},
    {id: 7, key: "label", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
    {id: 8, key: "locale", type: "str", required: true, constraint: {minLength: 2, maxLength: 16}},
    {id: 9, key: "params", type: "obj-str", constraint: {maxProperties: 16}},
    {id: 10, key: "priority", type: "int32", required: true, constraint: {minimum: 0, maximum: 100}},
    {id: 11, key: "profileId", type: "uuid", required: true, constraint: {minLength: 1, maxLength: 64}},
    {id: 12, key: "sectionTags", type: "ary-str", constraint: {enum: ["core", "editor", "theme", "sync", "a11y", "perf"], maxItems: 64, uniqueItems: true}},
    {id: 13, key: "shortcuts", type: "obj-str", constraint: {maxProperties: 32}},
    {id: 14, key: "telemetry", type: "bool", required: true},
    {id: 15, key: "themeMode", type: "enum-int", required: true, constraint: {enum: [0, 1, 2]}},
    {id: 16, key: "title", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
    {id: 17, key: "uiScale", type: "numb", required: true, constraint: {minimum: 0.5, maximum: 2, multipleOf: 0.25}},
    {id: 18, key: "updatedOn", type: "date", required: true, constraint: {minLength: 1, maxLength: 64}}
  ], [
    {id: 1, name: "preset", parentIds: [3], fields: [2, 7, 9, 10], minCount: 1},
    {id: 2, name: "profile", parentIds: [4], fields: [4, 11, 14, 18], maxCount: 1},
    {id: 3, name: "section", parentIds: [4], fields: [5, 12, 16], childIds: [1], childKeys: "indexed"},
    {id: 4, name: "settings", fields: [3, 6, 8, 13, 15, 17], childIds: [2, 3], minCount: 1, maxCount: 1}
  ]);

  return [
    {
      id: "ADV-1a",
      name: "Duplicate JSON key (top-level)",
      expectedCode: "duplicate_key",
      bytes: dupTopBytes,
      run: () => api.tryParsePortableRuneTree(dupTopBytes),
    },
    {
      id: "ADV-1b",
      name: "Duplicate JSON key (nested in 500-record doc)",
      expectedCode: "duplicate_key",
      bytes: dupNestedBytes,
      run: () => api.tryParsePortableRuneTree(dupNestedBytes),
    },
    {
      id: "ADV-2",
      name: "Oversized upload (64 KiB maxBytes cap)",
      expectedCode: "processing_limit",
      bytes: oversizedBytes,
      run: () => api.tryParsePortableRuneTree(oversizedBytes, {maxBytes: 64 * 1024}),
    },
    {
      id: "ADV-3",
      name: "Nesting-depth bomb (160 levels, pre-parse scan)",
      expectedCode: "processing_limit",
      bytes: depthBombBytes,
      run: () => api.tryParsePortableRuneTree(depthBombBytes),
    },
    {
      id: "ADV-4",
      name: "Expected RuneSet mismatch (T1 vs evolved schema)",
      expectedCode: "runeset_mismatch",
      bytes: t1.bytes,
      run: () => api.tryParsePortableRuneTree(t1.bytes, {expect: evolvedSettings.toRTJ()}),
    },
  ];
}
