// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Public-API RuneSet schemas for the Typical Workload Profile (T1–T4).
// Accepts an imported `runetree` namespace so Node, Vitest, and browser harnesses share one definition.

export function createSettingsRuneSet(api) {
  return api.defineRuneSet("appSettingsRunes", [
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
}

export function createWorkspaceRuneSet(api) {
  return api.defineRuneSet("projectWorkspaceRunes", [
    {
      workspace: {
        rule: "req_single",
        branches: ["folder"],
        fields: {
          title: {type: "str", minLength: 1, maxLength: 80},
          workspaceId: "uuid",
          createdOn: "date",
          updatedAt: "timestamp-ms",
        },
      },
    },
    {
      folder: {
        parents: ["workspace", "folder"],
        branches: ["folder", "taskList"],
        fields: {
          name: {type: "str", minLength: 1, maxLength: 64},
          archived: "bool",
        },
      },
    },
    {
      taskList: {
        rule: "req_list",
        parents: ["folder"],
        branches: ["task"],
        fields: {
          listTitle: {type: "str", minLength: 1, maxLength: 64},
          wipLimit: {type: "uint32", minimum: 1, maximum: 200, required: false},
        },
      },
    },
    {
      task: {
        parents: ["taskList"],
        fields: {
          summary: {type: "str", minLength: 1, maxLength: 120},
          done: "bool",
          priority: {type: "enum-int", enum: [1, 2, 3, 4]},
          dueDate: {type: "date", required: false},
          estimateHours: {type: "numb", minimum: 0, maximum: 200, multipleOf: 0.5, required: false},
          tags: {
            type: "ary-str",
            uniqueItems: true,
            enum: ["bug", "feature", "docs", "perf", "ui", "security"],
            required: false,
          },
        },
      },
    },
  ]);
}

export function createSceneGraphRuneSet(api) {
  return api.defineRuneSet("sceneGraphRunes", [
    {
      spatialNode: {
        fields: {
          position: "vec3",
          visible: "bool",
        },
      },
    },
    {
      scene: {
        rule: "req_single",
        branches: ["material", "renderLayer"],
        fields: {
          title: {type: "str", minLength: 1, maxLength: 80},
          ambientColor: "vec4",
          gravity: "vec3",
          active: "bool",
        },
      },
    },
    {
      material: {
        parents: ["scene"],
        fields: {
          label: {type: "str", minLength: 1, maxLength: 64},
          albedo: "vec4",
          uvScale: "vec2",
          roughness: {type: "numb", minimum: 0, maximum: 1},
          flags: {type: "obj-bool", maxProperties: 16, required: false},
        },
      },
    },
    {
      renderLayer: {
        rule: "list",
        parents: ["scene"],
        branches: ["group"],
        fields: {
          layerName: {type: "str", minLength: 1, maxLength: 64},
          zOrder: {type: "int32", minimum: 0, maximum: 100},
          layerVisible: "bool",
        },
      },
    },
    {
      group: {
        extends: ["spatialNode"],
        parents: ["renderLayer"],
        branches: ["mesh", "light"],
        fields: {
          groupLabel: {type: "str", minLength: 1, maxLength: 64},
          rotation: "vec3",
          scale: "vec3",
        },
      },
    },
    {
      mesh: {
        extends: ["spatialNode"],
        parents: ["group"],
        fields: {
          bounds: "vec3",
          uvOffset: "vec2",
          lodCount: {type: "uint32", minimum: 1, maximum: 8},
          meshTags: {
            type: "ary-str",
            uniqueItems: true,
            enum: ["hero", "static", "shadow", "fx", "collision"],
            required: false,
          },
          meshHash: {type: "hex", required: false},
        },
      },
    },
    {
      light: {
        extends: ["spatialNode"],
        parents: ["group"],
        fields: {
          color: "vec4",
          intensity: {type: "numb", minimum: 0, maximum: 100},
          kind: {type: "enum-int", enum: [0, 1, 2]},
        },
      },
    },
  ]);
}
