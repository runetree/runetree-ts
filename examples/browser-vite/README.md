# RuneTree in Vite and TypeScript

A browser task-file example using **published `runetree@0.9.4-alpha.1`**, Vite 8.3.8 and TypeScript 6.0.3. It deliberately does not import this repository's unreleased core source. Node >=22.13; the recorded build used Node 24.16.0 on Windows x64.

From this directory:

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite. Load the sample, complete its task, try an invalid edit, then save the file. Open the downloaded `.rtj` through the file chooser to reload it. The sample expects the included task RuneSet, checks original file bytes with a 1 MiB/1,000-record budget, and preserves the open document when loading or editing fails. Files of a different definition are rejected. The displayed rule IDs use the existing core error design.

`main.ts` is browser-only application code: DOM, file input and Blob downloads belong here. It does not use Node filesystem APIs or require bundler Node polyfills. For server-rendered applications, keep this module in client execution. Core's Node >=22.13 / ESM support is unchanged; this is not a Next.js recipe.

## Build and reproduce evidence

```sh
npm run build
npm run measure
npx playwright install chromium
npm run verify
```

The build runs strict TypeScript checking, including installed library declarations. `measure` builds three independent variants using the same Vite configuration, then writes `reports/bundles.json` and retained-module inventories. `verify` launches real headless Chromium against those exact static build bytes and writes `reports/browser.json`, an RTJ download, a fixture and a screenshot. It fails if a measured source or bundle changed, an assertion fails, or the page reports a JavaScript error. The browser download is only needed once for the pinned Playwright version. No registry publication or tag changes occur.

- `small.ts`: only the supported `tryValidatePortableRuneTree` import, exposed for a real call. This checks portable representation, not the full live semantic-validation/editing path.
- `main.ts` + `index.html`: the working editor, including its small timing harness.
- `full.ts`: the complete public namespace retained on `globalThis`, as a comparison for this configuration.

The configuration leaves package `sideEffects` and native checks intact, uses ES2022, Oxc minification, no source maps, relative asset URLs and no module-preload polyfill. `generateBundle` records retained modules and rendered lengths. These lengths attribute bundler output before final minification; they are not independently compressed module sizes. The report's final asset sizes are authoritative.

Gzip level 9 and Brotli quality 11 are applied separately to every emitted JavaScript asset. HTML/CSS and HTTP/cache overhead are excluded. The prebuilt ESM package bundle is measured separately. A smaller import list is not a guarantee of a small validator-only runtime.

The browser harness checks the editor controls, file round-trip, refused edits/loads, secure context and all three bundles, with no JavaScript errors. Its timings use one deterministic two-record document, three warmups and nine samples with setup/reset outside operation timings. Zero-duration samples are below timer resolution, not zero-cost operations. Playwright serves localhost responses from the built files through request interception; this is real browser execution, not network or cold-navigation measurement.

See [the measured integration guide](../../docs/guides/browser-integration.md) for recorded results and artifact identities. `dist*`, `reports` and `node_modules` are generated and ignored. Keep the lockfile when reproducing the package selection. Other operating systems may select different optional native tooling packages; this report qualifies its recorded environment only.
