// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {describe, expect, it} from "vitest";
import * as api from "../../src/index.ts";
import {buildAllWorkloads} from "./generators.mjs";
import {buildAdversarialCases} from "./adversarial.mjs";
import {createSettingsRuneSet, createSceneGraphRuneSet} from "./schemas.mjs";

const examplesDir = fileURLToPath(new URL("../../examples/", import.meta.url));

describe("Typical workload profile — correctness", () => {
  const workloads = buildAllWorkloads(api);

  it("generates exact target record counts for T1–T4", () => {
    expect(workloads.map((w) => [w.id, w.records])).toEqual([
      ["T1", 50],
      ["T2", 500],
      ["T3", 2000],
      ["T4", 5000],
    ]);
  });

  for (const w of workloads) {
    // T4 checks multiple full-document snapshots and transactions over 5,000 records.
    // Allow headroom for full-suite contention; performance is measured separately.
    it(`${w.name} round-trips cleanly via tryParsePortableRuneTree with expect and preserves state on rejected edits`, () => {
      const loaded = api.tryParsePortableRuneTree(w.bytes, {expect: w.expectedRuneSetJD});
      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;

      const tree = loaded.value;
      expect(tree.toRTJ().data).toEqual(w.rtj.data);

      // Valid edit succeeds
      const target = tree.getBranch(w.editTargetPath);
      expect(target.ok).toBe(true);
      if (!target.ok) return;
      const validEdit = target.value.setKey(w.editField, w.validEditValues[0]);
      expect(validEdit.ok).toBe(true);

      // Rejected edit leaves document state completely unchanged
      const beforeReject = JSON.stringify(tree.toRTJ());
      const badEdit = target.value.setKey(w.editField, w.invalidEditValue);
      expect(badEdit.ok).toBe(false);
      expect(JSON.stringify(tree.toRTJ())).toBe(beforeReject);

      // Transactional manage() commit succeeds
      const committed = tree.manage((draft) => {
        w.draftSteps(draft, 0);
      });
      expect(committed.ok).toBe(true);

      // Transactional manage() rollback leaves state unchanged
      const beforeDraftRollback = JSON.stringify(tree.toRTJ());
      const rolledBack = tree.manage((draft) => {
        w.badDraftSteps(draft);
      });
      expect(rolledBack.ok).toBe(false);
      expect(JSON.stringify(tree.toRTJ())).toBe(beforeDraftRollback);

      // Add + delete round-trip
      const added = tree.addBranch(w.parentPath, w.addPayload(0));
      expect(added.ok).toBe(true);
      const addedPath = w.parentPath + "/" + w.addPayload(0).stave;
      const deleted = tree.deleteBranch(addedPath);
      expect(deleted.ok).toBe(true);
    }, w.id === "T4" ? 30_000 : 5_000);
  }

  it("rejects all adversarial / untrusted-upload cases with expected error codes", () => {
    const cases = buildAdversarialCases(api);
    for (const c of cases) {
      const res = c.run();
      expect(res.ok, `${c.id} (${c.name}) should fail`).toBe(false);
      if (!res.ok) {
        expect(res.error.code, `${c.id} error code`).toBe(c.expectedCode);
      }
    }
  });

  it("validates curated showcase RTJ examples (appSettingsPreset, schema-only, sceneEditorSample)", () => {
    const settingsBytes = readFileSync(`${examplesDir}/appSettingsPreset.rtj`);
    const settingsSchemaBytes = readFileSync(`${examplesDir}/appSettingsPreset.schema.rtj`);
    const sceneBytes = readFileSync(`${examplesDir}/sceneEditorSample.rtj`);

    const settingsLoaded = api.tryParsePortableRuneTree(settingsBytes, {
      expect: createSettingsRuneSet(api).toRTJ(),
    });
    expect(settingsLoaded.ok).toBe(true);

    const schemaLoaded = api.tryParseSchemaDocument(settingsSchemaBytes);
    expect(schemaLoaded.ok).toBe(true);
    if (schemaLoaded.ok) {
      expect(schemaLoaded.value.document.data).toEqual([]);
    }

    const sceneLoaded = api.tryParsePortableRuneTree(sceneBytes, {
      expect: createSceneGraphRuneSet(api).toRTJ(),
    });
    expect(sceneLoaded.ok).toBe(true);
  });
});
