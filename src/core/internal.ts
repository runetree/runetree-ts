// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {hasOwn} from "./aliases.js";
// Note: This file is deliberately not exported from index.js
// This contains internal TypeScript definitions that are only used via local reference and sparingly
//

// Baseline Primitives

export type IntPrimitive = undefined | string | boolean | number | null | void;

// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
export type IntAny = IntPrimitive | Function | IntAny[] | IntObject;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type __ANY = any;
export interface IntObject {
  [key: string]: IntAny;
}

export declare type numArrayOrUnDef = number[] | undefined;
export declare type IntFunction = (...args: IntAny[]) => IntAny;
export declare type FuncSymIntAny = (singleArg: IntAny) => IntAny;
export declare type FuncAnyIsValid = (singleArg: IntAny) => boolean;

export declare type FuncTwoVoid = (firstVal: IntAny, secondVal?: IntAny) => void;
export declare type FuncStrStr = (input: string) => string;
export declare type FuncArgsAnyValid = (...args: IntAny[]) => IntAny;
export declare type GenOneArg = <Type>(arg: Type) => Type;

export declare type RawFunction = (...args: unknown[]) => unknown;

// Internal Util

export declare type MakeOptional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

// Internal linkage symbols for RuneData tree structure
export const INTERNAL_ADD_CHILD = Symbol("RuneTree.internalAddChild");
export const INTERNAL_PARENT_REF = Symbol("RuneTree.internalParentRef");
export const INTERNAL_CHILD_INDEX = Symbol("RuneTree.internalChildIndex");
export const INTERNAL_DEPTH = Symbol("RuneTree.internalDepth");
export const INTERNAL_CHILDREN = Symbol("RuneTree.internalChildren");
export const INTERNAL_ASSERT_CHILD_INDEX = Symbol("RuneTree.internalAssertChildIndex");

/** Capability for constructing a runtime object from a normalized checkpoint. */
export const STORAGE_EQUAL = Symbol("RuneTree.equalStored");
export const STORAGE_ASSERT = Symbol("RuneTree.assertStored");
export const STORED_INPUT = Symbol("RuneTree.storedInput");
const storageInstances = new WeakSet<WeakKey>();

export const isStorageInstance = (value: WeakKey): boolean => storageInstances.has(value);

/** Internal constructor for checkpoints and tests. Direct instances keep the same native prototype. */
// eslint-disable-next-line @typescript-eslint/no-restricted-types
export function storageConstructor<T extends object>(target: T, inputCount: number,
  // eslint-disable-next-line @typescript-eslint/no-restricted-types
  fixtureViews?: (instance: object) => void): T {
  const stored: T = new Proxy(target, {
    get(constructor, key, receiver) {
      let endVal;
      if (key === "assertJD") {
        endVal = STORAGE_ASSERT;
      } else if(key === "isEqual" && Reflect.has(constructor, STORAGE_EQUAL)) {
        endVal = STORAGE_EQUAL;
      } else {
        endVal = key;
      }
      return Reflect.get(constructor, endVal, receiver);
    },
    // eslint-disable-next-line @typescript-eslint/no-restricted-types
    construct(constructor, args, newTarget): object {
      const inputs = Array.from({length: inputCount}, (_, index) => args[index]),
        instance = Reflect.construct(<IntFunction>constructor, [...inputs, STORED_INPUT],
          newTarget === stored ? <IntFunction>constructor : newTarget);
      storageInstances.add(instance);
      fixtureViews?.(instance);
      return instance;
    }
  });
  return stored;
}

export function hasOwnInputKeys(value: unknown, ...keys: string[]): boolean {
  return !!value && typeof value === "object" && keys.every((key) => hasOwn(value, key));
}

export const STORAGE_SNAPSHOT = Symbol("RuneTree.storageSnapshot");
