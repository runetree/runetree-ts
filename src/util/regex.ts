// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0


import {RuneTreeErrorCode, ruleError} from "./error.js";

export const getRegEx = (regExName: string): RegExp => {
  let rtnRegEx: RegExp | undefined;

  switch(regExName) {

    // Key pattern for a data.stave and field.key, and rune.name
    // while semi-restrictive, provides for best range/flexibility
    //
    // 2–64 characters; starts with a letter, _ or $.
    // __proto__, constructor and prototype are reserved (prototype-sensitive in JavaScript runtimes).
    // Middle characters may also include digits and hyphens;
    // the final character cannot be a hyphen.

    case "key":
      rtnRegEx = /^(?!(?:__proto__|constructor|prototype)$)[A-Za-z_$][A-Za-z0-9\-_$]{0,62}[A-Za-z0-9_$]$/;
      break;

    case "rtjFileName":
      // Filename utility (.txt/.json/.rtj), not document metadata policy; Unicode mode excludes unpaired surrogates.
      // Also rejected for Windows compatibility: reserved device base names (CON, PRN, AUX, NUL,
      // COM0-9, LPT0-9; case-insensitive, including "con.backup.json" forms), a leading space, a
      // base of only dots/spaces, and a base ending in a dot or space.
      // eslint-disable-next-line no-control-regex
      rtnRegEx = /^(?!(?:[Cc][Oo][Nn]|[Pp][Rr][Nn]|[Aa][Uu][Xx]|[Nn][Uu][Ll]|[Cc][Oo][Mm][0-9]|[Ll][Pp][Tt][0-9])\.)(?! )(?![. ]+\.(?:txt|json|rtj)$)([^\x00-\x1F!"$'\\(\\)*,\\/:;<>\\?\\[\\\]\\{\\|\\}\x7F\uD800-\uDFFF]+)(?<![. ])\.(txt|json|rtj)$/u;
      break;
      // Canonical unpadded Base64url encoding of 128 UUID bits.
    case "uuidData":
      rtnRegEx = /^[A-Za-z0-9_-]{21}[AQgw](?![\s\S])/;
      break;
    case "uuid":
      // UUIDv4 with RFC variant bits, plus the nil placeholder.
      rtnRegEx = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000)(?![\s\S])/i;
      break;
      // Well-formed BCP 47 language tag (RFC 5646 section 2.1, "langtag" or "privateuse"); grandfathered
      // tags are not accepted and no registry lookup is made. Case-insensitive; see normalizeLanguage().
      // language(-extlang) | -script | -region | -variant* | -extension* | -privateuse
    case "lang":
      rtnRegEx = /^(?:(?:[a-z]{2,3}(?:-[a-z]{3}){0,3}|[a-z]{4,8})(?:-[a-z]{4})?(?:-(?:[a-z]{2}|\d{3}))?(?:-(?:[a-z\d]{5,8}|\d[a-z\d]{3}))*(?:-[a-wyz\d](?:-[a-z\d]{2,8})+)*(?:-x(?:-[a-z\d]{1,8})+)?|x(?:-[a-z\d]{1,8})+)(?![\s\S])/i;
      break;
    case "uuid-v7":
      rtnRegEx = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      break;
    case "lineBreak":
      rtnRegEx = /[\r\n]/;
      break;
    case "whitespace":
      rtnRegEx = /\s/;
      break;
    case "documentPathPrefix":
      rtnRegEx = /^[./]/;
      break;
    case "documentPathSeparator":
      rtnRegEx = /[./]/;
      break;
    case "trailingSlashes":
      rtnRegEx = /\/+$/;
      break;
    case "numericPathSegment":
      rtnRegEx = /(?:^|\/)(?:0|[1-9][0-9]*)(?:\/|$)/;
      break;
    case "canonicalIndex":
      rtnRegEx = /^(0|[1-9][0-9]*)$/;
      break;
    case "languageScript":
      rtnRegEx = /^[a-z]{4}$/;
      break;
    default:
    // deliberately no default
  }
  if(!rtnRegEx) {
    throw ruleError(RuneTreeErrorCode.INT_VALIDATOR, "internal.regex.missing", {name: regExName}, {operation: "getRegEx"});
  }
  return rtnRegEx;
};
