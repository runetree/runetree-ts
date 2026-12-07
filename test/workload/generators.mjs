// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Deterministic public-API workload fixture generators (T1–T4) for Node, Vitest, and Browser.

import {createSettingsRuneSet, createWorkspaceRuneSet, createSceneGraphRuneSet} from "./schemas.mjs";

const FIXED_TS = 1793491200000; // 2026-11-01T00:00:00.000Z
const FIXED_UUID = "11111111-1111-4111-8111-111111111111";

function deterministicInfo(name, suffix = 1) {
  const hex = suffix.toString(16).padStart(12, "0").slice(-12);
  return {
    name,
    uniqId: `11111111-1111-4111-8111-${hex}`,
    created: FIXED_TS,
    modified: FIXED_TS,
  };
}

function runeIdMap(runeSetJD) {
  return new Map(runeSetJD.runes.map((r) => [r.name, r.id]));
}

function countTree(records, level = 1) {
  let nodes = 0;
  let maxDepth = 0;
  for (const r of records) {
    nodes += 1;
    if (level > maxDepth) maxDepth = level;
    if (Array.isArray(r.branches) && r.branches.length > 0) {
      const sub = countTree(r.branches, level + 1);
      nodes += sub.nodes;
      if (sub.maxDepth > maxDepth) maxDepth = sub.maxDepth;
    }
  }
  return {nodes, maxDepth};
}

function instantiateAndSerialize(api, runeSet, docName, data, infoSuffix) {
  const runeSetJD = {...runeSet.toRTJ(), rtInfo: deterministicInfo(`${runeSet.toRTJ().rtInfo.name}`, infoSuffix + 100)};
  const envelope = {
    $id: api.RUNETREE_SCHEMA[0],
    rtInfo: deterministicInfo(docName, infoSuffix),
    runeSet: runeSetJD,
    data: [],
  };
  const schema = api.tryLoadSchemaDocument(envelope);
  if (!schema.ok) {
    throw schema.error;
  }
  const treeRes = api.tryInstantiateDataDocument(schema.value, data);
  if (!treeRes.ok) {
    throw treeRes.error;
  }
  const rtj = treeRes.value.toRTJ();
  const json = JSON.stringify(rtj);
  const bytes = new TextEncoder().encode(json);
  const stats = countTree(rtj.data);
  return {
    runeSet,
    expectedRuneSetJD: runeSetJD,
    rtj,
    json,
    bytes,
    records: stats.nodes,
    depth: stats.maxDepth,
    utf8Bytes: bytes.byteLength,
  };
}

export function buildSettingsWorkload(api, options = {}) {
  const {sections = 6, presetsPerSection = 7} = options;
  const runeSet = createSettingsRuneSet(api);
  const ids = runeIdMap(runeSet.toRTJ());
  const tagPool = ["core", "editor", "theme", "sync", "a11y", "perf"];

  const sectionBranches = [];
  for (let s = 0; s < sections; s++) {
    const presets = [];
    for (let p = 0; p < presetsPerSection; p++) {
      presets.push({
        rune: ids.get("preset"),
        stave: `rtIdx${p}`,
        label: `Preset ${s + 1}.${p + 1}`,
        active: p % 2 === 0,
        priority: (s * 10 + p) % 101,
        params: {mode: p % 2 === 0 ? "fast" : "accurate", slot: `s${s}p${p}`},
      });
    }
    sectionBranches.push({
      rune: ids.get("section"),
      stave: `section_${s}`,
      title: `Section ${s + 1}`,
      enabled: true,
      sectionTags: [tagPool[s % tagPool.length], tagPool[(s + 2) % tagPool.length]],
      branches: presets,
    });
  }

  const data = [
    {
      rune: ids.get("settings"),
      stave: "appConfig",
      appName: "RuneStudio Editor",
      themeMode: 1,
      uiScale: 1.0,
      locale: "en-US",
      shortcuts: {save: "Ctrl+S", undo: "Ctrl+Z", export: "Ctrl+Shift+E"},
      branches: [
        {
          rune: ids.get("profile"),
          stave: "activeUser",
          displayName: "Editor Maintainer",
          profileId: FIXED_UUID,
          updatedOn: "2026-11-01",
          telemetry: false,
        },
        ...sectionBranches,
      ],
    },
  ];

  const built = instantiateAndSerialize(api, runeSet, "appSettingsPreset.rtj", data, 1);
  return {
    id: "T1",
    name: "App settings (T1)",
    ...built,
    editTargetPath: "/appConfig/section_0/0",
    editField: "priority",
    validEditValues: [10, 20, 30, 40, 50],
    invalidEditValue: 999,
    parentPath: "/appConfig/section_0",
    moveSourcePath: "/appConfig/section_0/0",
    moveDestPath: "/appConfig/section_1",
    addPayload: (i) => ({
      rune: "preset",
      stave: `rtIdx${presetsPerSection}`,
      label: `Added Preset ${i}`,
      active: true,
      priority: 5,
    }),
    draftSteps: (draft, i) => {
      draft.set("/appConfig", "uiScale", i % 2 === 0 ? 1.25 : 1.0);
      draft.set("/appConfig/section_0/0", "active", i % 2 === 0);
    },
    badDraftSteps: (draft) => {
      draft.set("/appConfig", "uiScale", 1.5);
      draft.set("/appConfig", "uiScale", 1.3); // violates multipleOf: 0.25
    },
  };
}

export function buildWorkspaceWorkload(api, options = {}) {
  // Default: 1 workspace + 9 top folders + 18 sub folders (27 folders) + 27 taskLists + 445 tasks = 500 records
  const {topFolders = 9, subFoldersPerTop = 2, totalTasks = 445} = options;
  const runeSet = createWorkspaceRuneSet(api);
  const ids = runeIdMap(runeSet.toRTJ());
  const tagPool = ["bug", "feature", "docs", "perf", "ui", "security"];

  const folderCount = topFolders + topFolders * subFoldersPerTop;
  const baseTasksPerList = Math.floor(totalTasks / folderCount);
  let remainder = totalTasks % folderCount;
  let globalTaskNum = 0;

  const makeTaskList = (listStave, listLabel) => {
    const count = baseTasksPerList + (remainder-- > 0 ? 1 : 0);
    const tasks = [];
    for (let t = 0; t < count; t++) {
      globalTaskNum += 1;
      const day = String((globalTaskNum % 28) + 1).padStart(2, "0");
      tasks.push({
        rune: ids.get("task"),
        stave: `rtIdx${t}`,
        summary: `Task ${globalTaskNum}: implement module step`,
        done: globalTaskNum % 3 === 0,
        priority: (globalTaskNum % 4) + 1,
        dueDate: `2026-12-${day}`,
        estimateHours: (globalTaskNum % 16) * 0.5,
        tags: [tagPool[globalTaskNum % tagPool.length], tagPool[(globalTaskNum + 1) % tagPool.length]],
      });
    }
    return {
      rune: ids.get("taskList"),
      stave: listStave,
      listTitle: listLabel,
      wipLimit: 25,
      branches: tasks,
    };
  };

  const folderBranches = [];
  for (let f = 0; f < topFolders; f++) {
    const children = [makeTaskList(`list_${f}`, `Sprint List ${f + 1}`)];
    for (let sf = 0; sf < subFoldersPerTop; sf++) {
      children.push({
        rune: ids.get("folder"),
        stave: `sub_${f}_${sf}`,
        name: `Subfolder ${f + 1}.${sf + 1}`,
        archived: false,
        branches: [makeTaskList(`sublist_${f}_${sf}`, `Backlog ${f + 1}.${sf + 1}`)],
      });
    }
    folderBranches.push({
      rune: ids.get("folder"),
      stave: `folder_${f}`,
      name: `Area ${f + 1}`,
      archived: false,
      branches: children,
    });
  }

  const data = [
    {
      rune: ids.get("workspace"),
      stave: "mainWorkspace",
      title: "Frontend Editor Workspace",
      workspaceId: FIXED_UUID,
      createdOn: "2026-11-01",
      updatedAt: FIXED_TS,
      branches: folderBranches,
    },
  ];

  const built = instantiateAndSerialize(api, runeSet, "projectWorkspace500.rtj", data, 2);
  return {
    id: "T2",
    name: "Project workspace (T2)",
    ...built,
    editTargetPath: "/mainWorkspace/folder_0/list_0/0",
    editField: "estimateHours",
    validEditValues: [1.0, 2.5, 4.0, 6.5, 8.0],
    invalidEditValue: 1.3, // violates multipleOf: 0.5
    parentPath: "/mainWorkspace/folder_0/list_0",
    moveSourcePath: "/mainWorkspace/folder_0/list_0/0",
    moveDestPath: "/mainWorkspace/folder_1/list_1",
    addPayload: (i) => ({
      rune: "task",
      stave: `rtIdx${baseTasksPerList + 1}`,
      summary: `Transient task ${i}`,
      done: false,
      priority: 2,
    }),
    draftSteps: (draft, i) => {
      draft.set("/mainWorkspace/folder_0/list_0/0", "done", i % 2 === 0);
      draft.set("/mainWorkspace/folder_0/list_0/0", "priority", (i % 4) + 1);
    },
    badDraftSteps: (draft) => {
      draft.set("/mainWorkspace/folder_0/list_0/0", "done", true);
      draft.set("/mainWorkspace/folder_0/list_0/0", "dueDate", "2025-02-29"); // invalid leap day
    },
  };
}

export function buildSceneGraphWorkload(api, options = {}) {
  // Default T3: 1 scene + 39 materials + 10 layers + 150 groups (15/layer) + 1500 meshes (10/group) + 300 lights (2/group) = 2000 records
  const {
    id = "T3",
    name = "Live scene graph (T3)",
    docName = "sceneGraph2000.rtj",
    materials = 39,
    layers = 10,
    groupsPerLayer = 15,
    meshesPerGroup = 10,
    lightsPerGroup = 2,
    extraMeshes = 0,
    infoSuffix = 3,
  } = options;

  const runeSet = createSceneGraphRuneSet(api);
  const ids = runeIdMap(runeSet.toRTJ());
  const meshTagPool = ["hero", "static", "shadow", "fx", "collision"];

  const sceneBranches = [];
  for (let m = 0; m < materials; m++) {
    sceneBranches.push({
      rune: ids.get("material"),
      stave: `mat_${m}`,
      label: `Material ${m}`,
      albedo: [(m % 10) / 10, 0.5, 0.75, 1.0],
      uvScale: [1, 1],
      roughness: ((m % 9) + 1) / 10,
      flags: {doubleSided: m % 2 === 0, castShadow: true},
    });
  }

  let extraRemaining = extraMeshes;
  for (let l = 0; l < layers; l++) {
    const groups = [];
    for (let g = 0; g < groupsPerLayer; g++) {
      const groupChildren = [];
      const meshCount = meshesPerGroup + (extraRemaining > 0 ? Math.min(extraRemaining, 1) : 0);
      if (meshCount > meshesPerGroup) extraRemaining -= 1;

      for (let me = 0; me < meshCount; me++) {
        groupChildren.push({
          rune: ids.get("mesh"),
          stave: `mesh_${l}_${g}_${me}`,
          position: [me * 1.5, g * 0.5, l * 2.0],
          visible: true,
          bounds: [1.0, 1.0, 1.0],
          uvOffset: [0.0, 0.0],
          lodCount: (me % 4) + 1,
          meshTags: [meshTagPool[(g + me) % meshTagPool.length], meshTagPool[(g + me + 2) % meshTagPool.length]],
          meshHash: "a1b2c3d4",
        });
      }
      for (let li = 0; li < lightsPerGroup; li++) {
        groupChildren.push({
          rune: ids.get("light"),
          stave: `light_${l}_${g}_${li}`,
          position: [0, 5 + li, 0],
          visible: true,
          color: [1.0, 0.95, 0.85, 1.0],
          intensity: 12.5,
          kind: li % 3,
        });
      }
      groups.push({
        rune: ids.get("group"),
        stave: `rtIdx${g}`,
        groupLabel: `Group ${l}.${g}`,
        position: [g * 2, 0, l * 4],
        visible: true,
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        branches: groupChildren,
      });
    }
    sceneBranches.push({
      rune: ids.get("renderLayer"),
      stave: `layer_${l}`,
      layerName: `Render Layer ${l}`,
      zOrder: l,
      layerVisible: true,
      branches: groups,
    });
  }

  const data = [
    {
      rune: ids.get("scene"),
      stave: "worldScene",
      title: "Interactive Viewport Scene",
      ambientColor: [0.15, 0.18, 0.22, 1.0],
      gravity: [0, -9.81, 0],
      active: true,
      branches: sceneBranches,
    },
  ];

  const built = instantiateAndSerialize(api, runeSet, docName, data, infoSuffix);
  return {
    id,
    name,
    ...built,
    editTargetPath: "/worldScene/layer_0/0/mesh_0_0_0",
    editField: "position",
    validEditValues: [[1, 2, 3], [1.5, 2.5, 3.5], [2, 3, 4], [2.5, 3.5, 4.5], [3, 4, 5]],
    invalidEditValue: [1, 2], // invalid vec3 width
    parentPath: "/worldScene/layer_0/0",
    moveSourcePath: "/worldScene/layer_0/0/mesh_0_0_0",
    moveDestPath: "/worldScene/layer_0/1",
    addPayload: (i) => ({
      rune: "mesh",
      stave: `mesh_tmp_${i}`,
      position: [0, 0, 0],
      visible: true,
      bounds: [1, 1, 1],
      uvOffset: [0, 0],
      lodCount: 2,
    }),
    draftSteps: (draft, i) => {
      draft.set("/worldScene/layer_0/0/mesh_0_0_0", "position", [i, 1, 2]);
      draft.set("/worldScene/layer_0/0/light_0_0_0", "intensity", (i % 50) + 1);
    },
    badDraftSteps: (draft) => {
      draft.set("/worldScene/layer_0/0/mesh_0_0_0", "position", [9, 9, 9]);
      draft.set("/worldScene/layer_0/0/light_0_0_0", "intensity", 999); // exceeds maximum: 100
    },
  };
}

export function buildLargeWorkspaceWorkload(api) {
  // T4: 1 scene + 99 materials + 20 layers + 400 groups (20/layer) + 3680 meshes (9/group + 80 extra) + 800 lights (2/group) = 5000 records
  return buildSceneGraphWorkload(api, {
    id: "T4",
    name: "Large workspace (T4)",
    docName: "largeWorkspace5000.rtj",
    materials: 99,
    layers: 20,
    groupsPerLayer: 20,
    meshesPerGroup: 9,
    lightsPerGroup: 2,
    extraMeshes: 80,
    infoSuffix: 4,
  });
}

export function buildWorkloadById(api, id) {
  switch (id) {
    case "T1": return buildSettingsWorkload(api);
    case "T2": return buildWorkspaceWorkload(api);
    case "T3": return buildSceneGraphWorkload(api);
    case "T4": return buildLargeWorkspaceWorkload(api);
    default: throw new Error(`Unknown workload id: ${id}`);
  }
}

export function buildAllWorkloads(api) {
  return [
    buildSettingsWorkload(api),
    buildWorkspaceWorkload(api),
    buildSceneGraphWorkload(api),
    buildLargeWorkspaceWorkload(api),
  ];
}
