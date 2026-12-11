// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {getOwnPropertyDescriptor, getPrototypeOf} from "../core/aliases.js";

// eslint-disable-next-line @typescript-eslint/no-restricted-types
type SurfaceObject = object;

interface Surface {
  prototype: SurfaceObject;
  constructor: SurfaceObject;
  members: Map<PropertyKey, PropertyDescriptor>;
  statics: Map<PropertyKey, PropertyDescriptor>;
}

const surfaces = new Map<SurfaceObject, Surface>(),
  descriptors = (target: SurfaceObject) => new Map(Reflect.ownKeys(target)
    .map((key) => <const>[key, <PropertyDescriptor>getOwnPropertyDescriptor(target, key)]));

/** Capture at class initialization, before application overrides. Not an application trust flag. */
export function registerStructuralSurface(prototype: SurfaceObject): void {
  const constructor = getOwnPropertyDescriptor(prototype, "constructor")?.value;
  if (constructor && !surfaces.has(prototype)) {
    surfaces.set(prototype, {prototype, constructor, members: descriptors(prototype), statics: descriptors(constructor)});
  }
}

function unchanged(target: SurfaceObject, expected: Map<PropertyKey, PropertyDescriptor>): boolean {
  return Reflect.ownKeys(target).length === expected.size && [...expected].every(([key, before]) => {
    const after = getOwnPropertyDescriptor(target, key);
    return after?.value === before.value && after?.get === before.get && after?.set === before.set;
  });
}

/** Full validation/snapshot surfaces are stricter than the public factory-only native-data check. */
export function nativeStructuralViews(tree: SurfaceObject, nodes: readonly SurfaceObject[], checker: SurfaceObject): boolean {
  for (const surface of surfaces.values()) {
    if (!unchanged(surface.prototype, surface.members) || !unchanged(surface.constructor, surface.statics)) {
      return false;
    }
  }
  return [tree, checker, ...nodes].every((value) => {
    const surface = surfaces.get(getPrototypeOf(value));
    return surface !== undefined && Reflect.ownKeys(value).every((key) => !surface.members.has(key));
  });
}
