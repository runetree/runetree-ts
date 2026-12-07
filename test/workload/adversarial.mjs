// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Deterministic failure-path & adversarial upload fixtures for the Typical Workload Profile.

import {buildSettingsWorkload, buildWorkspaceWorkload} from "./generators.mjs";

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
  const evolvedSettings = api.defineRuneSet("appSettingsRunes", [
    {
      settings: {
        rule: "req_single",
        branches: ["profile", "section"],
        fields: {
          appName: {type: "str", minLength: 1, maxLength: 64},
          themeMode: {type: "enum-int", enum: [0, 1, 2]},
          uiScale: {type: "numb", minimum: 0.5, maximum: 2.0, multipleOf: 0.25},
          locale: {type: "str", minLength: 2, maxLength: 16},
          shortcuts: {type: "obj-str", maxProperties: 32, required: false},
          experimentalFlag: {type: "bool", required: false},
        },
      },
    },
    {
      profile: {
        rule: "single",
        parents: ["settings"],
        fields: {
          displayName: {type: "str", minLength: 1, maxLength: 64},
          profileId: "uuid",
          updatedOn: "date",
          telemetry: "bool",
        },
      },
    },
    {
      section: {
        rule: "list",
        parents: ["settings"],
        branches: ["preset"],
        fields: {
          title: {type: "str", minLength: 1, maxLength: 64},
          enabled: "bool",
          sectionTags: {
            type: "ary-str",
            uniqueItems: true,
            enum: ["core", "editor", "theme", "sync", "a11y", "perf"],
            required: false,
          },
        },
      },
    },
    {
      preset: {
        rule: "req",
        parents: ["section"],
        fields: {
          label: {type: "str", minLength: 1, maxLength: 64},
          active: "bool",
          priority: {type: "int32", minimum: 0, maximum: 100},
          params: {type: "obj-str", maxProperties: 16, required: false},
        },
      },
    },
  ]);

  return [
    {
      id: "ADV-1a",
      name: "Duplicate JSON key (top-level)",
      expectedCode: "json_conversion",
      bytes: dupTopBytes,
      run: () => api.tryParsePortableRuneTree(dupTopBytes),
    },
    {
      id: "ADV-1b",
      name: "Duplicate JSON key (nested in 500-record doc)",
      expectedCode: "json_conversion",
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
