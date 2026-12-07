// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import {getRegEx} from "../util/regex.js";
import {RuneTreeErrorCode, ruleError} from "../util/error.js";

const whitespace = getRegEx("whitespace");

/** Call after bounded text preflight. JSON.parse checks grammar; this scan keeps duplicate-name evidence. */
export function parseStrictJson(text: string): unknown {
  // Validate grammar first so tokens below can be scanned without a second JSON grammar.
  const parsed: unknown = JSON.parse(text), stack: Array<Set<string> | undefined> = [];
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === "{" || char === "[") {
      stack.push(char === "{" ? new Set<string>() : undefined);
    } else if (char === "}" || char === "]") {
      stack.pop();
    } else if (char === "\"") {
      const start = index;
      for (index += 1; index < text.length; index += 1) {
        if (text[index] === "\\") {
          index += 1; 
        } else if (text[index] === "\"") {
          break; 
        }
      }
      let after = index + 1;
      while (whitespace.test(text[after] ?? "") && after < text.length) {
        after += 1; 
      }
      if (text[after] === ":") {
        const name: string = JSON.parse(text.slice(start, index + 1)), keys = stack[stack.length - 1];
        if (keys?.has(name)) {
          throw ruleError(RuneTreeErrorCode.DUPLICATE_KEY, "json.duplicate-member");
        }
        keys?.add(name);
      }
    }
  }
  return parsed;
}
