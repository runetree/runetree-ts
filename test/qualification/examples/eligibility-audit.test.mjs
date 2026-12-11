// SPDX-FileCopyrightText: 2026 Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {readdirSync, readFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {afterEach, expect, test} from "vitest";
import {actions, load, nodes, effectiveProcessingLimits} from "../actions.mjs";

import {exampleFiles, examplesDirectory} from './fixtures.mjs';
const root = examplesDirectory;
// Audit evidence independently of the selectors: an unfamiliar skip must acquire
// an explicit proof, rather than being accepted because a selector returned nothing.
for (const file of exampleFiles) test(`eligibility evidence: ${file.slice(root.length)}`, () => {
  const doc = load(JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""))), all = nodes(doc);
  for (const action of actions) {
    const gaps = action.selectionGaps?.(doc) ?? [];
    expect(gaps.filter(entry => entry.status === 'unresolved'), action.name).toEqual([]);
    if (action.selectAll(doc).length || gaps.length) continue;
    const label = `${file.slice(root.length)}: ${action.name}`;
    switch (action.name) {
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
});
