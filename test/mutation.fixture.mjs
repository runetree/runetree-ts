// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {storageConstructor} from "../src/core/internal.ts";
import {prepareOwnedMutation} from "../src/tree/mutations.ts";

const StoredOwner = storageConstructor(class {}, 0);
const owner = new StoredOwner();

export function prepareMutation(details, guard, apply) {
  return prepareOwnedMutation(owner, details, guard, apply);
}
