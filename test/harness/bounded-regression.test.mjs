// Synthetic checks only. Does not read or execute the RTJ fixtures.
import {test, expect, vi, beforeEach} from "vitest";
import {readFileSync, mkdirSync, mkdtempSync, existsSync, rmSync} from "node:fs";
import {fileURLToPath} from "node:url";
import path from "node:path";
import {runWithDeadline} from "../../scripts/qualify-deadline.mjs";
import {REQUIRED_ACTIONS} from "../../scripts/qualify-matrix.mjs";

beforeEach(() => vi.useRealTimers());
const mutations = JSON.parse(readFileSync(new URL("../qualification/bounded-mutations.json", import.meta.url))).mutations;
const boundaries = JSON.parse(readFileSync(new URL("../qualification/bounded-boundaries.json", import.meta.url)));
test("explicit bounded selections cover every mutation family without duplicates", () => {
  expect(mutations.map(row => row.action).sort()).toEqual(REQUIRED_ACTIONS.filter(name => !["load validation", "load, navigate and export/reload"].includes(name)).sort());
  expect(mutations.length).toBeLessThanOrEqual(40);
  for (const row of mutations) {expect(row.covers).toBeTruthy(); expect(row.target.path).toBeTruthy();}
});
test("boundary matrix retains constraint families and adopted multipleOf expectations", () => {
  const keywords = new Set(boundaries.flatMap(row => Object.keys(row.constraint)));
  for (const key of ["minimum","maximum","exclusiveMinimum","exclusiveMaximum","minLength","maxLength","enum","const","minItems","maxItems","uniqueItems","minProperties","maxProperties","multipleOf"]) expect(keywords.has(key)).toBe(true);
  expect(new Set(boundaries.map(row => row.id)).size).toBe(boundaries.length);
  expect(boundaries.find(row => row.id === "multipleof-adopted-tolerance").accept).toEqual([5e-324,1e-7,1]);
  expect(boundaries.find(row => row.id === "multipleof-adopted-zero-scale-divisor").reject).toEqual([1e-7]);
});
test("supervisor returns one successful process result without retry", async () => {
  const result = await runWithDeadline(process.execPath, ["-e", "console.log('one run')"], {timeoutMs: 5000});
  expect(result.code).toBe(0); expect(result.timedOut).toBe(false); expect(result.stdout.trim()).toBe("one run");
});
test("supervisor terminates a synchronous hang and its descendant", async () => {
  const tmp = fileURLToPath(new URL("../../tmp/", import.meta.url)); mkdirSync(tmp,{recursive:true});
  const directory = mkdtempSync(path.join(tmp,"bounded-deadline-")), marker = path.join(directory,"escaped.txt");
  try {
    const child = `setTimeout(()=>require('fs').writeFileSync(${JSON.stringify(marker)},'escaped'),1800)`;
    const parent = `require('child_process').spawn(process.execPath,['-e',${JSON.stringify(child)}],{stdio:'ignore'}); while(true){}`;
    const result = await runWithDeadline(process.execPath,["-e",parent],{timeoutMs:700});
    expect(result.timedOut).toBe(true); expect(result.durationMs).toBeLessThan(5000);
    expect(result.error).toBeNull();
    await new Promise(resolve => setTimeout(resolve,2100));
    expect(existsSync(marker)).toBe(false);
  } finally {rmSync(directory,{recursive:true,force:true});}
},10000);
