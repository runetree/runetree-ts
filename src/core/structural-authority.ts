// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {RuneTreeErrorCode, ruleError} from "../util/error.js";
import type {RuneTreeProcessingLimits} from "../io/processing-limits.js";

export interface StructuralGrants {
  allowAttach?: boolean;
  allowReparent?: boolean;
  allowDepth?: boolean;
  allowIndex?: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-restricted-types
const activeGrants = new WeakMap<object, StructuralGrants>();

export class StructuralAuthorityScope {
  readonly limits?: Readonly<RuneTreeProcessingLimits> | undefined;
  // eslint-disable-next-line @typescript-eslint/no-restricted-types
  private granted = new Map<object, StructuralGrants | undefined>();

  constructor(limits?: Readonly<RuneTreeProcessingLimits>) {
    this.limits = limits;
  }

  // eslint-disable-next-line @typescript-eslint/no-restricted-types
  grant(node: object, grants: StructuralGrants = {
    allowAttach: true,
    allowReparent: true,
    allowDepth: true,
    allowIndex: true,
  }): void {
    if (!this.granted.has(node)) {
      this.granted.set(node, activeGrants.get(node));
    }
    activeGrants.set(node, grants);
  }

  // eslint-disable-next-line @typescript-eslint/no-restricted-types
  revoke(node: object): void {
    const prev = this.granted.get(node);
    this.granted.delete(node);
    if (prev !== undefined) {
      activeGrants.set(node, prev);
    } else {
      activeGrants.delete(node);
    }
  }

  revokeAll(): void {
    for (const [node, prev] of this.granted) {
      if (prev !== undefined) {
        activeGrants.set(node, prev);
      } else {
        activeGrants.delete(node);
      }
    }
    this.granted.clear();
  }
}

let currentScope: StructuralAuthorityScope | undefined;

export function currentAuthorityLimits(): Readonly<RuneTreeProcessingLimits> | undefined {
  return currentScope?.limits;
}

export function runWithStructuralAuthority<T>(
  fn: (scope: StructuralAuthorityScope) => T,
  limits?: Readonly<RuneTreeProcessingLimits>
): T {
  const previous = currentScope,
    scope = new StructuralAuthorityScope(limits ?? previous?.limits);
  currentScope = scope;
  try {
    return fn(scope);
  } finally {
    scope.revokeAll();
    currentScope = previous;
  }
}

// eslint-disable-next-line @typescript-eslint/no-restricted-types
export function grantCurrentScope(node: object, grants?: StructuralGrants): void {
  if (currentScope) {
    currentScope.grant(node, grants);
  }
}

// eslint-disable-next-line @typescript-eslint/no-restricted-types
export function grantStructuralAuthority(node: object, grants: StructuralGrants = {
  allowAttach: true,
  allowReparent: true,
  allowDepth: true,
  allowIndex: true,
}): () => void {
  activeGrants.set(node, grants);
  return () => {
    activeGrants.delete(node);
  };
}

// eslint-disable-next-line @typescript-eslint/no-restricted-types
export function revokeStructuralAuthority(node: object): void {
  activeGrants.delete(node);
  if (currentScope) {
    currentScope.revoke(node);
  }
}

// eslint-disable-next-line @typescript-eslint/no-restricted-types
export function assertStructuralGrant(node: object, kind: keyof StructuralGrants, operation: string): void {
  if (!currentScope) {
    throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "authority.grant.missing", {operation}, {operation: `structural.${operation}`});
  }
  const grant = activeGrants.get(node);
  if (grant && grant[kind] === false) {
    throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "authority.revoked", {operation}, {operation: `structural.${operation}`});
  }
  if (kind !== "allowIndex" && (!grant || !grant[kind])) {
    throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "authority.grant.explicit", {operation}, {operation: `structural.${operation}`});
  }
}
