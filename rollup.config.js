// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import resolve from "@rollup/plugin-node-resolve";
import commonjs from "@rollup/plugin-commonjs";
import typescript from "@rollup/plugin-typescript";
import terser from "@rollup/plugin-terser";

const isProd = process.env.NODE_ENV === "production",
  bundleBanner = `/*! @preserve
 * SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
 * SPDX-License-Identifier: Apache-2.0
 */`;

export function createConfig({minForProd, outputDirectory = "dist", sourceDirectory = "src", tsconfig = "./tsconfig.json"}) {
  return {
    input: `${sourceDirectory}/index.ts`,
    output: [
      {
        file: `${outputDirectory}/runetree.umd.js`,
        format: "umd",
        banner: bundleBanner,
        name: "runetree",
        sourcemap: !minForProd,
        plugins: minForProd ? [terser({
          keep_classnames: true,
        })] : []

      },
      {
        file: `${outputDirectory}/runetree.esm.js`,
        format: "esm",
        banner: bundleBanner,
        sourcemap: !minForProd,
        plugins: minForProd ? [terser({
          keep_classnames: true,
        })] : []
      }
    ],

    plugins: [
      resolve(),
      commonjs(),
      typescript({tsconfig, outDir: outputDirectory, sourceMap: !minForProd, inlineSources: !minForProd})
    ]
  };
}


export default [
  createConfig({minForProd: isProd}),
];
