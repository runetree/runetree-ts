// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {createHash} from "node:crypto";
import {deepStrictEqual} from "node:assert/strict";
import {actions, load, targetIdentity} from "./actions.mjs";

export function planExample(source, file, actionList = actions) {
  const plan = {file, entries: []};
  try {
    plan.sha256 = createHash("sha256").update(source).digest("hex");
    plan.input = JSON.parse(source.replace(/^\uFEFF/, ""));
    const doc = load(plan.input);
    for (const action of actionList) {
      const base = {file, sha256: plan.sha256, action: action.name, status: "not_run", definition: action};
      try {
        const targets = action.selectAll ? action.selectAll(doc) : [action.select(doc)].filter(Boolean);
        for (const selected of targets) {
          plan.entries.push({...base, target: targetIdentity(selected)});
        }
        const gaps = action.selectionGaps?.(doc) ?? [];
        for (const gap of gaps) plan.entries.push({...base, ...gap});
        if (!targets.length && !gaps.length) {
          if (!action.reason) throw new Error(`Missing exclusion reason: ${action.name}`);
          plan.entries.push({...base, status: "excluded", exclusionKind: "not_applicable", reason: action.reason});
        }
      } catch (error) { plan.entries.push({...base, planningError: error}); }
    }
  } catch (error) { plan.error = error; }
  return plan;
}

export function registerExample(plan, register) {
  const validation = {file: plan.file, sha256: plan.sha256, action: "load validation", status: "not_run"};
  plan.validation = validation;
  register("load validation", () => {
    validation.status = "failed";
    if (Object.hasOwn(plan, "error")) throw plan.error;
    load(plan.input);
    validation.status = "passed";
  });
  if (Object.hasOwn(plan, "error")) return;
  for (const entry of plan.entries) {
    if (entry.status === "excluded") continue;
    register(`${entry.action}${entry.definition.selectAll && entry.target ? ` :: ${JSON.stringify(entry.target)}` : ""}`, () => {
      const unresolved = entry.status === "unresolved";
      entry.status = "failed";
      try {
        if (unresolved) throw new Error(`Unresolved selection: ${entry.reason}`);
        if (Object.hasOwn(entry, "planningError")) throw entry.planningError;
        const original = structuredClone(plan.input), doc = load(plan.input);
        const candidates = entry.definition.selectAll ? entry.definition.selectAll(doc) : [entry.definition.select(doc)].filter(Boolean);
        const selected = candidates.find(candidate => JSON.stringify(targetIdentity(candidate)) === JSON.stringify(entry.target));
        if (!selected) throw new Error("Action was applicable at registration but has no target at execution");
        entry.path = selected.node?.path ?? selected.path ?? "document";
        if (selected.item) entry.field = selected.item.key;
        if (selected.value !== undefined) entry.value = structuredClone(selected.value);
        entry.definition.run(doc, selected);
        deepStrictEqual(plan.input, original, "Action must not mutate the source input");
        entry.status = "passed";
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(`${plan.file} :: ${entry.action} :: ${entry.path ?? "planning/loading"}: ${detail}`, {cause: error});
      }
    });
  }
}

export function reportEntries(plan) {
  return [plan.validation, ...plan.entries].filter(Boolean).map(({definition, planningError, ...entry}) => entry);
}
