// SPDX-FileCopyrightText: 2026 Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {afterEach, expect, test, vi} from "vitest";
import fixture from "../json/test-file-a.json";
import {planExample, registerExample, reportEntries} from "../registration.mjs";

function registered(plan) {
  const tests = [];
  registerExample(plan, (name, run) => tests.push({name, run}));
  return tests;
}
const source = () => JSON.stringify(fixture);

test("only applicable actions register, while exclusions retain their reasons", () => {
  const run = vi.fn(), plan = planExample(source(), "fixture.rtj", [
    {name: "applicable", select: () => ({}), run},
    {name: "inapplicable", select: () => undefined, reason: "no target", run}
  ]);
  const tests = registered(plan);
  expect(tests.map(test => test.name)).toEqual(["load validation", "applicable"]);
  tests.forEach(test => test.run());
  expect(run).toHaveBeenCalledTimes(1);
  expect(reportEntries(plan).map(entry => [entry.action, entry.status, entry.reason])).toEqual([
    ["load validation", "passed", undefined], ["applicable", "passed", undefined],
    ["inapplicable", "excluded", "no target"]
  ]);
});

test.each(["{broken", JSON.stringify({...fixture, $id: "wrong-schema"})])(
  "parse/construction errors register a failing load test: %s", source => {
    const plan = planExample(source, "broken.rtj"), tests = registered(plan);
    expect(tests.map(test => test.name)).toEqual(["load validation"]);
    expect(() => tests[0].run()).toThrow();
    expect(reportEntries(plan)[0].status).toBe("failed");
  }
);

test("selector exceptions register failing actions, not exclusions", () => {
  const plan = planExample(source(), "fixture.rtj", [{name: "bad selector", select() { throw new Error("selector defect"); }}]);
  const tests = registered(plan);
  expect(tests).toHaveLength(2);
  expect(() => tests[1].run()).toThrow();
  expect(plan.entries[0].status).toBe("failed");
});

test("lost eligibility at execution fails instead of disappearing", () => {
  let eligible = true;
  const plan = planExample(source(), "fixture.rtj", [{name: "unstable", select: () => eligible ? {} : undefined, run: vi.fn()}]);
  const tests = registered(plan); eligible = false;
  expect(() => tests[1].run()).toThrow();
  expect(plan.entries[0].status).toBe("failed");
});

test("applicable operation errors remain failures", () => {
  const plan = planExample(source(), "fixture.rtj", [{name: "bad edit", select: () => ({}), run() { throw new Error("wrong data"); }}]);
  expect(() => registered(plan)[1].run()).toThrow();
  expect(plan.entries[0].status).toBe("failed");
});

test("filtered tests retain not_run rather than claiming success", () => {
  const plan = planExample(source(), "fixture.rtj", [{name: "selected", select: () => ({}), run() {}}]);
  registered(plan);
  expect(reportEntries(plan).every(entry => entry.status === "not_run")).toBe(true);
});

const falsyFailures = [undefined, null, false, 0, ""];
test.each(falsyFailures)("falsy selector exception %j remains a failure without retrying", failure => {
  const select = vi.fn().mockImplementationOnce(() => { throw failure; }).mockReturnValue({});
  const run = vi.fn();
  const plan = planExample(source(), "fixture.rtj", [{name: "unstable selector", select, run}]);
  const tests = registered(plan);
  expect(tests.map(test => test.name)).toEqual(["load validation", "unstable selector"]);
  tests[0].run();
  let caught;
  try { tests[1].run(); } catch (error) { caught = error; }
  expect(caught).toBeInstanceOf(Error);
  expect(Object.hasOwn(caught, "cause")).toBe(true);
  expect(caught.cause).toBe(failure);
  expect(select).toHaveBeenCalledTimes(1);
  expect(run).not.toHaveBeenCalled();
  expect(plan.entries[0].status).toBe("failed");
});

test.each(falsyFailures)("falsy load/planning exception %j cannot register actions or pass validation", failure => {
  // The runner's catch boundary stores arbitrary thrown values in plan.error.
  // Keep valid input here so a truthiness regression would successfully reload it.
  const plan = planExample(source(), "fixture.rtj", [{name: "must not register", select: () => ({}), run: vi.fn()}]);
  plan.error = failure;
  const tests = registered(plan);
  expect(tests.map(test => test.name)).toEqual(["load validation"]);
  let didThrow = false, caught;
  try { tests[0].run(); } catch (error) { didThrow = true; caught = error; }
  expect(didThrow).toBe(true);
  expect(caught).toBe(failure);
  expect(plan.validation.status).toBe("failed");
});
