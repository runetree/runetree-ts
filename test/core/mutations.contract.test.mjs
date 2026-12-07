// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {expect, test, vi} from 'vitest';
import {advanceMutationVersion, commitMutation, mutationGuard} from '../../src/tree/mutations.ts';
import {prepareMutation} from '../mutation.fixture.mjs';
import {RuneTreeErrorCode, resultError, resultOk, RuneTreeError} from '../../src/util/error.ts';

const details = () => ({operation: 'setKey', path: 'root/child', key: 'title', changesData: true,
  before: {rune: 1, stave: 'child', title: 'Before'},
  after: {rune: 1, stave: 'child', title: 'After', nested: [null, {value: 1}]}, metadata: []});

test('plans detach and recursively freeze their payload without executing callbacks', () => {
  const input = details(), guard = vi.fn(() => true), apply = vi.fn(() => resultOk(true));
  const plan = prepareMutation(input, guard, apply);
  input.after.nested[1].value = 9;
  expect(plan.after.nested[1].value).toBe(1);
  for (const value of [plan, plan.before, plan.after, plan.after.nested, plan.after.nested[1], plan.metadata]) {
    expect(Object.isFrozen(value)).toBe(true);
  }
  expect(() => { plan.after.nested[1].value = 2; }).toThrow(TypeError);
  expect(guard).not.toHaveBeenCalled();
  expect(apply).not.toHaveBeenCalled();
});

test.each([plan => structuredClone(plan), plan => JSON.parse(JSON.stringify(plan)), plan => ({...plan})])(
  'copied plans cannot acquire commit authority', copy => {
    const apply = vi.fn(() => resultOk('committed')), plan = prepareMutation(details(), () => true, apply);
    expect(commitMutation(copy(plan)).error.code).toBe(RuneTreeErrorCode.OPERATION_ILLEGAL);
    expect(apply).not.toHaveBeenCalled();
    expect(commitMutation(plan)).toEqual(resultOk('committed'));
    expect(commitMutation(plan).ok).toBe(false);
    expect(apply).toHaveBeenCalledTimes(1);
  });

test('a rejected guard consumes its plan without applying it', () => {
  const guard = vi.fn(() => false), apply = vi.fn(() => resultOk(true));
  const plan = prepareMutation(details(), guard, apply);
  expect(commitMutation(plan).error.code).toBe(RuneTreeErrorCode.OPERATION_FAILED);
  expect(commitMutation(plan).error.code).toBe(RuneTreeErrorCode.OPERATION_ILLEGAL);
  expect(guard).toHaveBeenCalledTimes(1);
  expect(apply).not.toHaveBeenCalled();
});

test('failed application returns the original result and cannot execute twice', () => {
  const failure = resultError(new RuneTreeError(RuneTreeErrorCode.OPERATION_FAILED, 'Application failed'));
  const apply = vi.fn(() => failure), plan = prepareMutation(details(), () => true, apply);
  expect(commitMutation(plan)).toBe(failure);
  expect(commitMutation(plan).ok).toBe(false);
  expect(apply).toHaveBeenCalledTimes(1);
});

test('registry consumes a plan before a callback can recursively commit it', () => {
  let recursiveResult;
  const plan = prepareMutation(details(), () => true, () => {
    recursiveResult = commitMutation(plan);
    return resultOk(true);
  });
  expect(commitMutation(plan).ok).toBe(true);
  expect(recursiveResult.error.code).toBe(RuneTreeErrorCode.OPERATION_ILLEGAL);
});

test('internal identity registry tracks target versions independently of node behavior', () => {
  const first = {}, second = {}, unrelated = {};
  advanceMutationVersion(first);
  const guard = mutationGuard([first, second]);
  expect(guard()).toBe(true);
  advanceMutationVersion(unrelated);
  expect(guard()).toBe(true);
  advanceMutationVersion(second);
  expect(guard()).toBe(false);
  expect(mutationGuard([first, second])()).toBe(true);
  expect(mutationGuard([])()).toBe(true);
});

test.each(['guard', 'apply'])('a throwing %s callback cannot leave a reusable plan', callback => {
  const failure = new Error('Callback failed'), fail = () => { throw failure; };
  const plan = prepareMutation(details(), callback === 'guard' ? fail : () => true,
    callback === 'apply' ? fail : () => resultOk(true));
  expect(() => commitMutation(plan)).toThrow(failure);
  expect(commitMutation(plan).error.code).toBe(RuneTreeErrorCode.OPERATION_ILLEGAL);
});
