// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {fileURLToPath} from "node:url";
import {configDefaults, defineConfig} from "vitest/config";

export default defineConfig({
  // The qualification harness imports "runetree-under-test": the source tree here, the exact archive in qualification runs.
  resolve: {alias: {"runetree-under-test": fileURLToPath(new URL("./src/index.ts", import.meta.url))}},
  test: {
    environment: "node",
    globals: false,
    include: ["test/**/*.test.mjs", "test/**/*.spec.mjs"],
    // Qualification runs against the RTJ fixtures always require a separately authorized, explicit driver and config.
    exclude: [...configDefaults.exclude, "test/sequences/extended.test.mjs", "test/distribution/**", "test/qualification/**"],
    setupFiles: ["./test/setup.mjs"],
    isolate: true,
    sequence: {concurrent: false},
    coverage: {
      provider: "v8",
      reportOnFailure: true,
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.d.ts", "**/class-interfaces.ts", "**/global-interfaces.ts", "src/core/internal.ts"],
      thresholds: {
        "src/tree/mutations.ts": {statements: 100, branches: 100, functions: 100, lines: 100},
        "src/core/constraints.ts": {statements: 100, branches: 100, functions: 100, lines: 100},
        "src/core/restrict.ts": {statements: 98, branches: 98, functions: 100, lines: 98}
      },
      reporter: ["text", "html", "json-summary"],
      reportsDirectory: "./coverage"
    }
  }
});
