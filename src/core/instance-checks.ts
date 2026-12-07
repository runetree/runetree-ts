// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {createValidError} from "../util/error.js";

export function assertInstance(value: unknown, constructor: abstract new(...args: never[]) => unknown,
  required = false): void {
  if ((value instanceof constructor) !== required) {
    throw createValidError("instance.class", undefined, "assertClassInst");
  }
}
