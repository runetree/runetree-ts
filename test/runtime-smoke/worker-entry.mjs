// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Minimal Cloudflare Workers / WinterCG Worker smoke entrypoint.
// Test locally with: npx wrangler dev test/runtime-smoke/worker-entry.mjs --local
import * as bundledEsm from "../../dist/runetree.esm.js";
import {runSmokeSuite} from "./suite.mjs";

export default {
  async fetch() {
    const result = runSmokeSuite(bundledEsm, "cloudflare-workers (dist/runetree.esm.js)");
    return new Response(JSON.stringify(result, null, 2), {
      status: result.ok ? 200 : 500,
      headers: {"content-type": "application/json; charset=utf-8"},
    });
  },
};
