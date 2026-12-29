// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {hasOwn, objectEntries, objectKeys} from "../core/aliases.js";
import {getRegEx} from "../util/regex.js";
import {internalChildren} from "../core/internal.js";
import {documentPath} from "./document-path.js";
import type {IRuneStructure} from "../global/global-interfaces.js";
import type {JDValue, Result, RuneDataJD} from "../core/interfaces.js";
import type {IRune, IRuneData, IRuneField, IRuneTree} from "../classes/class-interfaces.js";
import {DATAJD_WORDS, INDEXED_STAVE_PREFIX, ROOT_RUNE_NAME} from "../core/statics.js";
import {fieldValidator, runeIncrementalStructure} from "../runeset/rune-set-access.js";
import {createValidError, resultError, resultOk, RuneTreeError, RuneTreeErrorCode, validateCheck, ruleError,
  type ErrorArgs} from "../util/error.js";
import {childCardinalityError} from "../core/restrict.js";
import {isNil} from "../util/std-funcs.js";
import {registerStructuralSurface} from "./structural-trust.js";
import {assertRecordOwnData} from "../core/data-definition.js";
import {hasUniqKeys} from "../util/verify.js";

interface StructuralIdentity {
  readonly rune: number;
  readonly stave: string;
}
interface StructuralNode extends StructuralIdentity {
  readonly branches?: readonly StructuralIdentity[];
}

/**
 * The built-in checker for an rune, when neither the rune's structure validation nor the core
 * checker has been replaced (see Rune.$incrementalStructure). Callers may then use its incremental
 * checks; otherwise undefined, and callers validate the full proposed structure.
 */
export function incrementalStructure(rune: IRune | undefined): RuneStructure | undefined {
  // eslint-disable-next-line no-use-before-define
  return incrementalEnabled ? runeIncrementalStructure<RuneStructure>(rune) : undefined;
}

let incrementalEnabled = true;
/** Internal test hook: false forces the full-structure checks (differential tests). Not a package export. */
export function setIncrementalStructure(enabled: boolean): void {
  incrementalEnabled = enabled;
}

/** One structural or data problem: its rule ID and arguments. */
type StructureIssue = readonly [rule: string, args: ErrorArgs];

/** Record-shape rules keep the code record construction uses for them; every other issue is structural. */
const RECORD_SHAPE_PREFIX = "record.children.";

function throwStructureIssue(issue: StructureIssue | undefined): void {
  if (issue) {
    const code = issue[0].startsWith(RECORD_SHAPE_PREFIX) ? RuneTreeErrorCode.INVALID_JD : RuneTreeErrorCode.DATA_STRUCTURE;
    throw ruleError(code, issue[0], issue[1], {jdType: "RuneStructure", operation: "validStruct"});
  }
}

export class RuneStructure implements IRuneStructure {
  // Public paths require a leading slash or dot; either alone selects the root collection.
  dataByPath(document: IRuneTree, dataPath: string): Result<IRuneData | IRuneData[]> {
    const fail = (rule: string, args?: ErrorArgs, code: RuneTreeErrorCode = RuneTreeErrorCode.OPERATION_ILLEGAL): Result<IRuneData> =>
      resultError(ruleError(code, rule, args, {jdType: "RuneTree", operation: "dataByPath"}));
    let path: string;
    try {
      path = documentPath(dataPath);
    } catch (cause: unknown) {
      if (cause instanceof RuneTreeError) {
        return fail(cause.context.rule ?? "path.invalid", cause.context.args, cause.code);
      }
      throw cause;
    }
    if (path === "/") {
      return resultOk(document.data);
    }
    const segments = path.slice(1).split("/");
    let at = 0;
    const rootKey = segments[at];
    if (rootKey === undefined) {
      return fail("path.stave.missing", {path: dataPath});
    }
    let rtnData: IRuneData | undefined = document.data.find((entry) => entry.stave === rootKey);
    if (!rtnData) {
      return fail("path.stave.missing", {path: dataPath});
    }
    let parentPath = rootKey;
    for (at += 1; at < segments.length; at += 1) {
      const key = <string>segments[at],
        stave: string = rtnData.runeDefinition.childKeys === "indexed" && getRegEx("canonicalIndex").test(key)
          ? INDEXED_STAVE_PREFIX + key : key;
      rtnData = internalChildren<IRuneData>(rtnData)?.find((entry) => entry.stave === stave);
      if (!rtnData) {
        return fail("path.key.missing", {parent: parentPath, key});
      }
      parentPath += ("." + key);
    }
    return resultOk(rtnData);
  }

  isData(rune: IRune, record: RuneDataJD): boolean {
    const result = this.validateData(rune, record);
    return result.ok && result.value;
  }

  assertData(rune: IRune, record: RuneDataJD): boolean {
    const result = this.validateData(rune, record);
    if (!result.ok) {
      throw result.error;
    }
    if (!result.value) {
      throw createValidError("rune.data.check", undefined, "assertData");
    }
    return true;
  }

  validateData(rune: IRune, record: RuneDataJD): import("../core/interfaces.js").Result<boolean> {
    // Same identity and metadata rules as record construction, before the field checks (construction order).
    return validateCheck(() => {
      assertRecordOwnData(record);
      return this.#validData(rune, record, true);
    });
  }

  isStruct(rune: IRune, record: RuneDataJD, parentRef?: RuneDataJD): boolean {
    const result = this.validateStruct(rune, record, parentRef);
    return result.ok && result.value;
  }

  assertStruct(rune: IRune, record: RuneDataJD, parentRef?: RuneDataJD): boolean {
    const result = this.validateStruct(rune, record, parentRef);
    if (!result.ok) {
      throw result.error;
    }
    if (!result.value) {
      throw createValidError("rune.struct.check", undefined, "assertStruct");
    }
    return true;
  }

  validateStruct(rune: IRune, record: RuneDataJD, parentRef?: RuneDataJD): import("../core/interfaces.js").Result<boolean> {
    return validateCheck(() => this.#validStruct(rune, record, parentRef, true));
  }

  /** Capture resolved fields once for native record staging. */
  prepareRecordValidator(rune: IRune): (data: RuneDataJD) => void {
    const items = rune.fieldRefs,
      validators = new Map(Object.values(items).map((item) => [item, fieldValidator(item)]));
    return (data) => {
      this.#validData(rune, data, true, items, validators);
    };
  }

  /** Validate a complete affected neighborhood represented by identities and ordered edges. */
  assertStagedStructure(rune: IRune, node: StructuralNode, parent?: StructuralIdentity,
    verifiedCounts?: ReadonlyMap<number, number>): void {
    this.#validStruct(rune, node, parent, true, verifiedCounts);
  }

  /**
   * Incremental counterpart of `assertStruct` for appending one child to a parent whose current
   * structure is valid. Adding a child can only break the rules that involve that child: the parent
   * relationship, the indexed-key position, and the upper-bound cardinality of its rune. Lower bounds
   * and every other sibling are unaffected. Errors use the same text and order as the full check, so a
   * rejection reads the same as `assertStruct` on the proposed parent would.
   * @param parent identity of the node receiving the child (graph-zero identity for document roots)
   * @param parentRef identity of that node's own parent, as passed to `assertStruct`
   * @param childIndex position the child will take (the current number of children)
   * @param existingCount children of the same entity already present
   */
  assertChildAddition(rune: IRune, parent: StructuralIdentity, parentRef: StructuralIdentity | undefined,
    child: StructuralIdentity, childIndex: number, existingCount: number): void {
    let rtnErrs: StructureIssue[];
    if (rune.runeSet) {
      const parentEnt = parentRef ? rune.runeSet.getRune(parentRef.rune) : undefined,
        checkIndexing = rune.childKeys === "indexed",
        entRef = rune.branchRefs[child.rune];
      rtnErrs = [];
      this.#checkParentStructure(rune, parent, parentRef, parentEnt, checkIndexing, rtnErrs);
      if (rune.childIds?.indexOf(child.rune) === -1) {
        rtnErrs.push(["structure.child.not-allowed", {rune: rune.name, child: child.rune}]);
      }
      if (!entRef) {
        rtnErrs.push(["structure.child.unknown", {rune: rune.name, stave: child.stave}]);
      }
      if (checkIndexing && child.stave !== (INDEXED_STAVE_PREFIX + childIndex)) {
        rtnErrs.push(["structure.index.order", {stave: parent.stave, child: child.stave, expected: INDEXED_STAVE_PREFIX + childIndex}]);
      }
      if (entRef && (entRef.minCount > 0 || entRef.maxCount > 0)) {
        const error = childCardinalityError(entRef, existingCount + 1);
        if (error) {
          rtnErrs.push([error[0], {rune: rune.name, child: entRef.name, ...error[1]}]);
        }
      }
    } else {
      rtnErrs = [["structure.runeset.unavailable", {rune: rune.name}]];
    }
    throwStructureIssue(rtnErrs[0]);
  }

  #validData(rune: IRune, record: RuneDataJD, strict = false,
    items?: Record<string, IRuneField>, validators?: ReadonlyMap<IRuneField, ReturnType<typeof fieldValidator>>): boolean {
    const errorResults = this.#findDataErrors(rune, record, items, validators),
      rtnVal = errorResults.length === 0,
      first = errorResults[0];

    if (strict && first) {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, first[0], {rune: rune.name, ...first[1]},
        {jdType: "RuneStructure", operation: "validData"});
    }

    return rtnVal;
  }

  #validStruct(rune: IRune, record: StructuralNode, parentRef: StructuralIdentity | undefined,
    strict = false, verifiedCounts?: ReadonlyMap<number, number>): boolean {
    const errorResults = this.#findStructErrors(rune, record, parentRef, verifiedCounts),
      rtnVal = errorResults.length === 0;

    if (strict) {
      throwStructureIssue(errorResults[0]);
    }

    return rtnVal;
  }

  #findDataErrors(rune: IRune, dataJD: RuneDataJD, fieldRefs = rune.fieldRefs,
    validators?: ReadonlyMap<IRuneField, ReturnType<typeof fieldValidator>>): StructureIssue[] {
    const rtnErrStrs: StructureIssue[] = [];
    for (const key of objectKeys(dataJD)) {
      if (!DATAJD_WORDS.includes(key) && !hasOwn(fieldRefs, key)) {
        throw ruleError(RuneTreeErrorCode.INVALID_JD, "record.field.undeclared", {key, rune: rune.name},
          {jdType: "RuneStructure", operation: "validData", runeName: rune.name, runeId: rune.id});
      }
    }
    for (const fieldRef of Object.values(fieldRefs)) {
      const key = fieldRef.key,
        // Own fields only: inherited members such as toString are not record values.
        possibleValue = hasOwn(dataJD, key) ? dataJD[key] : undefined,
        isPresent = !isNil(possibleValue),
        actualValue: JDValue = isPresent ? <JDValue>possibleValue : false,
        isRequired = fieldRef.required,
        isValid = (isPresent) ? (validators?.get(fieldRef) ?? fieldValidator(fieldRef)).isValue(actualValue) : false;

      if (isRequired && !isPresent) {
        rtnErrStrs.push(["record.field.required", {key, type: fieldRef.type}]);
      } else if (isRequired && isPresent && !isValid) {
        rtnErrStrs.push(["record.field.invalid", {key, type: fieldRef.type}]);
      } else if (!isRequired && isPresent && !isValid) {
        rtnErrStrs.push(["record.field.invalid", {key, type: fieldRef.type}]);
      }
    }
    return rtnErrStrs;
  }

  #findStructErrors(rune: IRune,
    dataJD: StructuralNode,
    parentData: StructuralIdentity | undefined,
    verifiedCounts?: ReadonlyMap<number, number>): StructureIssue[] {
    if (!rune.runeSet) {
      return [["structure.runeset.unavailable", {rune: rune.name}]];
    }
    const rtnErrs: StructureIssue[] = [], childPresent: Record<number | string, number> = {},
      parentEnt = parentData ? rune.runeSet.getRune(parentData.rune) : undefined,
      checkIndexing = rune.childKeys === "indexed";
    for (const childRef of Object.values(rune.branchRefs)) {
      childPresent[childRef.id] = verifiedCounts?.get(childRef.id) ?? 0;
    }
    this.#checkParentStructure(rune, dataJD, parentData, parentEnt, checkIndexing, rtnErrs);
    this.#checkChildStructure(rune, dataJD, checkIndexing, childPresent, rtnErrs, verifiedCounts !== undefined);
    this.#checkChildCardinality(rune, childPresent, rtnErrs);

    return rtnErrs;
  }

  #checkParentStructure(rune: IRune, dataJD: StructuralNode, parentData: StructuralIdentity | undefined,
    parentEnt: IRune | undefined, checkIndexing: boolean, rtnErrs: StructureIssue[]): void {
    // The generated graph-zero rune represents the document itself and has
    // no runtime parent. Its children still require normal structure checks.
    const isDocumentRoot = rune.id === 0 && rune.name === ROOT_RUNE_NAME
            && dataJD.rune === 0 && dataJD.stave === ROOT_RUNE_NAME;
    if (!parentData && !isDocumentRoot && rune.parentIds.indexOf(0) === -1) {
      rtnErrs.push(["structure.parent.required", {rune: rune.name}]);
    } else if (parentData && !parentEnt) {
      rtnErrs.push(["structure.parent.unknown", {rune: rune.name, parent: parentData.rune}]);
    } else if (parentEnt && rune.parentIds.indexOf(parentEnt.id) === -1) {
      rtnErrs.push(["structure.parent.not-allowed", {rune: rune.name, parent: parentEnt.name}]);
    } else if (parentEnt && (!parentEnt.childIds || parentEnt.childIds.indexOf(rune.id) === -1)) {
      rtnErrs.push(["structure.parent.child", {parent: parentEnt.name, rune: rune.name}]);
    }
    if (checkIndexing && !rune.childIds?.length) {
      rtnErrs.push(["structure.indexed.children", {rune: rune.name}]);
    }

  }

  #checkChildStructure(rune: IRune, dataJD: StructuralNode, checkIndexing: boolean,
    childPresent: Record<number | string, number>, rtnErrs: StructureIssue[], countsVerified = false): void {
    // The definition getters return copies; read them once, not once per child.
    const branches = dataJD.branches ?? [], {branchRefs, childIds} = rune;
    // Sibling staves are unique, as record construction requires (assertDataJD).
    if (branches.length > 1 && !hasUniqKeys(<RuneDataJD[]><unknown>branches, true)) {
      rtnErrs.push(["record.children.duplicate", {stave: dataJD.stave}]);
    }
    for (const [idx, childItem] of branches.entries()) {
      const entRef = branchRefs[childItem.rune];
      if (childIds?.indexOf(childItem.rune) === -1) {
        rtnErrs.push(["structure.child.not-allowed", {rune: rune.name, child: childItem.rune}]);
      }
      if (entRef) {
        if (!countsVerified && (entRef.minCount > 0 || entRef.maxCount > 0)) {
          let childRefIdx: number | undefined = childPresent[childItem.rune];
          if (childRefIdx) {
            childPresent[childItem.rune] = childRefIdx + 1;
          } else {
            childPresent[childItem.rune] = 1;
          }
        }
      } else {
        rtnErrs.push(["structure.child.unknown", {rune: rune.name, stave: childItem.stave}]);
      }
      if (checkIndexing && childItem.stave !== (INDEXED_STAVE_PREFIX + idx)) {
        rtnErrs.push(["structure.index.order", {stave: dataJD.stave, child: childItem.stave, expected: INDEXED_STAVE_PREFIX + idx}]);
      }
    }

  }

  #checkChildCardinality(rune: IRune, childPresent: Record<number | string, number>, rtnErrs: StructureIssue[]): void {
    for (const [runeId, totals] of objectEntries(childPresent)) {
      const childEnt = rune.branchRefs[runeId];
      if (childEnt && childEnt.parentIds.includes(rune.id)) {
        const error = childCardinalityError(childEnt, totals);
        if (error) {
          rtnErrs.push([error[0], {rune: rune.name, child: childEnt.name, ...error[1]}]);
        }
      }

    }
  }

}

/** Private stateless checker; no application configuration or retained documents. */
export const builtinStructure = new RuneStructure();

registerStructuralSurface(RuneStructure.prototype);

const originalAssertStruct = RuneStructure.prototype.assertStruct,
  originalValidateStruct = RuneStructure.prototype.validateStruct;
export function builtinStructureCurrent(core: RuneStructure): boolean {
  return core.assertStruct === originalAssertStruct && core.validateStruct === originalValidateStruct;
}
