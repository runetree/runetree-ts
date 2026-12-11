// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze, getOwnPropertyDescriptor, getPrototypeOf, hasOwn} from "../core/aliases.js";
// Native-implementation checks for downstream libraries that compile, cache or trust RTJ
// definitions (for example a fast-path store). Each built-in surface is captured when runetree
// loads, so a later override of a built-in method, on its prototype or on an instance, is seen.
// The two checks are deliberately separate trust levels:
//   isNativeDefinition - a RuneSet and every definition object it relies on;
//   isNativeData       - record construction (the createDataNode factories) and node classes.
// Methods outside a check's scope are not inspected, so observing wrappers there (for example a
// spy on RuneTree.prototype[STORAGE_SNAPSHOT]) do not make data non-native.

import {internalChildren} from "../core/internal.js";
import type {IRuneData, IRuneSet} from "../classes/class-interfaces.js";
import {RuneData} from "../classes/data.js";
import {RuneSet} from "../classes/rune-set.js";
import {RuneTree} from "../classes/runetree.js";
import {Rune} from "../classes/rune.js";
import {RuneField} from "../classes/rune-field.js";
import {RuneStructure} from "../tree/structure.js";

interface Surface {
// eslint-disable-next-line @typescript-eslint/no-restricted-types
  readonly prototype: object;
  readonly entries: ReadonlyArray<readonly [PropertyKey, PropertyDescriptor | undefined]>;
}

// eslint-disable-next-line @typescript-eslint/no-restricted-types
function capture(prototype: object, keys: readonly PropertyKey[] = Reflect.ownKeys(prototype)): Surface {
  return freeze({prototype,
    entries: freeze(keys.map((key) => freeze(<const>[key, getOwnPropertyDescriptor(prototype, key)])))});
}

const STRUCTURE = capture(RuneStructure.prototype),
  DESCRIPTION = capture(RuneSet.prototype),
  ENTITY = capture(Rune.prototype),
  ITEM = capture(RuneField.prototype),
  DOCUMENT_FACTORY = capture(RuneTree.prototype, ["createDataNode"]),
  DATA_FACTORY = capture(RuneData.prototype, ["createDataNode"]),
  DEFINITION = [STRUCTURE, DESCRIPTION, ENTITY, ITEM];

function sameDescriptor(current: PropertyDescriptor | undefined, expected: PropertyDescriptor | undefined): boolean {
  return current === undefined || expected === undefined ? current === expected
    : current.value === expected.value && current.get === expected.get && current.set === expected.set;
}

/** The prototype still holds every captured built-in member. */
function unchanged(surface: Surface): boolean {
  return surface.entries.every(([key, expected]) => sameDescriptor(getOwnPropertyDescriptor(surface.prototype, key), expected));
}

/** The target is a direct instance of the surface's class with no own override of a captured member. */
function instance(target: unknown, surface: Surface): boolean {
  return typeof target === "object" && target !== null && getPrototypeOf(target) === surface.prototype
    && surface.entries.every(([key]) => !hasOwn(target, key));
}

/**
 * True when a RuneSet and the whole definition stack behind it are the built-in implementation:
 * the RuneSet, its Runes and Fields, and the stateless core checker,
 * with no replaced built-in members on their prototypes or definition instances.
 */
export function isNativeDefinition(description: IRuneSet): boolean {
  if (!DEFINITION.every(unchanged) || !instance(description, DESCRIPTION)) {
    return false;
  }
  return description.runes.every((rune) => instance(rune, ENTITY))
    && description.fields.every((item) => instance(item, ITEM));
}

/**
 * True when record construction uses the built-in factories (`createDataNode` on RuneTree and
 * RuneData). With a Document or record, also requires it, and every record below it, to be a
 * built-in instance without an own factory, and a Document's RuneSet to be a built-in
 * RuneSet. With a RuneSet, requires only that it is a built-in RuneSet; its
 * definition stack is not inspected (see isNativeDefinition). Other node methods are not inspected.
 */
// Typed and general views share these runtime objects; the check establishes identity itself.
export function isNativeData(node?: unknown): boolean {
  if (!unchanged(DOCUMENT_FACTORY) || !unchanged(DATA_FACTORY)) {
    return false;
  }
  if (node === undefined) {
    return true;
  }
  if (typeof node === "object" && node !== null && getPrototypeOf(node) === RuneSet.prototype) {
    return true;
  }
  let pending: IRuneData[];
  if (instance(node, DOCUMENT_FACTORY)) {
    const document = <RuneTree>node;
    if (getPrototypeOf(document.runeSet) !== RuneSet.prototype) {
      return false;
    }
    pending = [...document.data];
  } else {
    pending = [<IRuneData>node];
  }
  for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
    if (!instance(current, DATA_FACTORY)) {
      return false;
    }
    for (const child of internalChildren<IRuneData>(current) ?? []) {
      pending.push(child);
    }
  }
  return true;
}
