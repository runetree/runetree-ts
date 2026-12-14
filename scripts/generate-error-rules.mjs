// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Builds src/errors/error-rules.json and docs/reference/errors.md from the source: every rule ID, its error code (or plain error class)
// and its argument names. `--check` exits nonzero when the committed manifest differs from the source.
import ts from "typescript";
import {mkdirSync, readdirSync, readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url)), srcDir = path.join(root, "src"),
  target = path.join(srcDir, "errors", "error-rules.json"), docsTarget = path.join(root, "docs", "reference", "errors.md"),
  RULE = /^[a-z][a-z0-9-]*(?:\.[a-z0-9-]+)+$/, FILE_NAME = /^[^.]+\.(?:json|rtj|txt|m?js|ts)$/,
  CODE_OF = {createValidError: "INVALID_JD", processingRefusal: "PROCESSING_LIMIT", reject: "DATA_STRUCTURE",
    "#validateStructure": "DATA_STRUCTURE"},
  // Rules raised indirectly (issue tuples and reasons) with the arguments their throw sites add.
  INDIRECT = {
    "src/tree/structure.ts": {code: "DATA_STRUCTURE", extra: [], codeByPrefix: {"record.field.": "INVALID_JD", "record.children.": "INVALID_JD"},
      extraByPrefix: {"record.field.": ["rune"]}},
    "src/core/restrict.ts": {code: "DATA_STRUCTURE", extra: ["rune", "child"]},
    "src/core/constraint-consistency.ts": {code: "INVALID_JD", extra: ["key"]}
  };

function files(dir) {
  return readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? files(full) : entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts") ? [full] : [];
  });
}

function calleeName(call, sf) {
  const e = call.expression;
  return ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.getText(sf) : undefined;
}

function keysOf(node, sf) {
  if (!node || (ts.isIdentifier(node) && node.text === "undefined")) return [];
  if (ts.isConditionalExpression(node)) return [...new Set([...keysOf(node.whenTrue, sf), ...keysOf(node.whenFalse, sf)])];
  if (!ts.isObjectLiteralExpression(node)) {
    const at = `${path.relative(root, sf.fileName)}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`;
    throw new Error(`Rule arguments at ${at} must be an object literal, a conditional of object literals, or undefined.`);
  }
  return node.properties.flatMap((p) => (ts.isSpreadAssignment(p) ? [] : [p.name.getText(sf)]));
}

export function collectRules() {
  const rules = new Map();
  const add = (id, entry, where) => {
    const prev = rules.get(id);
    if (!prev) { rules.set(id, {...entry, args: new Set(entry.args), sites: [where]}); return; }
    for (const name of entry.args) prev.args.add(name);
    prev.sites.push(where);
    if (prev.code !== entry.code || prev.class !== entry.class) {
      throw new Error(`Rule ${id} has conflicting codes (${prev.code ?? prev.class} vs ${entry.code ?? entry.class}) at ${where}.`);
    }
  };
  for (const file of files(srcDir)) {
    const rel = path.relative(root, file).split(path.sep).join("/"), sf = ts.createSourceFile(file, readFileSync(file, "utf8"),
      ts.ScriptTarget.ES2022, true);
    const visit = (node) => {
      if (ts.isStringLiteral(node) && RULE.test(node.text) && !FILE_NAME.test(node.text)) {
        const parent = node.parent, at = `${rel}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`;
        if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) {
          const name = calleeName(parent, sf), args = parent.arguments ?? [], index = args.indexOf(node),
            codeArg = index > 0 ? args[index - 1].getText(sf) : "", codeText = /RuneTreeErrorCode\.([A-Z_]+)/.exec(codeArg)?.[1];
          if (name === "ruleMessage") {
            const thrown = ts.isNewExpression(parent.parent) ? parent.parent.expression.getText(sf) : "Error";
            add(node.text, {class: thrown, args: keysOf(args[index + 1], sf)}, at);
          } else if (name === "fail" && rel === "src/tree/structure.ts") {
            add(node.text, {code: /RuneTreeErrorCode\.([A-Z_]+)/.exec(args[2]?.getText(sf) ?? "")?.[1] ?? "OPERATION_ILLEGAL",
              args: keysOf(args[1], sf)}, at);
          } else if (codeText || CODE_OF[name]) {
            add(node.text, {code: codeText ?? CODE_OF[name], args: keysOf(args[index + 1], sf)}, at);
          } else {
            throw new Error(`Cannot determine the code of rule ${node.text} at ${at} (callee ${name}).`);
          }
        } else if (ts.isArrayLiteralExpression(parent) && parent.elements[0] === node && INDIRECT[rel]) {
          const spec = INDIRECT[rel], prefix = Object.keys(spec.codeByPrefix ?? {}).find((p) => node.text.startsWith(p));
          add(node.text, {code: prefix ? spec.codeByPrefix[prefix] : spec.code,
            args: [...(prefix ? spec.extraByPrefix?.[prefix] ?? spec.extra : spec.extra), ...keysOf(parent.elements[1], sf)]}, at);
        } else if (ts.isVariableDeclaration(parent) && parent.name.getText(sf) === "rule") {
          const decl = parent.parent.declarations.find((d) => d.name.getText(sf) === "args");
          add(node.text, {code: "DATA_STRUCTURE", args: keysOf(decl?.initializer, sf)}, at);
        } else if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) {
          add(node.text, {code: "OPERATION_ILLEGAL", args: []}, at);   // fallback rule for re-raised path errors
        } else {
          throw new Error(`Unrecognized rule literal ${node.text} at ${at}.`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return rules;
}

export function manifest() {
  const codes = Object.fromEntries([...readFileSync(path.join(srcDir, "util", "error.ts"), "utf8")
    .matchAll(/^ {2}([A-Z_]+): "([a-z_]+)",?$/gm)].map((m) => [m[1], m[2]])), out = {};
  for (const [id, entry] of [...collectRules()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    out[id] = entry.class ? {class: entry.class, args: [...entry.args]} : {code: codes[entry.code], args: [...entry.args]};
    if (!entry.class && !out[id].code) throw new Error(`Unknown error code ${entry.code} for ${id}.`);
  }
  return {
    $comment: "Generated by scripts/generate-error-rules.mjs. Rule IDs, error codes and argument names of every RuneTree error.",
    rules: out
  };
}

const AREA_NOTES = {
  internal: "These rules mean RuneTree broke one of its own invariants. They are not caused by input. "
    + "Please [report a bug](https://github.com/runetree/runetree-ts/issues) with the rule ID and the steps that produced it."
};

export function errorsDoc(rules = manifest().rules) {
  const areas = new Map();
  for (const [id, entry] of Object.entries(rules)) {
    const area = id.split(".")[0];
    if (!areas.has(area)) areas.set(area, []);
    areas.get(area).push([id, entry]);
  }
  const order = [...areas.keys()].filter((area) => area !== "internal").sort();
  if (areas.has("internal")) order.push("internal");
  const lines = [
    "---",
    "title: Error rules",
    "description: Generated catalog of every RuneTree error rule ID, error code or plain error class, and argument name.",
    "section: reference",
    "keywords: [errors, rules, RuneTreeError, RuneTreeErrorCode, context.rule, context.args, error-rules.json]",
    "---",
    "",
    "# Error rules",
    "",
    "<!-- Generated by scripts/generate-error-rules.mjs from src/errors/error-rules.json. Do not edit by hand. -->",
    "",
    "Every error RuneTree raises carries a rule ID. A `RuneTreeError` has the ID in `context.rule`, its arguments in",
    "`context.args`, and a compact message of the form `[runetree] <rule>[ at <path>][: name=value ...]`. Plain `Error` and",
    "`TypeError` throws (programming errors such as a wrong argument type) use the same message format.",
    "",
    "Branch on `code` and `context.rule`; never parse the message text.",
    "",
    "The guides call document elements nodes; exact error messages and `record.*` rule IDs retain their runtime spelling. See [Vocabulary](vocabulary.md#exact-names-in-the-api-and-specification).",
    "",
    "The 0.9.6 rule catalog is the supported baseline; no changes are planned until further notice.",
    "The same data is published in machine-readable form as `runetree/error-rules.json`.",
    "",
    "Each rule below has an anchor made from its ID with dots replaced by hyphens, for example `#rune-count-order`.",
    "",
    "## Areas",
    "",
    order.map((area) => `[${area}](#area-${area})`).join(" · "),
    ""
  ];
  for (const area of order) {
    lines.push(`<a id="area-${area}"></a>`, "", `## ${area}`, "");
    if (AREA_NOTES[area]) lines.push(AREA_NOTES[area], "");
    lines.push("| Rule | Code | Arguments |", "| --- | --- | --- |");
    for (const [id, entry] of areas.get(area)) {
      const code = entry.code ? `\`${entry.code}\`` : `plain \`${entry.class}\``,
        args = entry.args.length > 0 ? entry.args.map((name) => `\`${name}\``).join(", ") : "—";
      lines.push(`| <a id="${id.replace(/\./g, "-")}"></a>\`${id}\` | ${code} | ${args} |`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const data = manifest(), outputs = [[target, JSON.stringify(data, null, 2) + "\n"], [docsTarget, errorsDoc(data.rules)]];
  if (process.argv.includes("--check")) {
    const stale = outputs.filter(([file, text]) => readFileSync(file, "utf8").replace(/\r\n/g, "\n") !== text);
    if (stale.length > 0) {
      console.error(`${stale.map(([file]) => path.relative(root, file)).join(", ")} out of date; run node scripts/generate-error-rules.mjs`);
      process.exit(1);
    }
  } else {
    for (const [file, text] of outputs) {
      mkdirSync(path.dirname(file), {recursive: true});
      writeFileSync(file, text);
    }
    console.log(`Wrote ${Object.keys(data.rules).length} rules to src/errors/error-rules.json and docs/reference/errors.md`);
  }
}
