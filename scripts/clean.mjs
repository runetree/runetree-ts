// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

/*
  Removes build output so the next build starts fresh. Works the same on Windows, macOS and Linux.

  Removes dist/ and tsconfig.tsbuildinfo. The build-info file must go with dist/: `tsc -b`
  trusts it, and with dist/ deleted but the build info left behind it can report the
  project as up to date and emit nothing.

  Usage: node scripts/clean.mjs [--dry-run] [--coverage] [--tmp]
    --dry-run   list what would be removed without removing it
    --coverage  also remove coverage/
    --tmp       also remove tmp/ (package qualification output)
*/

import {existsSync, rmSync} from "node:fs";
import {dirname, relative, resolve, sep} from "node:path";
import {fileURLToPath} from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const known = new Set(["--dry-run", "--coverage", "--tmp"]);
for (const arg of args) {
  if (!known.has(arg)) {
    console.error(`Unknown option: ${arg}`);
    process.exit(2);
  }
}

const targets = ["dist", "tsconfig.tsbuildinfo"];
if (args.has("--coverage")) {
  targets.push("coverage");
}
if (args.has("--tmp")) {
  targets.push("tmp");
}

let removed = 0;
for (const target of targets) {
  const path = resolve(root, target);
  // Refuse anything that does not resolve strictly inside the repository root.
  const rel = relative(root, path);
  if (!rel || rel.startsWith("..") || rel.split(sep).includes("..")) {
    console.error(`Refusing to remove a path outside the repository: ${path}`);
    process.exit(1);
  }
  if (!existsSync(path)) {
    continue;
  }
  if (args.has("--dry-run")) {
    console.log(`would remove ${rel}`);
  } else {
    // Retries cover Windows EBUSY/EPERM while an editor or watcher briefly holds a file.
    rmSync(path, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
    console.log(`removed ${rel}`);
  }
  removed++;
}
if (removed === 0) {
  console.log("Nothing to clean.");
}
