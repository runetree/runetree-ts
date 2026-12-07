// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {existsSync, mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {brotliCompressSync, constants as zlibConstants, gzipSync} from "node:zlib";

const rootDir = fileURLToPath(new URL("../../", import.meta.url));
const pkg = JSON.parse(readFileSync(join(rootDir, "package.json"), "utf8"));
const depCount = Object.keys(pkg.dependencies ?? {}).length;

const targets = [
  {name: "dist/runetree.esm.js", format: "ESM bundle (minified)"},
  {name: "dist/runetree.umd.js", format: "UMD bundle (minified)"},
];

const files = [];
for (const t of targets) {
  const fullPath = join(rootDir, t.name);
  if (!existsSync(fullPath)) {
    throw new Error(`Missing ${t.name}. Run 'npm run rollup:prod' first.`);
  }
  const buf = readFileSync(fullPath);
  const gz = gzipSync(buf, {level: 9});
  const br = brotliCompressSync(buf, {
    params: {[zlibConstants.BROTLI_PARAM_QUALITY]: zlibConstants.BROTLI_MAX_QUALITY},
  });
  files.push({
    file: t.name,
    format: t.format,
    rawBytes: buf.byteLength,
    gzipBytes: gz.byteLength,
    brotliBytes: br.byteLength,
    rawKB: Number((buf.byteLength / 1000).toFixed(1)),
    gzipKB: Number((gz.byteLength / 1000).toFixed(1)),
    brotliKB: Number((br.byteLength / 1000).toFixed(1)),
  });
}

const reportPath = join(rootDir, "tmp/workload/bundle-report.json");
mkdirSync(dirname(reportPath), {recursive: true});

const report = {
  generatedAt: new Date().toISOString(),
  packageName: pkg.name,
  packageVersion: pkg.version,
  runtimeDependencies: depCount,
  files,
};

writeFileSync(reportPath, JSON.stringify(report, null, 2));

console.log(`Package: ${pkg.name}@${pkg.version} | Runtime dependencies: ${depCount}\n`);
console.log("| Artifact | Format | Minified | Gzip (lvl 9) | Brotli (max) |");
console.log("| --- | --- | ---: | ---: | ---: |");
for (const f of files) {
  console.log(`| \`${f.file}\` | ${f.format} | ${f.rawKB} KB | ${f.gzipKB} KB | ${f.brotliKB} KB |`);
}
console.log(`\nReport written to: ${reportPath}`);
