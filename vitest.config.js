// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {configDefaults, defineConfig} from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globals: false,
    include: ["test/**/*.test.mjs", "test/**/*.spec.mjs"],
    // Corpus work always requires a separately authorized, explicit runner/config.
    exclude: [...configDefaults.exclude, "test/distribution/**", "test/**/corpus*/**",
      "test/**/*corpus*", "test/**/conformance*/**", "test/**/*conformance*"],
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
