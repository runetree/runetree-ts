// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Public-API RuneSet schemas for the Typical Workload Profile (T1–T4).
// Accepts an imported `runetree` namespace so Node, Vitest, and browser harnesses share one definition.

/** A finalized RuneSet from canonical RTJ v1 parts, built through the public API under test. */
export function canonicalRuneSet(api, name, fields, runes) {
  return api.tryCreateRuneSet({$id: api.RUNE_SET_SCHEMA, rtInfo: api.createInfoJD(name), fields, runes}).unwrap();
}

export function createSettingsRuneSet(api) {
  return canonicalRuneSet(api, "appSettingsRunes", [
    {id: 2, key: "active", type: "bool", required: true},
    {id: 3, key: "appName", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
    {id: 4, key: "displayName", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
    {id: 5, key: "enabled", type: "bool", required: true},
    {id: 6, key: "label", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
    {id: 7, key: "locale", type: "str", required: true, constraint: {minLength: 2, maxLength: 16}},
    {id: 8, key: "params", type: "obj-str", constraint: {maxProperties: 16}},
    {id: 9, key: "priority", type: "int32", required: true, constraint: {minimum: 0, maximum: 100}},
    {id: 10, key: "profileId", type: "uuid", required: true, constraint: {minLength: 1, maxLength: 64}},
    {id: 11, key: "sectionTags", type: "ary-str", constraint: {enum: ["core", "editor", "theme", "sync", "a11y", "perf"], maxItems: 64, uniqueItems: true}},
    {id: 12, key: "shortcuts", type: "obj-str", constraint: {maxProperties: 32}},
    {id: 13, key: "telemetry", type: "bool", required: true},
    {id: 14, key: "themeMode", type: "enum-int", required: true, constraint: {enum: [0, 1, 2]}},
    {id: 15, key: "title", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
    {id: 16, key: "uiScale", type: "numb", required: true, constraint: {minimum: 0.5, maximum: 2, multipleOf: 0.25}},
    {id: 17, key: "updatedOn", type: "date", required: true, constraint: {minLength: 1, maxLength: 64}}
  ], [
    {id: 1, name: "preset", parentIds: [3], fields: [2, 6, 8, 9], minCount: 1},
    {id: 2, name: "profile", parentIds: [4], fields: [4, 10, 13, 17], maxCount: 1},
    {id: 3, name: "section", parentIds: [4], fields: [5, 11, 15], childIds: [1], childKeys: "indexed"},
    {id: 4, name: "settings", fields: [3, 7, 12, 14, 16], childIds: [2, 3], minCount: 1, maxCount: 1}
  ]);
}

export function createWorkspaceRuneSet(api) {
  return canonicalRuneSet(api, "projectWorkspaceRunes", [
    {id: 2, key: "archived", type: "bool", required: true},
    {id: 3, key: "createdOn", type: "date", required: true, constraint: {minLength: 1, maxLength: 64}},
    {id: 4, key: "done", type: "bool", required: true},
    {id: 5, key: "dueDate", type: "date", constraint: {minLength: 1, maxLength: 64}},
    {id: 6, key: "estimateHours", type: "numb", constraint: {minimum: 0, maximum: 200, multipleOf: 0.5}},
    {id: 7, key: "listTitle", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
    {id: 8, key: "name", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
    {id: 9, key: "priority", type: "enum-int", required: true, constraint: {enum: [1, 2, 3, 4]}},
    {id: 10, key: "summary", type: "str", required: true, constraint: {minLength: 1, maxLength: 120}},
    {id: 11, key: "tags", type: "ary-str", constraint: {enum: ["bug", "feature", "docs", "perf", "ui", "security"], maxItems: 64, uniqueItems: true}},
    {id: 12, key: "title", type: "str", required: true, constraint: {minLength: 1, maxLength: 80}},
    {id: 13, key: "updatedAt", type: "timestamp-ms", required: true},
    {id: 14, key: "wipLimit", type: "uint32", constraint: {minimum: 1, maximum: 200}},
    {id: 15, key: "workspaceId", type: "uuid", required: true, constraint: {minLength: 1, maxLength: 64}}
  ], [
    {id: 1, name: "folder", parentIds: [1, 4], fields: [2, 8], childIds: [1, 3]},
    {id: 2, name: "task", parentIds: [3], fields: [4, 5, 6, 9, 10, 11]},
    {id: 3, name: "taskList", parentIds: [1], fields: [7, 14], childIds: [2], minCount: 1, childKeys: "indexed"},
    {id: 4, name: "workspace", fields: [3, 12, 13, 15], childIds: [1], minCount: 1, maxCount: 1}
  ]);
}

export function createSceneGraphRuneSet(api) {
  return canonicalRuneSet(api, "sceneGraphRunes", [
    {id: 2, key: "active", type: "bool", required: true},
    {id: 3, key: "albedo", type: "vec4", required: true},
    {id: 4, key: "ambientColor", type: "vec4", required: true},
    {id: 5, key: "bounds", type: "vec3", required: true},
    {id: 6, key: "color", type: "vec4", required: true},
    {id: 7, key: "flags", type: "obj-bool", constraint: {maxProperties: 16}},
    {id: 8, key: "gravity", type: "vec3", required: true},
    {id: 9, key: "groupLabel", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
    {id: 10, key: "intensity", type: "numb", required: true, constraint: {minimum: 0, maximum: 100}},
    {id: 11, key: "kind", type: "enum-int", required: true, constraint: {enum: [0, 1, 2]}},
    {id: 12, key: "label", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
    {id: 13, key: "layerName", type: "str", required: true, constraint: {minLength: 1, maxLength: 64}},
    {id: 14, key: "layerVisible", type: "bool", required: true},
    {id: 15, key: "lodCount", type: "uint32", required: true, constraint: {minimum: 1, maximum: 8}},
    {id: 16, key: "meshHash", type: "hex", constraint: {minLength: 1, maxLength: 64}},
    {id: 17, key: "meshTags", type: "ary-str", constraint: {enum: ["hero", "static", "shadow", "fx", "collision"], maxItems: 64, uniqueItems: true}},
    {id: 18, key: "position", type: "vec3", required: true},
    {id: 19, key: "rotation", type: "vec3", required: true},
    {id: 20, key: "roughness", type: "numb", required: true, constraint: {minimum: 0, maximum: 1}},
    {id: 21, key: "scale", type: "vec3", required: true},
    {id: 22, key: "title", type: "str", required: true, constraint: {minLength: 1, maxLength: 80}},
    {id: 23, key: "uvOffset", type: "vec2", required: true},
    {id: 24, key: "uvScale", type: "vec2", required: true},
    {id: 25, key: "visible", type: "bool", required: true},
    {id: 26, key: "zOrder", type: "int32", required: true, constraint: {minimum: 0, maximum: 100}}
  ], [
    {id: 1, name: "group", parentIds: [5], fields: [9, 19, 21], extendIds: [7], childIds: [2, 4]},
    {id: 2, name: "light", parentIds: [1], fields: [6, 10, 11], extendIds: [7]},
    {id: 3, name: "material", parentIds: [6], fields: [3, 7, 12, 20, 24]},
    {id: 4, name: "mesh", parentIds: [1], fields: [5, 15, 16, 17, 23], extendIds: [7]},
    {id: 5, name: "renderLayer", parentIds: [6], fields: [13, 14, 26], childIds: [1], childKeys: "indexed"},
    {id: 6, name: "scene", fields: [2, 4, 8, 22], childIds: [3, 5], minCount: 1, maxCount: 1},
    {id: 7, name: "spatialNode", fields: [18, 25]}
  ]);
}
