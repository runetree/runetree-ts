// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {defineProperty, getOwnPropertyDescriptor, getPrototypeOf, hasOwn, isArray, objectKeys} from "../core/aliases.js";
import {
  hasOwnInputKeys,
  INTERNAL_ADD_CHILD,
  INTERNAL_ASSERT_CHILD_INDEX,
  INTERNAL_CHILD_INDEX,
  INTERNAL_CHILDREN,
  INTERNAL_DEPTH,
  INTERNAL_PARENT_REF,
  STORAGE_ASSERT,
  STORAGE_SNAPSHOT,
  storageConstructor,
  STORED_INPUT,
  bindChildList
} from "../core/internal.js";
import {assertRTData, normalizeDataInput, dataToRTJD, resolveSymbolicRuneInput} from "../io/rtj-data.js";
import {
  DEFAULT_PROCESSING_LIMITS,
  detachPreflighted,
  limitsFor,
  measureProcessing,
  type ProcessingUsage
} from "../io/processing-limits.js";
import {
  assertStructuralGrant,
  currentAuthorityLimits,
  grantCurrentScope,
  revokeStructuralAuthority,
  runWithStructuralAuthority
} from "../core/structural-authority.js";
import {Rune} from "./rune.js";
import {assertInstance} from "../core/instance-checks.js";
import {captureSubtree, subscribeStave} from "../tree/observation.js";
import {nodeRestorers, restorationOwners} from "../tree/restoration-state.js";
import {editableRuneKeys, fieldValidator, isSharedRuneSet, runeField} from "../runeset/rune-set-access.js";
import {prepareFieldMutation, preparePrivateFieldMutation} from "../tree/field-candidate.js";
import {candidateGuard, constructFreshNode} from "../tree/node-factory.js";
import {
  advanceMutationVersion,
  commitMutation,
  type MetadataChange,
  mutationGuard,
  type PreparedMutation,
  type ReindexedChild,
  RuneMutation,
  type StoredMutationDetails
} from "../tree/mutations.js";
import {attachLazySnapshot} from "../tree/mutation-snapshot.js";
import {
  type Info,
  type JDValue,
  type Result,
  type RuneDataInput,
  type RuneDataJD,
  type RuneDataPatch,
  type RuneDataPatchJD,
  type WalkContext
} from "../core/interfaces.js";
import {copyFieldsJD, copyInfoJD, createInfoJD} from "../util/immutables.js";

import {cloneJsonExact, initInfo} from "../util/verify.js";
import {validateRecordIdentity} from "../core/restrict.js";
import {DATAJD_WORDS, INDEXED_STAVE_PREFIX} from "../core/statics.js";
import {isInfoInput, isRuneStoreValue} from "../core/validators.js";
import {asStoredRuneValidator, type IRune, type IRuneData} from "./class-interfaces.js";
import {incrementalStructure} from "../tree/structure.js";
import {UUID, isNil, jsonEqual} from "../util/std-funcs.js";
import {createValidError, resultError, resultErrorOrThrow, resultOk, RuneTreeError, RuneTreeErrorCode, ruleError,
  type ErrorArgs} from "../util/error.js";
import {assertDataJD, cloneFieldValue, type NodeErrorFactory, snapshotBatch, validateFields} from "./data-fields.js";
import {filterNodes, findNode} from "../tree/query.js";
import {registerStructuralSurface} from "../tree/structural-trust.js";
import {
  buildChildIndex,
  type ChildIndex,
  childIndexChecksEnabled,
  reIndexRuneData,
  SCAN_LOOKUP_MAX,
  validateDelete,
  verifyChildIndex
} from "./data-branches.js";

export {reIndexRuneData, setChildIndexChecks, validateDelete} from "./data-branches.js";

let dataViewGetter: (() => unknown) | undefined;


export class RuneData implements IRuneData {
  static {
    bindChildList((node) => (#branches in node ? node.#branches : undefined));
  }

  readonly #storedInput: boolean;
  #rtIdx: number = 0;
  #rune: number;
  #stave: string;
  #depth: number = 0;
  #rtInfo: Info | undefined;
  #parentRef: RuneData | undefined;

  #branches: RuneData[] | undefined;
  #childByKey: Map<string, RuneData> | undefined;
  #countByRune: Map<number, number> | undefined;
  #data: RuneDataJD; // internal mutable central reference
  #runeRef: IRune;

  constructor(input: RuneDataJD, rune: IRune, parent?: RuneData);
  constructor(inData: RuneDataJD | RuneDataJD, runeRef: IRune, parentRef?: RuneData | undefined, storage?: typeof STORED_INPUT) {
    this.#storedInput = storage === STORED_INPUT;
    if (!this.#storedInput && !hasOwnInputKeys(inData, "stave", "rune")) {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, "record.identity.missing");
    }
    const limits = currentAuthorityLimits() ?? (parentRef ? limitsFor(parentRef) : DEFAULT_PROCESSING_LIMITS);
    try {
      measureProcessing(inData, limits, "record", parentRef ? parentRef.depth + 1 : 0);
    } catch (cause: unknown) {
      if (cause instanceof RuneTreeError) {
        if (cause.code === RuneTreeErrorCode.PROCESSING_LIMIT) {
          throw cause;
        }
        if (cause.code === RuneTreeErrorCode.DATA_STRUCTURE) {
          throw this.#operationError(RuneTreeErrorCode.OPERATION_ILLEGAL, "record.copy", undefined,
            "new RuneData", [runeRef?.name],
            ruleError(RuneTreeErrorCode.JSON_CONVERSION, "record.value.ordinary", undefined, {operation: "new RuneData"}, cause));
        }
        throw cause;
      }
      throw this.#operationError(RuneTreeErrorCode.OPERATION_ILLEGAL, "record.limits.check", undefined,
        "new RuneData", [runeRef?.name], cause);
    }

    if (!this.#storedInput) {
      assertRTData(inData);
    }
    const normalizedData = normalizeDataInput(inData);
    try {
      RuneData[STORAGE_ASSERT](normalizedData);
      this.#runeRef = this.#confirmRune(runeRef, normalizedData);
      assertInstance(normalizedData, RuneData, false);
    } catch (cause: unknown) {
      throw this.#operationError(RuneTreeErrorCode.OPERATION_ILLEGAL, "record.init", undefined,
        "new RuneData", [normalizedData.stave, runeRef.name], cause);
    }

    let workData: RuneDataJD;
    try {
      workData = cloneJsonExact(normalizedData, "RuneDataJD");
    } catch (cause: unknown) {
      throw this.#operationError(RuneTreeErrorCode.OPERATION_ILLEGAL, "record.copy", undefined,
        "new RuneData", [normalizedData.stave, runeRef.name], cause);
    }
    if (this.#runeRef.dataInfo) {
      this.#rtInfo = (workData.rtInfo && isInfoInput(workData.rtInfo, true))
        ? initInfo(copyInfoJD(workData.rtInfo), true)
        : createInfoJD(workData.stave, true);
    }
    this.#data = copyFieldsJD(workData);
    this.assertInitialFields(this.#data);
    this.#rune = this.#data.rune;
    this.#stave = this.#data.stave;
    this.#parentRef = parentRef;
    if (parentRef) {
      this.#depth = parentRef.depth + 1;
    }
    grantCurrentScope(this);
    nodeRestorers.set(this, (state) => {
      // Children have their own restoration entries: never clone an entire descendant tree per node.
      const {branches: _branches, ...local} = state.data,
        data = <RuneDataJD>structuredClone(local), info = data.rtInfo ? copyInfoJD(data.rtInfo) : undefined;
      delete data.rtInfo;
      const {parent, children, depth, index} = state;
      return () => {
        // A restored key, rune or parent changes what the old and new parents' indexes describe.
        if (this.#parentRef) {
          this.#parentRef.#invalidateChildIndex();
        }
        if (parent) {
          parent.#invalidateChildIndex();
        }
        this.#data = data;
        this.#rune = data.rune;
        this.#stave = data.stave;
        this.#rtInfo = info;
        this.#parentRef = parent;
        this.#replaceBranches(children);
        this.#depth = depth;
        this.#rtIdx = index;
        advanceMutationVersion(this);
      };
    });
  }

  get index(): number {
    return this.#rtIdx;
  }

  get [INTERNAL_CHILD_INDEX](): number {
    return this.#rtIdx;
  }

  set [INTERNAL_CHILD_INDEX](value: number) {
    assertStructuralGrant(this, "allowIndex", "setIndex");
    this.#rtIdx = value;
  }

  get stave(): string {
    return this.#stave;
  }

  get rune(): string {
    return this.#runeRef.name;
  }

  get runeId(): number {
    return this.#rune;
  }

  get parent(): RuneData | null {
    return this.#parentRef ?? null;
  }

  get root(): RuneData {
    let curr = this.#parentRef;
    if (!curr) {
      return this;
    }
    while (curr.#parentRef) {
      curr = curr.#parentRef;
    }
    return curr;
  }

  get isRoot(): boolean {
    return this.#parentRef === undefined;
  }

  get isLeaf(): boolean {
    return !this.#branches || this.#branches.length === 0;
  }

  subscribe(listener: () => void, options?: {children?: boolean}): () => void {
    return subscribeStave(this, listener, options?.children === true);
  }

  *ancestors(): IterableIterator<RuneData> {
    let curr = this.#parentRef;
    while (curr) {
      yield curr;
      curr = curr.#parentRef;
    }
  }

  siblings(includeSelf = false): RuneData[] {
    if (!this.#parentRef) {
      return includeSelf ? [this] : [];
    }
    const kids = this.#parentRef.branches;
    return includeSelf ? kids : kids.filter((c) => c !== this);
  }

  isRune(rune: number | string): boolean {
    return typeof rune === "number" ? this.#rune === rune : this.#runeRef.name === rune;
  }

  walk(visitor: (node: RuneData, context: WalkContext) => void | false, order: "pre" | "post" = "pre"): void {
    let skipped = false;
    const context: WalkContext = {
      depth: this.#depth,
      parent: this.#parentRef ?? null,
      skip() {
        skipped = true;
      }
    };
    if (order === "pre") {
      const res = visitor(this, context);
      if (res !== false && !skipped) {
        if (this.#branches) {
          for (const child of this.#branches) {
            child.walk(visitor, order);
          }
        }
      }
    } else {
      if (this.#branches) {
        for (const child of this.#branches) {
          child.walk(visitor, order);
        }
      }
      visitor(this, context);
    }
  }

  filter(predicate: (node: RuneData) => boolean): RuneData[] {
    return filterNodes((visitor) => this.walk(visitor), predicate);
  }

  /** The first node, in pre-order (the order `filter` returns), for which `predicate` is true. */
  find(predicate: (node: RuneData) => boolean): RuneData | undefined {
    return findNode((visitor) => this.walk(visitor), predicate);
  }

  findAll(rune: number | string): RuneData[] {
    return this.filter((node) => node.isRune(rune));
  }

  get branches(): RuneData[] {
    return this.#branches ? [...this.#branches] : [];
  }

  get rtInfo(): Info | undefined {
    return (this.#rtInfo) ? {...this.#rtInfo} : undefined;
  }
  get data(): RuneDataJD {
    return this.#storedInput ? <RuneDataJD><unknown>structuredClone(this.#data) : this.toRTJ();
  }

  get runeDefinition(): IRune {
    return this.#runeRef;
  }

  get path(): string {
    let rtnStr = this.#stave,
      parentRef: RuneData | undefined = <RuneData>this.#parentRef;
    while (parentRef) {
      rtnStr = parentRef.stave + "/" + rtnStr;
      parentRef = parentRef[INTERNAL_PARENT_REF];
    }
    return "/" + rtnStr;
  }

  get depth() {
    return this.#depth;
  }
  // Structural update: Exposes direct depth mutation outside the public editing methods.
  get [INTERNAL_DEPTH](): number {
    return this.#depth;
  }

  set [INTERNAL_DEPTH](value: number) {
    assertStructuralGrant(this, "allowDepth", "setDepth");
    advanceMutationVersion(this);
    this.#depth = value;
  }

  get hasBranches(): boolean {
    return Boolean(this.#branches && this.#branches?.length > 0);
  }

  getKey(dataKey: string): Result<JDValue | undefined> {
    const fieldRef = runeField(this.fieldValidationRune, dataKey);
    if (!fieldRef) {
      return resultError(this.#operationError(RuneTreeErrorCode.MISSING_REFERENCE,
        "field.undeclared", {key: dataKey}, "getKey", [dataKey]));
    }
    try {
      return resultOk(cloneFieldValue(this.#data[dataKey]));
    } catch (cause: unknown) {
      return resultError(this.#operationError(RuneTreeErrorCode.OPERATION_FAILED,
        "field.snapshot", {key: dataKey}, "getKey", [dataKey], cause));
    }
  }

  // Field deletion: Public edit boundary; required keys are rejected and absent keys are no-ops.
  deleteKey(dataKey: string): Result<boolean> {
    return this.executeMutation("deleteKey", () => this.prepareDeleteKey(dataKey));
  }

  setKey(dataKey: string, value: JDValue | undefined): Result<boolean> {
    return this.executeMutation("setKey", () => this.prepareSetKey(dataKey, value));
  }

  // Update validates data on input and if in-valid the whole update
  // dataJD values overwrite ALL values existing or not depending on Rune
  //
  // overwrite = true;  will remove all previous keys and validate on the entire new object
  // overwrite = false; will update and validate only on the keys provided
  //
  // Batch update: Validate all affected fields before applying one public edit; overwrite may remove existing values.
  updateKeys(data: RuneDataPatch, overwrite?: boolean): Result<boolean>;
  updateKeys(inDataJD: RuneDataJD | RuneDataPatchJD, overwrite = false): Result<boolean> {
    return this.executeMutation("updateKeys", () => this.prepareUpdateKeys(inDataJD, overwrite));
  }

  getBranch(childRef: string | number): Result<IRuneData> {
    let rtnIData: IRuneData | undefined;

    if (this.#branches) {
      if (typeof childRef === "number" && Number.isInteger(childRef) && childRef >= 0) {
        const atPosition = this.#branches[childRef];
        rtnIData = atPosition?.[INTERNAL_CHILD_INDEX] === childRef ? atPosition
          : this.#branches.find((entry) => entry[INTERNAL_CHILD_INDEX] === childRef);
      } else if (typeof childRef === "string") {
        rtnIData = this.#findChild(childRef);
      }
    }

    return rtnIData ? resultOk(rtnIData) : resultError(this.#operationError(
      RuneTreeErrorCode.MISSING_REFERENCE, "record.child.missing", {key: childRef},
      "getChild", ["branches", childRef]));
  }

  // Child addition: Build and validate a detached subtree before inserting it into the live parent.
  addBranch(data: RuneDataInput): Result<IRuneData>;
  addBranch(dataJD: RuneDataJD | RuneDataInput): Result<IRuneData> {
    return this.executeMutation("addChild", () => {
      try {
        measureProcessing(dataJD, limitsFor(this), "record", this.depth + 2);
        if (!this.#storedInput) {
          assertRTData(dataJD);
        }
        const normalized = normalizeDataInput(detachPreflighted(dataJD));
        if (this.#runeRef.childKeys === "indexed" && normalized.stave === "rtIdxN") {
          // The append convenience assigns the stave, so a caller cannot supply metadata naming it.
          if (hasOwn(normalized, "rtInfo")) {
            throw this.#operationError(RuneTreeErrorCode.OPERATION_ILLEGAL, "record.child.append-info", undefined,
              "addChild", [this.path]);
          }
          normalized.stave = INDEXED_STAVE_PREFIX + (this.#branches?.length ?? 0);
        }
        resolveSymbolicRuneInput(this.constructionRuneSet, normalized);
        return this.prepareAddBranch(normalized);
      } catch (cause: unknown) {
        return resultError(cause instanceof RuneTreeError ? cause : ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "record.child.invalid",
          undefined, undefined, cause));
      }
    });
  }

  // Edit delegation: Prepare child fields inside one enclosing public update operation.
  updateBranch(childRef: string | number, data: RuneDataPatch, overwrite?: boolean): Result<boolean>;
  updateBranch(childRef: string | number, dataJD: RuneDataJD | RuneDataPatchJD, overwrite = false): Result<boolean> {
    return this.executeMutation("updateChild", () => this.prepareUpdateBranch(childRef, dataJD, overwrite));
  }
  // Child deletion: Preserve removed subtree and position for undo, then detach and reindex remaining siblings.
  deleteBranch(childRef: string | number): Result<IRuneData> {
    return this.executeMutation("deleteChild", () => this.prepareDeleteBranch(childRef));
  }

  getBranchStaves(): string[] {
    let rtnAry: string[] = [];
    if (this.#branches) {
      rtnAry = this.#branches.map((entry) => entry.stave);
    }
    return rtnAry;
  }

  isValid(): boolean {
    let rtnVal = (this.#runeRef) ? asStoredRuneValidator(this.#runeRef).isData(this.#data) : false,
      curJDStruct: RuneDataJD,
      overparentJD: RuneDataJD | undefined;
    const checkChildJD = (childJD: RuneDataJD, parentJD: RuneDataJD | undefined) => {
      const entRef = this.#runeRef.runeSet.getRune(childJD.rune);
      rtnVal = (entRef) ? asStoredRuneValidator(entRef).isData(childJD) : false;
      if (entRef && rtnVal) {
        rtnVal = asStoredRuneValidator(entRef).isStruct(childJD, parentJD);
        if (rtnVal && childJD.branches && childJD.branches.length > 0) {
          for (const subChild of childJD.branches) {
            checkChildJD(subChild, childJD);
            if (!rtnVal) {
              break;
            }
          }
        }
      }
    };
    if (rtnVal) {
      curJDStruct = this[STORAGE_SNAPSHOT](true);
      overparentJD = (this.#parentRef) ? this.#parentRef.#storageDataView() : undefined;
      rtnVal = asStoredRuneValidator(this.#runeRef).isStruct(curJDStruct, overparentJD);
      if (rtnVal && curJDStruct.branches && curJDStruct.branches.length > 0) {
        for (const dataChildJD of curJDStruct.branches) {
          checkChildJD(dataChildJD, curJDStruct);
          if (!rtnVal) {
            break;
          }
        }
      }
    }
    return rtnVal;
  }

  [captureSubtree](withBranches = true): RuneDataJD {
    // Field values are privately owned and replaced by writes. Copy the mutable record shell and metadata.
    const data = {...this.#data, rune: this.#rune, stave: this.#stave},
      info = this.#rtInfo && copyInfoJD(this.#rtInfo),
      branches = withBranches && this.#branches?.map((child) => child[captureSubtree]());
    return {
      ...data,
      ...(info ? {rtInfo: info} : {}),
      ...(branches && branches.length ? {branches} : {})
    };
  }

  [STORAGE_SNAPSHOT](withBranches: boolean = false): RuneDataJD {
    return this.#snapshot(withBranches, true);
  }

  toRTJ(withBranches: boolean = false): RuneDataJD {
    return this.#snapshot(withBranches, false);
  }

  toJSON(): RuneDataJD {
    return this.toRTJ(true);
  }

  get [INTERNAL_CHILDREN](): RuneData[] | undefined {
    return this.#branches ? [...this.#branches] : undefined;
  }

  // Construction attachment: Internal child insertion used during tree building; distinguish baseline assembly from runtime edits.
  [INTERNAL_ADD_CHILD](child: RuneData) {
    assertStructuralGrant(this, "allowAttach", "addChild");
    if (this.#runeRef.childIds?.indexOf(child.runeId) !== -1) {
      if (this.#childIndex().byKey.has(child.stave)) {
        throw this.#operationError(RuneTreeErrorCode.OPERATION_ILLEGAL,
          "record.child.exists", {stave: child.stave},
          "addChild" , [this.path]);
      }
      child[INTERNAL_PARENT_REF] = this;
      // Construction state: Attach a built child without runtime metadata propagation.
      advanceMutationVersion(this);
      this.#attachChild(child);
    }
  }

  /** Internal consistency check: indexes and positions must match the child list exactly. */
  [INTERNAL_ASSERT_CHILD_INDEX](): void {
    verifyChildIndex(this.#branches ?? [], this.#childByKey && this.#countByRune
      ? {byKey: this.#childByKey, counts: this.#countByRune} : undefined, this.path);
  }

  get [INTERNAL_PARENT_REF](): RuneData | undefined {
    return (this.#parentRef) ? <RuneData>this.#parentRef : undefined;
  }

  // Structural update: Reparent or detach a subtree and recalculate descendant depths.
  set [INTERNAL_PARENT_REF](inParent: RuneData | undefined) {
    assertStructuralGrant(this, "allowReparent", "setParentRef");
    if (!this.#runeRef) {
      throw this.#operationError(
        RuneTreeErrorCode.MISSING_REFERENCE,
        "record.parent.rune-missing", {path: this.path},
        "parentRef",
        [this.path]
      );
    }

    if (inParent) {
      assertInstance(
        inParent, RuneData, true
      );
      if (inParent === this) {
        throw this.#operationError(
          RuneTreeErrorCode.OPERATION_ILLEGAL,
          "record.parent.self", undefined,
          "parentRef",
          [this.path]
        );
      }
      for (let anc: RuneData | undefined = inParent; anc; anc = anc[INTERNAL_PARENT_REF]) {
        if (anc === this) {
          throw this.#operationError(
            RuneTreeErrorCode.OPERATION_ILLEGAL,
            "record.parent.cycle", undefined,
            "parentRef",
            [this.path]
          );
        }
      }
    }
    // Structural commit: Change runtime parent ownership; depth changes belong to this operation.
    advanceMutationVersion(this);
    this.#parentRef = inParent;
    this.#updateSubtreeDepth(inParent ? inParent.depth + 1 : 0);
  }

  protected prepareDeleteKey(dataKey: string): Result<PreparedMutation<boolean>> {
    try {
      const fieldRef = runeField(this.fieldValidationRune, dataKey);
      if (!fieldRef) {
        return resultError(this.#operationError(RuneTreeErrorCode.MISSING_REFERENCE,
          "field.undeclared", {key: dataKey}, "delKey", [this.path]));
      }
      if (fieldRef.required) {
        return resultError(this.#operationError(RuneTreeErrorCode.REQUIRED_VALUE,
          "field.required.remove", {key: dataKey}, "delKey", [this.path]));
      }
      const changed = hasOwn(this.#data, dataKey),
        before: RuneDataJD = {rune: this.runeId, stave: this.stave};
      if (changed) {
        before[dataKey] = cloneFieldValue(this.#data[dataKey]);
      }
      const after = {...before};
      delete after[dataKey];
      return resultOk(this.#prepareChange(RuneMutation.DELETE_KEY, before, after, () => {
        if (changed) {
          delete this.#data[dataKey];
        }
        return resultOk(changed);
      }, changed, {key: dataKey}));

    } catch (cause: unknown) {
      return resultErrorOrThrow(cause);
    }
  }

  protected prepareSetKey(dataKey: string, value: JDValue | undefined): Result<PreparedMutation<boolean>> {
    try {
      const fieldRef = runeField(this.fieldValidationRune, dataKey);
      if (!fieldRef) {
        return resultError(this.#operationError(RuneTreeErrorCode.MISSING_REFERENCE,
          "field.undeclared", {key: dataKey}, "setKey", [this.path]));
      }
      if (DATAJD_WORDS.indexOf(dataKey) !== -1) {
        return resultError(this.#operationError(RuneTreeErrorCode.OPERATION_ILLEGAL,
          "field.reserved", {key: dataKey}, "setKey", [this.path]));
      }

      let inValue: JDValue | undefined, isValid;
      try {
      // Input transformation: Capture the normalized stored value for replay rather than rerunning this callback.
        measureProcessing(value, limitsFor(this), "value", 0, true);
        // Copy once before validation: a Proxy could otherwise return a different value when it is stored.
        inValue = fieldValidator(fieldRef).input(cloneFieldValue(value));
      } catch (cause: unknown) {
        return resultError(this.#operationError(RuneTreeErrorCode.OPERATION_FAILED,
          "field.convert", {key: dataKey, type: fieldRef.type}, "setKey", [this.path], cause));
      }
      if (inValue === undefined) {
      // Edit delegation: Undefined normalized input becomes deletion; record only the resulting public operation.
        return this.prepareDeleteKey(dataKey);
      }
      if (!isRuneStoreValue(inValue)) {
        return resultError(this.#operationError(RuneTreeErrorCode.INVALID_JD,
          "field.value.accessor", {key: dataKey},
          "setKey", [this.path]
        ));
      }

      // Validators are extension callbacks. Give them a detached candidate so
      // validation cannot mutate the caller's value or the value we will store.
      const validationValue = cloneFieldValue(inValue);
      try {
      // Validation: Evaluate a detached assignment candidate before committing live storage.
        isValid = fieldValidator(fieldRef).isValue(validationValue);
      } catch (cause: unknown) {
        return resultError(this.#operationError(RuneTreeErrorCode.OPERATION_FAILED,
          "field.validate.threw", {key: dataKey, type: fieldRef.type}, "setKey", [this.path], cause));
      }

      if (!isValid) {
        return resultError(this.#operationError(RuneTreeErrorCode.OPERATION_FAILED,
          "field.value.invalid", {key: dataKey, type: fieldRef.type}, "setKey", [this.path]));
      }

      if (!isRuneStoreValue(validationValue)) {
        return resultError(this.#operationError(
          RuneTreeErrorCode.INVALID_JD,
          "field.value.json-after", {key: dataKey},
          "setKey",
          [this.path]
        ));
      }

      // State commit: Store the validated assignment; capture prior presence and value before this write.
      const stored = cloneFieldValue(inValue), before: RuneDataJD = {rune: this.runeId, stave: this.stave};
      if (hasOwn(this.#data, dataKey)) {
        before[dataKey] = cloneFieldValue(this.#data[dataKey]);
      }
      const after = {...before};
      after[dataKey] = stored;
      return resultOk(this.#prepareChange(RuneMutation.SET_KEY, before, after, () => {
        this.#data[dataKey] = stored;
        return resultOk(true);
      }, true, {key: dataKey}));

    } catch (cause: unknown) {
      return resultErrorOrThrow(cause);
    }
  }

  protected prepareUpdateKeys(inDataJD: RuneDataJD | RuneDataPatch, overwrite = false): Result<PreparedMutation<boolean>> {
    try {
      const updateKeys: string[] = [], infoPlan: {next?: Info | undefined} = {},
        updateResult = this.#normalizeUpdate(inDataJD, overwrite, updateKeys, infoPlan);
      if (!updateResult.ok) {
        return resultError(updateResult.error);
      }
      const nextInfo = infoPlan.next,
        // Establish ownership before a custom getter can retain a snapshot and replace itself.
        ownedSnapshots = this.#ownsDataView(),
        before = this.#storageDataView(), privateAfter = overwrite || this.#ownsDataView(), after = overwrite
          ? structuredClone(updateResult.value) : this.#storageDataView();
      if (!overwrite) {
        for (const key of updateKeys) {
          const value = updateResult.value[key];
          if (value === undefined) {
            delete after[key];
          } else {
          // #validateFields already detached these values; native snapshots have no external aliases.
            after[key] = ownedSnapshots ? value : cloneFieldValue(value);
          }
        }
      }
      return resultOk(this.#prepareChange(RuneMutation.UPDATE_KEYS, before, after, () => {
      // State commit: Apply the complete normalized batch without rerunning callbacks.
        this.#data = privateAfter ? after : structuredClone(after);
        if (nextInfo) {
          // Replacement identity; applyMetadata then sets modified to the edit time.
          this.#rtInfo = copyInfoJD(nextInfo);
        }
        return resultOk(true);
      }, true, {}, [], undefined, ownedSnapshots, undefined, undefined, undefined, nextInfo));

    } catch (cause: unknown) {
      return resultErrorOrThrow(cause);
    }
  }

  protected prepareAddBranch(dataJD: RuneDataJD): Result<PreparedMutation<IRuneData>> {
    try {
      measureProcessing(dataJD, limitsFor(this), "record", this.depth + 2);
      const identityResult = validateRecordIdentity(dataJD, "RuneDataJD");
      if (!identityResult.ok) {
        return identityResult;
      }

      const index = this.#childIndex();
      if (index.byKey.has(dataJD.stave)) {
        return resultError(this.#operationError(
          RuneTreeErrorCode.DATA_STRUCTURE,
          "record.child.duplicate", {stave: dataJD.stave},
          "addChild",
          [this.path]
        ));
      }

      let child!: RuneData;
      runWithStructuralAuthority(() => {
        const buildResult = this.#buildDetachedChild(dataJD);
        if (!buildResult.ok) {
          throw buildResult.error;
        }
        child = buildResult.value;
      }, limitsFor(this));

      const parentResult = this.#validateChildAddition(child, index.counts.get(child.runeId) ?? 0);
      if (!parentResult.ok) {
        return resultError(parentResult.error);
      }

      // All construction and validation succeeded. Commit once.
      const guard = candidateGuard(child);
      return resultOk(this.#prepareChange(RuneMutation.ADD_CHILD, undefined, undefined, () => {
      // State commit: Attach the prepared candidate once with authority.
        runWithStructuralAuthority((scope) => {
          scope.grant(this);
          scope.grant(child);
          this.#attachChild(child);
        });
        return resultOk(child);
      }, true, {index: this.#branches?.length ?? 0}, [], guard, false, () => child[STORAGE_SNAPSHOT](true)));

    } catch (cause: unknown) {
      return resultErrorOrThrow(cause);
    }
  }

  protected prepareUpdateBranch(childRef: string | number, dataJD: RuneDataJD | RuneDataPatch,
    overwrite = false): Result<PreparedMutation<boolean>> {
    try {
      const snapshot = snapshotBatch(dataJD, RuneMutation.UPDATE_CHILD, this.#errorFactory(), this);
      if (!snapshot.ok) {
        return snapshot;
      }
      const input = snapshot.value,
        childKey = this.#resolveChildKey(childRef),
        child = childKey !== undefined ? this.#findChild(childKey) : undefined;

      if (!child) {
        const key = typeof childRef === "string" || typeof childRef === "number" ? childRef : String(childRef);
        return resultError(this.#operationError(RuneTreeErrorCode.MISSING_REFERENCE, "record.child.missing", {key},
          "updateChild", [this.path]
        ));
      }

      // Edit delegation: Reuse child preparation without a second public mutation boundary.
      return child.prepareUpdateKeys(input, overwrite);

    } catch (cause: unknown) {
      return resultErrorOrThrow(cause);
    }
  }

  protected prepareDeleteBranch(childRef: string | number): Result<PreparedMutation<IRuneData>> {
    try {
      const children = this.#branches,
        index = children ? this.#childIndex() : undefined,
        childKey = this.#resolveChildKey(childRef),
        rtnChild = childKey !== undefined ? index?.byKey.get(childKey) : undefined,
        locIdx = rtnChild ? this.#positionOf(rtnChild) : -1;
      if (!rtnChild || !children || !index || locIdx === -1) {
        const key = typeof childRef === "string" || typeof childRef === "number" ? childRef : String(childRef);
        return resultError(this.#operationError(RuneTreeErrorCode.MISSING_REFERENCE,
          "record.child.missing", {key}, "deleteChild", ["branches", key]));
      }

      const restrictResult = validateDelete(rtnChild, children, index.counts.get(rtnChild.runeId) ?? 0);
      if (!restrictResult.ok) {
        return restrictResult;
      }

      const indexed = this.#runeRef.childKeys === "indexed",
        fullCheck = !incrementalStructure(this.fieldValidationRune),
        reindexed: ReindexedChild[] = [],
        renamedMetadata: MetadataChange[] = [],
        remaining = indexed || fullCheck ? children.filter((child) => child !== rtnChild) : [];
      if (indexed) {
        for (const [position, child] of remaining.entries()) {
          const key = `${INDEXED_STAVE_PREFIX}${position}`;
          if (child.stave !== key) {
            reindexed.push({before: {path: child.path, key: child.stave, index: child[INTERNAL_CHILD_INDEX]},
              after: {path: `${this.path}/${key}`, key, index: position}});
            if (child.#rtInfo) {
              renamedMetadata.push({path: child.path,
                before: copyInfoJD(child.#rtInfo),
                after: {...copyInfoJD(child.#rtInfo), name: key}});
            }
          }
        }
      }
      // With the built-in checks, validateDelete covers everything a removal can break: only the removed
      // rune's count drops, and indexed keys are regenerated, otherwise validate the full proposed parent.
      if (fullCheck) {
        const proposed = this[STORAGE_SNAPSHOT]();
        proposed.branches = remaining.map((child, position) => {
          const candidate = child[STORAGE_SNAPSHOT](true), key = `${INDEXED_STAVE_PREFIX}${position}`;
          if (indexed) {
            candidate.stave = key;
            if (candidate.rtInfo) {
              candidate.rtInfo.name = key;
            }
          }
          return candidate;
        });
        const valid = this.#validateStructure(proposed, "record.delete.structure", undefined, RuneMutation.DELETE_CHILD);
        if (!valid.ok) {
          return valid;
        }
      }

      return resultOk(this.#prepareChange(RuneMutation.DELETE_CHILD, undefined, undefined, () => {
        runWithStructuralAuthority((scope) => {
          scope.grant(this);
          scope.grant(rtnChild);
          this.#detachChildAt(this.#positionOf(rtnChild));
          rtnChild[INTERNAL_PARENT_REF] = undefined;
          rtnChild[INTERNAL_CHILD_INDEX] = 0;
        });
        revokeStructuralAuthority(rtnChild);
        if (indexed) {
          children.forEach((child, position) => {
            const key = `${INDEXED_STAVE_PREFIX}${position}`;
            if (child.#stave !== key) {
              child.#stave = key;
              child.#data.stave = key;
              if (child.#rtInfo) {
                child.#rtInfo.name = key;
              }
              advanceMutationVersion(child);
            }
          });
          // Keys moved with positions; rebuild the key index on next use.
          this.#invalidateChildIndex();
        }
        return resultOk(<IRuneData>rtnChild);
      }, true, {index: locIdx, ...(indexed ? {reindexed} : {})},
      renamedMetadata, undefined, false, undefined,
      () => rtnChild[STORAGE_SNAPSHOT](true)));

    } catch (cause: unknown) {
      return resultErrorOrThrow(cause);
    }
  }

  // Metadata propagation: Update optional node timestamps and propagate a successful change through node ancestors.
  /** Core bookkeeping only; no notification or history delivery. */
  protected applyMetadata(timestamp: number): void {
    if (this.#runeRef.dataInfo && this.#rtInfo) {
      this.#rtInfo.modified = timestamp;
    }
    advanceMutationVersion(this);
    this.#parentRef?.applyMetadata(timestamp);
  }

  protected createDataNode(data: RuneDataJD, rune: IRune, parent?: RuneData): RuneData {
    return hasOwnInputKeys(data, "stave", "rune") ? new RuneData(data, rune, parent)
    // eslint-disable-next-line no-use-before-define
      : new StoredRuneData(data, rune, parent);
  }

  protected executeMutation<Value>(_operation: RuneMutation,
    prepare: () => Result<PreparedMutation<Value>>): Result<Value> {
    const result = prepare();
    return result.ok ? this.commitPreparedMutation(result.value) : result;
  }

  protected commitPreparedMutation<Value>(plan: PreparedMutation<Value>): Result<Value> {
    return commitMutation(plan);
  }

  /** Subclasses may select the active definition for explicit field repairs. */
  /** Child construction can select canonical identities independently of active field validation. */
  protected get constructionRuneSet(): IRune["runeSet"] {
    return this.fieldValidationRune.runeSet;
  }

  protected get fieldValidationRune(): IRune {
    return this.#runeRef;
  }

  /** Trusted repair import subclasses may validate stored JSON separately from active item rules. */
  protected assertInitialFields(data: RuneDataJD): void {
    asStoredRuneValidator(this.#runeRef).assertData(data);
  }

  #snapshot(withBranches: boolean, storage: boolean): RuneDataJD {
    const snapshot: RuneDataJD = copyFieldsJD(this.#data);
    snapshot.rune = storage ? this.runeId : this.#rune;
    snapshot.stave = this.stave;
    if (this.#rtInfo) {
      snapshot.rtInfo = copyInfoJD(this.#rtInfo);
    }
    const children = this[INTERNAL_CHILDREN];
    if (children && withBranches && children.length > 0) {
      snapshot.branches = children.map((child) => (storage
        ? child[STORAGE_SNAPSHOT](withBranches) : child.toRTJ(withBranches)));
    }
    return snapshot;
  }

  #storageDataView(): RuneDataJD {
    const view = this.data;
    if (this.#storedInput) {
      return <RuneDataJD><unknown>view;
    }
    const stored = normalizeDataInput(view);
    delete stored.rtInfo;
    return stored;
  }

  #normalizeUpdate(inDataJD: RuneDataJD | RuneDataPatch | RuneDataPatchJD, overwrite: boolean,
    updateKeys: string[], infoPlan: {next?: Info | undefined}): Result<RuneDataJD> {
    const snapshot = snapshotBatch(inDataJD, RuneMutation.UPDATE_KEYS, this.#errorFactory(), this);
    if (!snapshot.ok) {
      return snapshot;
    }

    // Identity and metadata are managed separately from item values.
    // Any other key is a field write: an undeclared name fails the whole batch.
    const input = snapshot.value,
      editable = editableRuneKeys(this.fieldValidationRune),
      editableKeys = new Set(editable);
    for (const key of objectKeys(input)) {
      if (!DATAJD_WORDS.includes(key) && !editableKeys.has(key)) {
        return resultError(this.#operationError(RuneTreeErrorCode.MISSING_REFERENCE,
          "field.undeclared", {key}, "updateKeys", [this.path]));
      }
    }
    for (const key of editable) {
      if (overwrite || hasOwn(input, key)) {
        updateKeys.push(key);
      }
    }

    let modObj: RuneDataJD = {
      rune: this.#rune,
      stave: this.#stave
    };

    if (input.stave !== undefined && input.stave !== this.stave) {
      return resultError(this.#operationError(RuneTreeErrorCode.OPERATION_FAILED,
        "record.update.stave-mismatch", {stave: input.stave, expected: this.stave}, "updateKeys", [this.path]));
    }
    const runeInput: unknown = input.rune;
    if (runeInput !== undefined && runeInput !== this.runeId && runeInput !== this.rune) {
      return resultError(this.#operationError(RuneTreeErrorCode.OPERATION_FAILED,
        "record.update.rune-mismatch", {rune: String(runeInput), expected: this.rune, expectedId: this.runeId},
        "updateKeys", [this.path]));
    }
    const info = this.#planUpdateInfo(input);
    if (!info.ok) {
      return info;
    }
    infoPlan.next = info.value;
    for (const key of updateKeys) {
      if (hasOwn(input, key)) {
        modObj[key] = input[key];
      }
    }

    return validateFields(this.fieldValidationRune, updateKeys, modObj, this.#errorFactory());
  }

  /**
   * Record metadata policy for updates (RTJ v1 "Record metadata in editors"). Returns replacement metadata, or
   * undefined when the identity is kept and only `modified` advances. Supplied metadata is validated as stored
   * metadata, except that the all-zero identity requests new metadata; a supplied `modified` is never stored.
   */
  #planUpdateInfo(input: RuneDataPatchJD): Result<Info | undefined> {
    const tracked = Boolean(this.#runeRef.dataInfo), supplied = <unknown>input["rtInfo"];
    if (supplied === undefined) {
      return resultOk(tracked && !this.#rtInfo ? createInfoJD(this.#stave, true) : undefined);
    }
    if (!supplied || typeof supplied !== "object" || isArray(supplied) || !isInfoInput(<Info>supplied, true)) {
      return resultError(this.#operationError(RuneTreeErrorCode.INVALID_JD,
        "record.update.info-invalid", {stave: this.#stave}, "updateKeys", [this.path, "rtInfo"]));
    }
    const info = <Info>supplied;
    if (info.name !== this.#stave) {
      return resultError(this.#operationError(RuneTreeErrorCode.INVALID_JD,
        "record.update.info-name", {name: info.name, expected: this.#stave}, "updateKeys", [this.path, "rtInfo", "name"]));
    }
    if (!tracked) {
      return resultOk(undefined);
    }
    if (info.uniqId === UUID.GetEmpty(true)) {
      return resultOk(createInfoJD(this.#stave, true));
    }
    if (this.#rtInfo && info.uniqId === this.#rtInfo.uniqId) {
      return resultOk(undefined);
    }
    return resultOk({name: this.#stave, uniqId: info.uniqId, created: info.created, modified: this.#rtInfo?.modified ?? info.created});
  }


  #metadataLineage(): RuneData[] {
    const lineage: RuneData[] = [this];
    for (let node = this.#parentRef; node; node = node.#parentRef) {
      lineage.push(node);
    }
    return lineage;
  }

  #prepareChange<Value>(operation: RuneMutation, before: RuneDataJD | undefined,
    after: RuneDataJD | undefined, apply: () => Result<Value>, updatesMetadata = true,
    details: {key?: string; index?: number; reindexed?: readonly ReindexedChild[]} = {},
    additionalMetadata: readonly MetadataChange[] = [], candidateUnchanged?: () => boolean,
    ownedSnapshots = false, lazyAfter?: () => RuneDataJD, lazyBefore?: () => RuneDataJD,
    precomputedUsage?: {before?: ProcessingUsage; after?: ProcessingUsage}, infoAfter?: Info): PreparedMutation<Value> {
    // Single-field preparation clones its values directly; batches require proven native snapshots.
    // Structural operations and unproven snapshots retain generic effect detachment.
    const lineage = this.#metadataLineage(),
      timestamp = Date.now(),
      metadata: MetadataChange[] = updatesMetadata ? lineage
        .flatMap((node) => {
          const info = node.#rtInfo, replacement = node === this ? infoAfter : undefined;
          if (!node.#runeRef.dataInfo || !info) {
            return [];
          }
          return [{path: node.path,
            before: copyInfoJD(info),
            after: {...copyInfoJD(replacement ?? info), modified: timestamp}}];
        }) : [],
      unchanged = mutationGuard(lineage),
      prepare = ownedSnapshots || operation === RuneMutation.SET_KEY || operation === RuneMutation.DELETE_KEY
        ? preparePrivateFieldMutation : prepareFieldMutation,

      mutationDetails: StoredMutationDetails<Value> = {
        operation,
        path: this.path,
        ...details,
        changesData: lazyAfter !== undefined || lazyBefore !== undefined ? true : !jsonEqual(before, after),
        ...(before ? {before} : {}),
        ...(after ? {after} : {}),
        metadata: [...metadata, ...additionalMetadata]
      };
    if (lazyBefore) {
      attachLazySnapshot(mutationDetails, "before", lazyBefore);
    }
    if (lazyAfter) {
      attachLazySnapshot(mutationDetails, "after", lazyAfter);
    }

    return prepare(this, mutationDetails, candidateUnchanged ? () => unchanged() && candidateUnchanged() : unchanged, () => {
      const result = apply();
      if (result.ok && updatesMetadata) {
        this.applyMetadata(timestamp);
      }
      return result;
    }, precomputedUsage);
  }

  /** Error factory for module-level helpers (data-fields.ts): adds this node's context and path. */
  #errorFactory(): NodeErrorFactory {
    return (code, rule, args, operation, cause) => this.#operationError(code, rule, args, operation, [this.path], cause);
  }

  #operationError(code: RuneTreeErrorCode, rule: string, args: ErrorArgs | undefined, operation: string,
    path: ReadonlyArray<string | number>, cause?: unknown): RuneTreeError {
    return ruleError(code, rule, args, {operation: `RuneData.${operation}`, stave: this.stave, runeId: this.runeId, path}, cause);
  }

  #confirmRune(inEnt: IRune, inData: RuneDataJD): IRune {
    let throwErr = true;
    if (!isNil(inEnt)) {
      if (inEnt instanceof Rune) {
        assertInstance(inEnt, Rune, true);
        throwErr = false;
      }
      if (inData.rune !== inEnt.id) {
        throw this.#operationError(RuneTreeErrorCode.OPERATION_ILLEGAL, "record.rune.mismatch", {rune: inEnt.id, expected: inData.rune}
          , "confirmRune", [this.path]);
      }
    }
    if (throwErr) {
      throw this.#operationError(RuneTreeErrorCode.OPERATION_ILLEGAL, "record.rune.invalid", undefined,
        "confirmRune", [this.path]);
    }

    return inEnt;
  }

  /**
   * Validation: Normalize and check the entire batch candidate before touching live field storage.
   * Builds a complete child subtree without inserting it into this node.
   *
   * Candidate construction: Recursively build an uncommitted subtree; this path needs a subclass-aware node factory.
   */
  #buildDetachedChild(dataJD: RuneDataJD): Result<RuneData> {
    let rune: IRune | undefined;

    try {
      rune = this.constructionRuneSet.getRune(dataJD.rune);
    } catch (cause: unknown) {
      return resultError(this.#operationError(RuneTreeErrorCode.MISSING_REFERENCE,
        "record.child.rune-lookup", {rune: dataJD.rune},
        "addChild", [this.path, dataJD.stave], cause
      ));
    }

    if (!rune) {
      return resultError(this.#operationError(RuneTreeErrorCode.MISSING_REFERENCE,
        "record.child.rune-missing", {rune: dataJD.rune}, "addChild",
        [this.path, dataJD.stave]
      ));
    }
    if (this.depth + 1 >= limitsFor(this).maxDepth) {
      return resultError(this.#operationError(RuneTreeErrorCode.OPERATION_ILLEGAL,
        "record.child.depth", {limit: limitsFor(this).maxDepth}, "addChild",
        [this.path, dataJD.stave]
      ));
    }

    let child: RuneData;

    try {
      // The constructor verifies JD, sibling-key uniqueness and node data.
      // It does not construct the runtime descendants.
      // Node factory: Preserve subclass descendants during runtime candidate construction.
      const factory = this.createDataNode,
        // eslint-disable-next-line no-use-before-define
        usesNativeFactory = factory === nativeDataFactory;
      if (!usesNativeFactory && isSharedRuneSet(rune.runeSet)) {
        throw createValidError("tree.factory.definition", undefined, "createDataNode");
      }
      child = constructFreshNode(RuneData, (data) => {
        if (usesNativeFactory) {
          // eslint-disable-next-line no-use-before-define -- The storage constructor wraps RuneData after class initialization.
          return this.#storedInput ? new StoredRuneData(data, rune, this) : new RuneData(dataToRTJD(data), rune, this);
        }
        return factory.call(this, this.#storedInput ? <RuneDataJD><unknown>data : dataToRTJD(data), rune, this);
      }, dataJD, rune, this, usesNativeFactory);
      const owner = restorationOwners.get(this);
      if (owner) {
        restorationOwners.set(child, owner);
      }
    } catch (cause: unknown) {
      return resultError(this.#operationError(RuneTreeErrorCode.OPERATION_FAILED,
        "record.child.construct", {stave: dataJD.stave},
        "addChild", [this.path, dataJD.stave], cause
      ));
    }

    const children: RuneData[] = [];

    for (const childJD of dataJD.branches ?? []) {
      const result = child.#buildDetachedChild(childJD);

      if (!result.ok) {
        return resultError(result.error);
      }

      children.push(result.value);
    }

    // Assign only to the candidate, never to the live parent.
    if (children.length > 0) {
      // Candidate state: Attach descendants only to the uncommitted candidate, not the live parent.
      child.#replaceBranches(children);
      reIndexRuneData(children);
    }

    // Validate this node after all of its required children exist.
    // Descendants have already passed this same check recursively.
    const structuralInput = incrementalStructure(child.fieldValidationRune)
        ? {rune: child.runeId,
          stave: child.stave,
          branches: children.map((node) => {
            return {rune: node.runeId, stave: node.stave};
          })}
        : child[STORAGE_SNAPSHOT](true),
      structureResult = child.#validateStructure(structuralInput, "record.child.structure", {stave: child.stave});

    if (!structureResult.ok) {
      return resultError(structureResult.error);
    }

    return resultOk(child);
  }

  // Validation: Test the proposed complete parent structure before inserting a child.
  #validateChildAddition(child: RuneData, sameRuneCount: number): Result<boolean> {
    const rule = "record.add.structure", args = {stave: child.stave},
      rune = this.fieldValidationRune,
      structure = incrementalStructure(rune);
    if (structure) {
      // Only the new child's relationships can change; avoid copying and rechecking every sibling.
      try {
        structure.assertChildAddition(rune, {rune: this.runeId, stave: this.stave},
          this.#parentRef ? {rune: this.#parentRef.runeId, stave: this.#parentRef.stave} : undefined,
          {rune: child.runeId, stave: child.stave}, this.#branches?.length ?? 0, sameRuneCount);
        return resultOk(true);
      } catch (cause: unknown) {
        return resultError(this.#operationError(RuneTreeErrorCode.DATA_STRUCTURE, rule, args, RuneMutation.ADD_CHILD,
          [this.path], cause));
      }
    }
    const proposedParent = this[STORAGE_SNAPSHOT](true);

    proposedParent.branches = [
      ...(proposedParent.branches ?? []),
      child[STORAGE_SNAPSHOT](true)
    ];

    return this.#validateStructure(proposedParent, rule, args);
  }

  // Validation: Structural rejection must return before the candidate is committed.
  #validateStructure(dataJD: RuneDataJD, rule: string, args?: ErrorArgs,
    operation: RuneMutation = RuneMutation.ADD_CHILD): Result<boolean> {
    try {
      const valid = asStoredRuneValidator(this.fieldValidationRune).assertStruct(
        dataJD,
        this.#parentRef && incrementalStructure(this.fieldValidationRune)
          ? {rune: this.#parentRef.runeId, stave: this.#parentRef.stave}
          : this.#parentRef?.[STORAGE_SNAPSHOT]()
      );

      // Preserve support for validators that return false in strict mode.
      if (!valid) {
        return resultError(this.#operationError(RuneTreeErrorCode.DATA_STRUCTURE, rule, args, operation, [this.path]));
      }

      return resultOk(true);
    } catch (cause: unknown) {
      return resultError(this.#operationError(RuneTreeErrorCode.DATA_STRUCTURE, rule, args, operation, [this.path], cause));
    }
  }

  // Child indexes: build on first use; verify against the child list when self-checks are enabled.
  #childIndex(): ChildIndex {
    const byKey = this.#childByKey, counts = this.#countByRune;
    if (!byKey || !counts) {
      const built = buildChildIndex(this.#branches ?? []);
      this.#childByKey = built.byKey;
      this.#countByRune = built.counts;
      return built;
    }
    if (childIndexChecksEnabled()) {
      this[INTERNAL_ASSERT_CHILD_INDEX]();
    }
    return {byKey, counts};
  }

  #invalidateChildIndex(): void {
    this.#childByKey = undefined;
    this.#countByRune = undefined;
  }

  /** Resolve a direct child reference; numeric indexes apply only to indexed parents. */
  #resolveChildKey(childRef: string | number): string | undefined {
    if (typeof childRef === "string") {
      return childRef;
    }
    if (typeof childRef === "number" && this.#runeRef.childKeys === "indexed"
        && Number.isInteger(childRef) && childRef >= 0) {
      return `${INDEXED_STAVE_PREFIX}${childRef}`;
    }
    return undefined;
  }

  /** Read-only lookup by key: scan short lists, index longer ones. */
  #findChild(key: string): RuneData | undefined {
    const children = this.#branches;
    if (!children) {
      return undefined;
    }
    if (!this.#childByKey && children.length <= SCAN_LOOKUP_MAX) {
      return children.find((entry) => entry.#stave === key);
    }
    return this.#childIndex().byKey.get(key);
  }

  #positionOf(child: RuneData): number {
    const children = this.#branches ?? [];
    return children[child[INTERNAL_CHILD_INDEX]] === child ? child[INTERNAL_CHILD_INDEX] : children.indexOf(child);
  }

  #attachChild(child: RuneData): void {
    const children = this.#branches ??= [];
    child[INTERNAL_CHILD_INDEX] = children.length;
    children.push(child);
    if (this.#childByKey && this.#countByRune) {
      this.#childByKey.set(child.#stave, child);
      this.#countByRune.set(child.#rune, (this.#countByRune.get(child.#rune) ?? 0) + 1);
    }
  }

  #detachChildAt(position: number): void {
    const children = this.#branches ?? [],
      [child] = children.splice(position, 1);
    for (let next = position; next < children.length; next += 1) {
      const sibling = children[next];
      if (sibling) {
        sibling[INTERNAL_CHILD_INDEX] = next;
      }
    }
    if (child && this.#childByKey && this.#countByRune) {
      if (this.#childByKey.get(child.#stave) === child) {
        this.#childByKey.delete(child.#stave);
      }
      const count = (this.#countByRune.get(child.#rune) ?? 0) - 1;
      if (count > 0) {
        this.#countByRune.set(child.#rune, count);
      } else {
        this.#countByRune.delete(child.#rune);
      }
    }
  }

  #replaceBranches(children: RuneData[] | undefined): void {
    this.#branches = children;
    this.#invalidateChildIndex();
  }

  // Structural update: Recursively maintain depths after parent changes; part of the enclosing operation.
  #updateSubtreeDepth(depth: number): void {
    // Structural commit: Update descendant depth as an internal consequence of reparenting.
    this.#depth = depth;
    for (const child of this.#branches ?? []) {
      child.#updateSubtreeDepth(depth + 1);
    }
  }


  /** A built-in data snapshot cannot be retained by an overriding getter. */
  #ownsDataView(): boolean {
    if (hasOwn(this, "data")) {
      return false;
    }
    for (let prototype = getPrototypeOf(this); prototype; prototype = getPrototypeOf(prototype)) {
      const descriptor = getOwnPropertyDescriptor(prototype, "data");
      if (descriptor) {
        return descriptor.get === dataViewGetter;
      }
    }
    return false;
  }

  static [STORAGE_ASSERT](inData: RuneDataJD) {
    assertDataJD(inData);
  }
}

dataViewGetter = getOwnPropertyDescriptor(RuneData.prototype, "data")?.get;

const nativeDataFactory = getOwnPropertyDescriptor(RuneData.prototype, "createDataNode")?.value;

registerStructuralSurface(RuneData.prototype);

type StoredRuneDataConstructor = typeof RuneData & (new(input: RuneDataJD, rune: IRune, parent?: RuneData) => RuneData);

export const StoredRuneData = <StoredRuneDataConstructor><unknown>storageConstructor(RuneData, 3, (value) => {
  const node = <RuneData>value;
  defineProperty(node, "rune", {get: () => node.runeId});
});
export type StoredRuneData = RuneData;
