// SPDX-FileCopyrightText: 2026 Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect} from "vitest";
import {actions as defaultActions, nodes, effectiveProcessingLimits} from "../actions.mjs";

// Prove skips independently of selectors; unresolved searches always fail.
export function auditEligibility(doc, name, actions = defaultActions) {
  const all = nodes(doc);
  for (const action of actions) {
    const gaps = action.selectionGaps?.(doc) ?? [];
    expect(gaps.filter(entry => entry.status === 'unresolved'), action.name).toEqual([]);
    if (action.selectAll(doc).length || gaps.length) continue;
    const label = `${name}: ${action.name}`;
    switch (action.name) {
      case "field edit: set":
      case "field edit: merge":
      case "field edit: replace":
      case "field edit: document":
      case "invalid field write and batch reject atomically": {
        const eligible = action.name === "field edit: document" ? all.filter(node => node.parent) : all;
        expect(eligible.flatMap(node => Object.values(node.runeDefinition.fieldRefs)
          .filter(item => item.id > 1)), label).toHaveLength(0);
        break;
      }
      case "clone root subtree and remove it":
      case "clone child subtree and remove it": {
        const candidates = action.name === "clone root subtree and remove it" ? doc.data : all.filter(node => node.parent);
        for (const node of candidates) {
          const group = node.parent?.branches ?? doc.data, max = node.runeDefinition.maxCount;
          expect(max, label).toBeGreaterThan(0);
          expect(group.filter(other => other.runeId === node.runeId).length, label).toBeGreaterThanOrEqual(max);
        }
        break;
      }
      case "remove existing subtree":
        for (const node of all) {
          const group = node.parent?.branches ?? doc.data, min = node.runeDefinition.minCount;
          expect(min, label).toBeGreaterThan(0);
          expect(group.filter(other => other.runeId === node.runeId).length, label).toBeLessThanOrEqual(min);
        }
        break;
      case "reorder siblings preserves live objects and values":
        for (const node of all) expect(node.parent?.branches ?? doc.data, label).toHaveLength(1);
        break;
      case "rename ordinary instance and restore name":
        for (const node of all) expect(node.parent?.runeDefinition.childKeys, label).toBe("indexed");
        break;
      case "unknown field and missing child reject atomically":
      case "duplicate sibling rejects atomically":
      case "invalid rename and self-descendant move reject atomically":
      case "export snapshots cannot mutate live data":
        expect(all, label).toHaveLength(0);
        break;
      case "required field deletion rejects atomically": {
        const requiredFields = all.flatMap(node => Object.values(node.runeDefinition.fieldRefs)
          .filter(item => item.id > 1 && item.required));
        expect(requiredFields, label).toHaveLength(0);
        break;
      }
      case "optional field removal and restoration": {
        const presentOptional = all.flatMap(node => Object.values(node.runeDefinition.fieldRefs)
          .filter(item => item.id > 1 && !item.required
            && Object.hasOwn(node.toRTJ(), item.key)));
        expect(presentOptional, label).toHaveLength(0);
        break;
      }
      case "single-instance entity rejects a second sibling":
        expect(all.filter(node => node.runeDefinition.maxCount > 0 && (node.parent?.branches ?? doc.data).filter(other => other.runeId === node.runeId).length >= node.runeDefinition.maxCount), label).toHaveLength(0);
        break;
      case "protected entity removal rejects atomically": {
        const protectedNodes = all.filter(node => {
          if (node.runeId === 0) return true;
          const group = node.parent?.branches ?? doc.data;
          return (node.runeDefinition.minCount > 0) && group.filter(other => other.runeId === node.runeId).length <= node.runeDefinition.minCount;
        });
        expect(protectedNodes, label).toHaveLength(0);
        break;
      }
      case "indexed container rejects an arbitrary next child name":
        expect(all.filter(node => node.runeDefinition.childKeys === "indexed" && (node.branches?.length ?? 0) > 0), label).toHaveLength(0);
        break;
      case "move subtree between compatible parents": {
        const alternatives = all.flatMap(node => {
          if (!node.parent) return [];
          const sourceCount = node.parent.branches.filter(n => n.runeId === node.runeId).length;
          if (sourceCount <= node.runeDefinition.minCount) return [];
          const height = Math.max(...nodes({data:[node]}).map(n => n.depth - node.depth));
          return all.filter(parent => {
            const siblings = parent.branches ?? [], max = node.runeDefinition.maxCount;
            return parent !== node.parent && parent !== node && !parent.path.startsWith(`${node.path}/`)
              && node.runeDefinition.parentIds.includes(parent.runeId) && parent.runeDefinition.childIds?.includes(node.runeId)
              && (!max || siblings.filter(n => n.runeId === node.runeId).length < max)
              && (parent.runeDefinition.childKeys === 'indexed' || !siblings.some(n => n.stave === node.stave))
              && parent.depth + 2 + height <= effectiveProcessingLimits.maxDepth;
          });
        });
        expect(alternatives, label).toHaveLength(0);
        break;
      }
      default:
        throw new Error(`${label}: skip needs an independent applicability audit (${action.reason})`);
    }
  }
}
