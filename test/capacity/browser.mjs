// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import * as api from "../../dist/internal.js";
import {capacityScenarios, measureCapacity} from "./scenarios.mjs";

const button = document.querySelector("button"), output = document.querySelector("pre");
button.addEventListener("click", async () => {
  button.disabled = true;
  const rows = [];
  // Default browser workload stays bounded; Node report covers larger root counts.
  for (const scenario of capacityScenarios.filter(s => s.roots !== 5000 && s.roots !== 10000)) {
    await new Promise(resolve => setTimeout(resolve, 50));
    try { rows.push(measureCapacity(api, scenario)); }
    catch (error) { rows.push({name: scenario.name, error: String(error)}); }
    output.textContent = JSON.stringify({userAgent: navigator.userAgent, rows}, null, 2);
  }
  const link = document.querySelector("a");
  if (link.dataset.url) URL.revokeObjectURL(link.dataset.url);
  link.href = URL.createObjectURL(new Blob([output.textContent], {type: "application/json"}));
  link.dataset.url = link.href;
  link.hidden = false;
  button.disabled = false;
});
