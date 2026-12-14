# RuneTree in Vite and TypeScript

A current browser task-file example using exact **`runetree@0.9.6`** and **`runetree-utils@0.9.6`**, Vite 8.3.8, and TypeScript 6.0.3. Requires Node >=22.13. Earlier package versions are unsupported.

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite. Load the sample, complete the task, try an invalid edit, save, and reopen the download. `main.ts` uses `addBranch`, a trusted RuneSet with `expect`, original upload bytes, a 1 MiB / 1,000-node policy, and a subscription replaced with each open tree. Failed loads preserve the current document; failed edits preserve its contents.

The builder comes from `runetree-utils/builder`. DOM, file input, and Blob downloads are browser application code; core performs no file I/O. For SSR applications keep that code in client execution.

## Reproduce checks

```sh
npm run build
npm run measure
npm run verify
```

If Playwright's pinned Chromium is missing, run `npx playwright install chromium`. The build checks installed declarations. Measurement builds three variants with the same Vite configuration: `small.ts` (representation pre-check only), `main.ts` (working editor), and `full.ts` (full public namespace). It nodes source hashes, retained modules, raw/gzip/Brotli JavaScript bytes, and installed core integrity. HTML/CSS and HTTP/cache overhead are excluded.

Verification launches real headless Chromium against measured static bytes served through localhost request interception. It checks controls, refusal atomicity, download/reopen, secure context, and all three variants, then writes ignored `reports/browser.json`, `reports/bundles.json`, a fixture, download, and screenshot. Changed sources or bundles fail verification. Warm two-node timings exclude setup/reset; they are not network, cold-navigation, or large-workload measurements.

Keep `package-lock.json` when reproducing the selection. `dist*`, `reports/`, and `node_modules/` are generated and ignored. No package publication or tags are changed. See the [integration guide](../../docs/guides/browser-integration.md) and [current evidence index](../../docs/reference/evidence.md).
