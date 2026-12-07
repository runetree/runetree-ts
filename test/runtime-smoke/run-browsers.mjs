// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {readFileSync, existsSync} from "node:fs";
import {join, extname} from "node:path";
import {fileURLToPath} from "node:url";

const rootDir = fileURLToPath(new URL("../../", import.meta.url));
const smokeDir = fileURLToPath(new URL("./", import.meta.url));

const mimeTypes = {
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const esmHtml = `<!doctype html>
<meta charset="utf-8">
<title>RuneTree Browser ESM Smoke</title>
<script type="module">
  import * as api from "/dist/runetree.esm.js";
  import {runSmokeSuite} from "/suite.mjs";
  const label = new URLSearchParams(location.search).get("label") || "browser (ESM)";
  try {
    window.__smokeResult = runSmokeSuite(api, label);
  } catch (err) {
    window.__smokeResult = {target: label, ok: false, passed: 0, failed: 1, total: 1, checks: [{name: "load", ok: false, error: String(err)}]};
  }
</script>`;

const umdHtml = `<!doctype html>
<meta charset="utf-8">
<title>RuneTree Browser UMD Smoke</title>
<script src="/dist/runetree.umd.js"></script>
<script type="module">
  import {runSmokeSuite} from "/suite.mjs";
  const label = new URLSearchParams(location.search).get("label") || "browser (UMD)";
  try {
    if (!window.runetree) throw new Error("window.runetree global not defined");
    window.__smokeResult = runSmokeSuite(window.runetree, label);
  } catch (err) {
    window.__smokeResult = {target: label, ok: false, passed: 0, failed: 1, total: 1, checks: [{name: "load", ok: false, error: String(err)}]};
  }
</script>`;

async function runPageMode(browser, pagePath, label) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(String(err)));

  // Serve virtual http://localhost routes in-memory via Playwright interception:
  // gives a real Secure Context (crypto.randomUUID, ESM) with zero network sockets.
  await page.route("http://localhost/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/esm.html") {
      await route.fulfill({status: 200, contentType: mimeTypes[".html"], body: esmHtml});
      return;
    }
    if (url.pathname === "/umd.html") {
      await route.fulfill({status: 200, contentType: mimeTypes[".html"], body: umdHtml});
      return;
    }
    if (url.pathname === "/suite.mjs") {
      await route.fulfill({status: 200, contentType: mimeTypes[".mjs"], body: readFileSync(join(smokeDir, "suite.mjs"))});
      return;
    }
    if (url.pathname.startsWith("/dist/")) {
      const rel = url.pathname.slice("/dist/".length);
      const fullPath = join(rootDir, "dist", rel);
      if (!rel.includes("..") && existsSync(fullPath)) {
        const mime = mimeTypes[extname(fullPath)] || "application/octet-stream";
        await route.fulfill({status: 200, contentType: mime, body: readFileSync(fullPath)});
        return;
      }
    }
    await route.fulfill({status: 404, contentType: "text/plain", body: "Not found"});
  });

  try {
    await page.goto(`http://localhost${pagePath}?label=${encodeURIComponent(label)}`, {waitUntil: "domcontentloaded"});
    await page.waitForFunction(() => Boolean(window.__smokeResult), {timeout: 15000});
    const result = await page.evaluate(() => ({
      ...window.__smokeResult,
      userAgent: navigator.userAgent,
    }));
    if (pageErrors.length > 0) {
      result.ok = false;
      result.pageErrors = pageErrors;
    }
    return result;
  } finally {
    await context.close();
  }
}

export async function runBrowserTargets() {
  let playwright;
  try {
    playwright = await import("playwright");
  } catch (err) {
    return [{
      target: "browsers",
      status: "skipped",
      reason: `playwright package unavailable: ${err instanceof Error ? err.message : String(err)}`,
    }];
  }

  const results = [];

  const browserConfigs = [
    {
      name: "chrome",
      launch: () => playwright.chromium.launch({channel: "chrome", headless: true}),
      fallback: () => playwright.chromium.launch({headless: true}),
    },
    {
      name: "edge",
      launch: () => playwright.chromium.launch({channel: "msedge", headless: true}),
    },
    {
      name: "firefox",
      launch: () => playwright.firefox.launch({headless: true}),
    },
    {
      name: "webkit",
      launch: () => playwright.webkit.launch({headless: true}),
    },
  ];

  for (const cfg of browserConfigs) {
    let browser;
    let labelPrefix = cfg.name;
    try {
      browser = await cfg.launch();
    } catch (firstErr) {
      if (cfg.fallback) {
        try {
          browser = await cfg.fallback();
          labelPrefix = "chromium";
        } catch (secondErr) {
          results.push({
            target: `browser-${cfg.name}`,
            status: "skipped",
            reason: String(secondErr instanceof Error ? secondErr.message : secondErr).split("\n")[0],
          });
          continue;
        }
      } else {
        results.push({
          target: `browser-${cfg.name}`,
          status: "skipped",
          reason: String(firstErr instanceof Error ? firstErr.message : firstErr).split("\n")[0],
        });
        continue;
      }
    }

    try {
      const ver = browser.version();
      results.push(await runPageMode(browser, "/esm.html", `browser-${labelPrefix}-${ver} (dist/runetree.esm.js)`));
      results.push(await runPageMode(browser, "/umd.html", `browser-${labelPrefix}-${ver} (dist/runetree.umd.js)`));
    } finally {
      await browser.close();
    }
  }

  return results;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const results = await runBrowserTargets();
  for (const res of results) {
    if (res.status === "skipped") {
      console.log(`SKIP ${res.target}: ${res.reason}`);
    } else {
      console.log(`${res.ok ? "PASS" : "FAIL"} ${res.target}: ${res.passed}/${res.total}`);
      for (const check of (res.checks || []).filter((c) => !c.ok)) {
        console.error(`  - ${check.name}: ${check.error}`);
      }
    }
  }
  if (results.some((r) => r.status !== "skipped" && !r.ok)) {
    process.exit(1);
  }
}
