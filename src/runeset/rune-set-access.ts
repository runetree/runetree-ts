// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze, getOwnPropertyDescriptor, getPrototypeOf, hasOwn, isArray, isFrozen, objectKeys} from "../core/aliases.js";
import type {IRune, IRuneField, IRuneSet} from "../classes/class-interfaces.js";
import {jsonEqual} from "../util/std-funcs.js";
import {createValidError} from "../util/error.js";
import type {IFieldValidator, RuneSetJD} from "../core/interfaces.js";
import {DATAJD_WORDS} from "../core/statics.js";
import {isContainerPrototype} from "../core/value-checks.js";
import {registerStructuralSurface} from "../tree/structural-trust.js";

interface Access {
  readonly prototype: WeakKey;
  readonly getter: (() => unknown) | undefined;
}
interface RuneAccess extends Access {
  readonly field: (key: string) => IRuneField | undefined;
  readonly keys: () => readonly string[];
}
interface FieldAccess extends Access {
  readonly validator: () => IFieldValidator;
}

// Private lookup tables are an optimization, never validator trust provenance.
const runes = new WeakMap<IRune, RuneAccess>(), items = new WeakMap<IRuneField, FieldAccess>(),
  runeRefRefreshers = new WeakMap<IRune, () => void>(),
  runeStructureCheckers = new WeakMap<IRune, () => unknown>();

export function registerRuneInternalHooks(target: IRune, refreshRefs: () => void, incrementalStructure: () => unknown): void {
  runeRefRefreshers.set(target, refreshRefs);
  runeStructureCheckers.set(target, incrementalStructure);
}

export function refreshRuneRefs(target: IRune): void {
  runeRefRefreshers.get(target)?.();
}

export function runeIncrementalStructure<T>(target: IRune | undefined): T | undefined {
  return target ? <T | undefined>runeStructureCheckers.get(target)?.() : undefined;
}

function unchanged(target: IRune | IRuneField, property: string, access: Access): boolean {
  return getPrototypeOf(target) === access.prototype && !hasOwn(target, property)
    && getOwnPropertyDescriptor(access.prototype, property)?.get === access.getter;
}

export function registerRuneAccess(target: IRune, access: RuneAccess): void {
  if (!runes.has(target) && getPrototypeOf(target) === access.prototype) {
    runes.set(target, freeze({...access}));
  }
}

export function registerFieldAccess(target: IRuneField, access: FieldAccess): void {
  if (!items.has(target) && getPrototypeOf(target) === access.prototype) {
    items.set(target, freeze({...access}));
  }
}

/** Preserve the legacy two-getter sequence for custom/overridden views. */
export function runeField(target: IRune, key: string, own = true): IRuneField | undefined {
  const access = runes.get(target);
  // Small map copies are cheap; avoid reflection on every scalar lookup there.
  // Wide maps amortize the compatibility checks and benefit from keyed access.
  if (access && access.keys().length >= 16 && unchanged(target, "fieldRefs", access)) {
    return access.field(key);
  }
  if (own) {
    return hasOwn(target.fieldRefs, key) ? target.fieldRefs[key] : undefined;
  }
  return target.fieldRefs[key];
}

export function editableRuneKeys(target: IRune): readonly string[] {
  const access = runes.get(target);
  return access && unchanged(target, "fieldRefs", access) ? access.keys()
    : objectKeys(target.fieldRefs).filter((key) => !DATAJD_WORDS.includes(key));
}

/** Only internal callers see the reusable wrapper; the public view stays fresh. */
export function fieldValidator(target: IRuneField, reuse = true): IFieldValidator {
  const access = items.get(target);
  return reuse && access && unchanged(target, "validator", access) ? access.validator() : Reflect.get(target, "validator");
}


const sharedRuneSets = new WeakSet<IRuneSet>();
export function markSharedRuneSet(description: IRuneSet): void {
  sharedRuneSets.add(description);
}
export function isSharedRuneSet(description: IRuneSet): boolean {
  return sharedRuneSets.has(description);
}

/** Internal construction mode for a detached schema with native dispatch. */
export const ownedRuneSetInput = Symbol("ownedRuneSetInput");

// Weak provenance does not retain descriptions and never consults overridable exports.
const descriptionSnapshots = new WeakMap<IRuneSet, RuneSetJD>();
export function recordRuneSetSnapshot(description: IRuneSet, snapshot: RuneSetJD): void {
  descriptionSnapshots.set(description, structuredClone(snapshot));
}

const definitionSurfaces = new WeakMap<WeakKey, ReadonlyArray<readonly [PropertyKey, PropertyDescriptor]>>();
/** Captured by each built-in class at module initialization, before application overrides. */
// eslint-disable-next-line @typescript-eslint/no-restricted-types
export function registerRuneSetSurface(prototype: object): void {
  registerStructuralSurface(prototype);
  const entries: Array<readonly [PropertyKey, PropertyDescriptor]> = [];
  for (const key of Reflect.ownKeys(prototype)) {
    const descriptor = getOwnPropertyDescriptor(prototype, key);
    if (descriptor) {
      entries.push([key, descriptor]);
    }
  }
  definitionSurfaces.set(prototype, entries);
}
export function unchangedRuneSet(description: IRuneSet): boolean {
  const unchangedSurface = (target: IRuneSet | IRune | IRuneField): boolean => {
    const prototype = getPrototypeOf(target), surface = definitionSurfaces.get(prototype);
    return surface !== undefined && surface.every(([key, expected]) => {
      const actual = getOwnPropertyDescriptor(prototype, key);
      return !hasOwn(target, key) && actual?.value === expected.value
        && actual?.get === expected.get && actual?.set === expected.set;
    });
  };
  return unchangedSurface(description) && [...description.runes, ...description.fields].every(unchangedSurface);
}

export function assertRuneSetReuse(description: IRuneSet, candidate: IRuneSet): void {
  const expected = descriptionSnapshots.get(description), actual = descriptionSnapshots.get(candidate);
  if (!expected || !actual || !isSharedRuneSet(description) || !isFrozen(description)
      || !unchangedRuneSet(description)
      || !jsonEqual(expected, actual)) {
    throw createValidError("runeset.reuse", undefined,
      "description reuse");
  }
}

/** Property values may be falsy; the property map itself must be an ordinary object. */
export function assertPropertyMap(value: unknown): void {
  if (value === null || typeof value !== "object" || isArray(value)
      || !isContainerPrototype(getPrototypeOf(value), false)) {
    throw createValidError("rune.props.object", undefined, "Rune");
  }
}
