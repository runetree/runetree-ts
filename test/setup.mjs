// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterAll, vi} from "vitest";
import {setChildIndexChecks} from "../src/classes/data.ts";

// Verify every node's sibling indexes against its child list whenever they are used.
setChildIndexChecks(true);

// Preserve Jest's previous enableGlobally behavior during runner migration.
vi.useFakeTimers();

afterAll(() => {
  vi.useRealTimers();
});
