// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze} from "./aliases.js";
import type {IFieldValidator, RuneFieldJD} from "./interfaces.js";
import {RuneDefaultTypes} from "./field-types.js";
import {builtinInput} from "./validators.js";
import {RuneTreeErrorCode, ruleError} from "../util/error.js";
import {BASE_FIELDS} from "./statics.js";
import {cloneJson} from "../util/std-funcs.js";

/** Private to core: fixed validators, with no registration or replacement API. */
export interface BuiltinTypeRegistry {
  get(type: string): IFieldValidator | undefined;
}

/** Fresh wrappers expose only fixed shipped type semantics. */
export function createBuiltinTypeRegistry(): BuiltinTypeRegistry {
  const validators = new Map<string, IFieldValidator>(RuneDefaultTypes.map((entry) => [entry.item,
    freeze({type: entry.item, input: builtinInput, isValue: entry.isValue})]));
  return freeze({get: (type: string) => validators.get(type)});
}

/** Returns a canonical built-in type when it has a fixed validator. */
export function resolveBuiltinType(type: string): string | undefined {
  return RuneDefaultTypes.some((entry) => entry.item === type) ? type : undefined;
}

export function newBaseFields(): RuneFieldJD[] {
  return cloneJson(BASE_FIELDS);
}

let fixedRegistry: BuiltinTypeRegistry | undefined;

/** Lazy initialization avoids type/validator import cycles; no configuration is accepted. */
export function getBuiltinValidator(type: string): IFieldValidator {
  const validator = (fixedRegistry ??= createBuiltinTypeRegistry()).get(type);
  if (!validator) {
    throw ruleError(RuneTreeErrorCode.MISSING_REFERENCE, "internal.type.registry", {type});
  }
  return validator;
}
