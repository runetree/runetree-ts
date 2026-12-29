---
title: Browser integration
description: Bundle the 0.9.7 packages with Vite, load original bytes against trusted rules, observe edits, and save RTJ.
section: guides
keywords: [browser, vite, typescript, upload, download, subscribe]
---

# Browser integration

Use **`runetree@0.9.7`** with **`runetree-utils@0.9.7`**, the first supported beta baseline. Core provides the tree and strict loaders; the optional builder is imported from `runetree-utils/builder`. Both packages bundle for browsers without Node filesystem polyfills.

## Run the current example

From [examples/browser-vite](../../examples/browser-vite/README.md):

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Load the task-list sample, complete its task, try an invalid edit, save, and reopen the downloaded file. It uses the same `taskList` / `task` domain and indexed children as the [quickstart](../../README.md#install-and-run).

The sample imports current APIs:

```ts
import {RuneTree, tryParsePortableRuneTree} from "runetree";
import {defineRuneSet} from "runetree-utils/builder";

const rules = defineRuneSet("taskRunes", [
  {taskList: {childKeys: "indexed", branches: ["task"], fields: {name: "str"}}},
  {task: {parents: ["taskList"], fields: {title: "str", done: "bool"}}},
]);
const seed = new RuneTree(rules);
seed.addBranch("/", {rune: "taskList", stave: "weekend", name: "Weekend chores"}).unwrap();
seed.addBranch("/weekend", {rune: "task", stave: "rtIdxN", title: "Buy groceries", done: false}).unwrap();

const bytes = new TextEncoder().encode(JSON.stringify(seed.toRTJ()));
const tree = tryParsePortableRuneTree(bytes, {
  expect: rules.toRTJ(), maxBytes: 1024 * 1024, limits: {maxRecords: 1000},
}).unwrap();
const unsubscribe = tree.subscribe(() => {
  // Render committed values or schedule a save. The application owns save ordering.
});
tree.manage((draft) => { draft.set("/weekend/rtIdx0", "done", true); }).unwrap();
const saved = JSON.stringify(tree.toRTJ(), null, 2);
unsubscribe();
```

The runnable example reads uploads as `new Uint8Array(await file.arrayBuffer())`, checks `file.size` first, and supplies original bytes to the portable loader. It retains trusted application rules as `expect`. Failed loads leave the open tree intact; failed edits leave its contents intact. Subscriptions are removed when replacing the tree. File input and Blob downloads belong to the application, as does deciding where to persist data.

The 1 MiB / 1,000-node example budgets are application policy, not universal RTJ limits. Authentication, safe rendering, and business rules remain application responsibilities. See [Trust boundaries](../trees/persistence.md#trust-boundaries).

## Build and check

```sh
npm run build
npm run measure
npm run verify
```

`build` checks TypeScript and builds the editor. `measure` builds the small-validation, editor, and full-namespace variants, pins package integrity, and records source/bundle hashes and compressed JavaScript sizes. `verify` uses installed Playwright Chromium to check those measured bytes, rejected edits, save/reopen, and JavaScript errors. If the pinned browser is missing, install it with `npx playwright install chromium` before verification.

Generated `reports/bundles.json` and `reports/browser.json` identify the actual packages, browser, environment, source hashes, and results. Generated output is ignored. Report bytes, decimal kB (1,000 bytes), or KiB (1,024 bytes) explicitly. A new source or dependency change needs its own measurements; earlier results do not qualify this example.

The checks use localhost responses supplied from built files, not network or cold-navigation timings. Warm two-node timings do not predict large-document latency. They establish no independent-language interoperability or all-browser support. See [current evidence](../reference/evidence.md) and [runtime requirements](../reference/runtimes.md).

## Recorded bundle results

Measured 2026-12-13 from the exact installed 0.9.6 packages on Windows x64, Node 24.16.0, Vite 8.3.8, TypeScript 6.0.3, Oxc minification and ES2022. Gzip uses level 9; Brotli uses quality 11. Sizes below are bytes, not kB or KiB.

| Variant | Minified JS bytes | Gzip bytes | Brotli bytes |
| --- | ---: | ---: | ---: |
| Representation pre-check | 134,825 | 40,862 | 36,107 |
| Working editor (core plus builder) | 148,956 | 45,315 | 39,323 |
| Full core public namespace | 139,548 | 41,920 | 37,054 |
| Prebuilt core ESM file | 141,412 | 42,198 | 37,183 |

The matching [Chromium report](../../evidence/browser/0.9.6/browser.json) records all 13 checks passing in headless Chromium 148.0.7778.96. The [bundle report](../../evidence/browser/0.9.6/bundles.json) retains hashes, tools and measured bytes. These results describe this example and environment only; the example has not been measured with 0.9.7.

Next: [Editing trees](../trees/editing.md) · [Persistence](../trees/persistence.md) · [Documentation index](../README.md).
