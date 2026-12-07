// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import type {RuneData} from "../classes/data.js";
import type {RuneTree} from "../classes/runetree.js";
import type {RuneDataJD} from "../core/interfaces.js";

export interface NodeRestoration {
  data: RuneDataJD; parent: RuneData | undefined; children: RuneData[] | undefined; depth: number; index: number;
}

// Shared bookkeeping only: no restoration, observation or budget dispatch.
export const restorationOwners = new WeakMap<RuneData, RuneTree>();
export const nodeRestorers = new WeakMap<RuneData, (state: NodeRestoration) => () => void>();
