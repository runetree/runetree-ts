// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {getRegEx} from "../util/regex.js";
import {DATA_PATH_MAX} from "../core/statics.js";
import {RuneTreeErrorCode, ruleError} from "../util/error.js";

/** Convert a public document path to the canonical leading-slash address; root becomes "/". */
export function documentPath(path: string): string {
  if (typeof path !== "string" || !getRegEx("documentPathPrefix").test(path)) {
    throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "path.start");
  }
  if (path.length > DATA_PATH_MAX) {
    throw ruleError(RuneTreeErrorCode.PROCESSING_LIMIT, "limit.path", {max: DATA_PATH_MAX});
  }
  if (path === "." || path === "/") {
    return "/";
  }
  const segments = path.slice(1).split(getRegEx("documentPathSeparator"));
  if (segments.some((segment) => !segment)) {
    throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "path.segment");
  }
  return "/" + segments.join("/");
}
