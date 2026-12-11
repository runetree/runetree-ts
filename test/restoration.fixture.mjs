// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Adapters for the one trusted restoration entry point, prepareRestoreDocumentWithInsertions.

/** `{path, create: true}` for every node of a document's data: a full snapshot replacement. */
export function createEveryNode(document) {
  const bindings = [], walk = (nodes, prefix) => {
    for (const node of nodes ?? []) {
      const path = prefix === "/" ? "/" + node.stave : prefix + "/" + node.stave;
      bindings.push({path, create: true});
      walk(node.branches, path);
    }
  };
  walk(document?.data, "/");
  return bindings;
}

/** The prepared plan alone, as history restoration commits it. */
export const planOnly = (result) => (result.ok ? {ok: true, value: result.value.plan} : result);
