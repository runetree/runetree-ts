// SPDX-License-Identifier: Apache-2.0
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import ts from "typescript";

export const projectRoot = fileURLToPath(new URL("../", import.meta.url));

function declaredTests(file) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const names = new Set();
  const rootName = expression => ts.isIdentifier(expression) ? expression.text
    : ts.isCallExpression(expression) ? rootName(expression.expression)
      : ts.isPropertyAccessExpression(expression) ? rootName(expression.expression) : undefined;
  const visit = node => {
    if (ts.isCallExpression(node) && ["test", "it"].includes(rootName(node.expression))) {
      const title = node.arguments[0];
      if (title && ts.isStringLiteralLike(title)) names.add(title.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return names;
}

export function inspectCoverage(manifest, root = projectRoot) {
  const errors = [], ids = new Set(), titles = new Map(), scenarioGaps = [], pendingExecutions = [];
  const checkReference = (ref, id) => {
    const absolute = path.resolve(root, ref.file ?? "");
    const relative = path.relative(root, absolute);
    if (!ref.file?.startsWith("test/") || !ref.file.endsWith(".test.mjs")
      || /(?:corpus|conformance|distribution)/i.test(ref.file)
      || relative.startsWith("..") || path.isAbsolute(relative)
      || !fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
      errors.push(`Invalid core case file: ${id}: ${ref.file}`); return;
    }
    if (!titles.has(absolute)) titles.set(absolute, declaredTests(absolute));
    if (!ref.test || !titles.get(absolute).has(ref.test)) errors.push(`Missing declared test: ${id}: ${ref.test}`);
    if (ref.configuration) {
      const config = path.join(root, ref.configuration);
      if (!/^(?:scripts\/)?vitest\.[a-z0-9-]+\.config\.mjs$/.test(ref.configuration) || !fs.existsSync(config)
        || !fs.readFileSync(config, "utf8").includes(ref.file)) errors.push(`Missing explicit test configuration: ${id}`);
    }
  };
  if (manifest.schemaVersion !== 1) errors.push("Unsupported schemaVersion");
  if (!Array.isArray(manifest.requirements) || !manifest.requirements.length) errors.push("Missing requirements");
  if (!Array.isArray(manifest.fieldTypes) || new Set(manifest.fieldTypes).size !== 24) errors.push("Expected 24 distinct user field types");
  for (const entry of manifest.requirements ?? []) {
    if (!entry.id || ids.has(entry.id)) errors.push(`Duplicate or missing requirement: ${entry.id}`);
    ids.add(entry.id);
    if (!["mapped", "gap"].includes(entry.status)) errors.push(`Invalid status: ${entry.id}`);
    if (!["high", "medium", "low"].includes(entry.risk) || typeof entry.mandatory !== "boolean"
      || !entry.area || !entry.oracle || !entry.scenarios?.length) errors.push(`Incomplete requirement: ${entry.id}`);
    if (!Array.isArray(entry.caseReferences)) { errors.push(`Missing caseReferences: ${entry.id}`); continue; }
    if (entry.status === "mapped" && !entry.caseReferences.length) errors.push(`Mapped without cases: ${entry.id}`);
    if (entry.status === "gap" && !entry.gap) errors.push(`Gap without explanation: ${entry.id}`);
    for (const ref of entry.caseReferences) checkReference(ref, entry.id);
    const mappings = entry.scenarioMappings;
    if (!Array.isArray(mappings) || mappings.length !== entry.scenarios.length) {
      errors.push(`Incomplete scenario mapping: ${entry.id}`); continue;
    }
    const scenarios = new Set();
    for (const mapping of mappings) {
      if (!entry.scenarios.includes(mapping.scenario) || scenarios.has(mapping.scenario)) errors.push(`Invalid or duplicate scenario: ${entry.id}`);
      scenarios.add(mapping.scenario);
      if (!["mapped", "gap"].includes(mapping.status) || !mapping.note || !Array.isArray(mapping.caseReferences)) {
        errors.push(`Invalid scenario evidence: ${entry.id}`); continue;
      }
      if (mapping.status === "mapped" && !mapping.caseReferences.length) errors.push(`Scenario without cases: ${entry.id}: ${mapping.scenario}`);
      if (mapping.status === "gap") scenarioGaps.push({requirement: entry.id, scenario: mapping.scenario, mandatory: entry.mandatory});
      if (mapping.execution) {
        if (!["passed", "not_run"].includes(mapping.execution.status)) errors.push(`Invalid execution annotation: ${entry.id}`);
        if (mapping.execution.status === "not_run") pendingExecutions.push({requirement: entry.id, scenario: mapping.scenario,
          mandatory: entry.mandatory, configuration: mapping.execution.configuration, reason: mapping.execution.reason});
      }
      for (const ref of mapping.caseReferences) {
        checkReference(ref, entry.id);
        if (!entry.caseReferences.some(r => JSON.stringify(r) === JSON.stringify(ref))) errors.push(`Scenario reference missing from requirement: ${entry.id}`);
      }
    }
    if (entry.status === "mapped" && mappings.some(s => s.status === "gap")) errors.push(`Mapped requirement hides scenario gap: ${entry.id}`);
    if (entry.status === "gap" && mappings.every(s => s.status === "mapped")) errors.push(`Gap requirement has no open scenario: ${entry.id}`);
  }
  for (const type of manifest.fieldTypes ?? []) if (!ids.has(`values.${type}`)) errors.push(`Missing field type requirement: ${type}`);
  const policy = manifest.qualificationPolicy;
  if (!policy || policy.exclusionsCountAsPassed !== false || policy.mandatoryGapsAllowed !== 0
    || policy.failedAllowed !== 0 || policy.unexecutedAllowed !== 0 || policy.unresolvedSelectionsAllowed !== 0
    || !policy.requiredIdentity?.includes("archiveSha256")) errors.push("Invalid qualification policy");
  const entries = manifest.requirements ?? [];
  return {kind: "coverage-manifest-inspection", executionClaim: false, errors,
    requirements: entries.length, mapped: entries.filter(e => e.status === "mapped").length,
    mappedScenarios: entries.reduce((sum, e) => sum + (e.scenarioMappings?.filter(s => s.status === "mapped").length ?? 0), 0),
    scenarioGaps, pendingExecutions,
    mandatoryGaps: [...new Set([...entries.filter(e => e.mandatory && e.status === "gap").map(e => e.id),
      ...scenarioGaps.filter(s => s.mandatory).map(s => s.requirement)])]};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = inspectCoverage(JSON.parse(fs.readFileSync(path.join(projectRoot, "test/coverage-manifest.json"), "utf8")));
  console.log(JSON.stringify(result, null, 2));
  if (result.errors.length || (process.argv.includes("--strict") && (result.mandatoryGaps.length || result.pendingExecutions.some(s => s.mandatory)))) process.exitCode = 1;
}
