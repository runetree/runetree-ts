// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

/*
  Base folder for tests that need a scratch workspace inside the repository (so Node and
  TypeScript resolution still reach the repo's node_modules).

  Default: <repo>/.claude/tmp, which is gitignored, so an interrupted run or a sandbox that
  cannot delete files leaves nothing at the repository root. Override with SDJ_TEST_TMP
  (absolute, or relative to the repository root).
*/

import {mkdirSync, mkdtempSync} from "node:fs";
import {mkdtemp} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";

export const repoRoot = fileURLToPath(new URL("../", import.meta.url));

export const tempBase = path.resolve(repoRoot, process.env.SDJ_TEST_TMP || ".claude/tmp");

/** Create a fresh workspace `<tempBase>/<prefix>XXXXXX`. */
export function makeTempWorkspace(prefix) {
  mkdirSync(tempBase, {recursive: true});
  return mkdtempSync(path.join(tempBase, prefix));
}

/** Async form of {@link makeTempWorkspace}. */
export async function makeTempWorkspaceAsync(prefix) {
  mkdirSync(tempBase, {recursive: true});
  return mkdtemp(path.join(tempBase, prefix));
}

/** True only for a direct child of the temp base whose name starts with `prefix`: the cleanup guard. */
export function isTempWorkspace(directory, prefix) {
  const resolved = path.resolve(directory);
  return path.dirname(resolved) === tempBase && path.basename(resolved).startsWith(prefix);
}
