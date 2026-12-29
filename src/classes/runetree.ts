// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {freeze, getOwnPropertyDescriptor, getPrototypeOf, hasOwn, isArray, objectKeys} from "../core/aliases.js";
import {
  hasOwnInputKeys,
  type IntAny,
  INTERNAL_ADD_CHILD,
  INTERNAL_CHILD_INDEX,
  INTERNAL_CHILDREN,
  INTERNAL_PARENT_REF,
  STORAGE_ASSERT,
  STORAGE_SNAPSHOT,
  storageConstructor,
  storageSnapshot,
  STORED_INPUT
} from "../core/internal.js";
import {assertSchemaIdentity} from "../io/schema-identity.js";
import {assertRTData, normalizeDataInput, dataToRTJD, resolveSymbolicRuneInput} from "../io/rtj-data.js";
import {documentPath} from "../tree/document-path.js";
import {
  bindInitialLimits,
  bindProcessing,
  captureProcessingSavepoint,
  detachPreflighted,
  limitsFor,
  measureProcessing,
  preflightDocument,
  resolveProcessingLimits,
  type RuneTreeProcessingLimits,
  trackSavepointMembers
} from "../io/processing-limits.js";
import {revokeStructuralAuthority, runWithStructuralAuthority} from "../core/structural-authority.js";
import {assertRuneSetReuse, isSharedRuneSet} from "../runeset/rune-set-access.js";
import {
  commitRestoration,
  type PreparedDocumentRestoration,
  type PreparedRestoration,
  prepareRestoration,
  type RestorationBinding,
  type RestorationTargetBinding
} from "../tree/restoration.js";
import {nodeRestorers, restorationOwners} from "../tree/restoration-state.js";
import {
  advanceMutationVersion,
  commitMutation,
  type MetadataChange,
  mutationGuard,
  type PreparedMutation,
  prepareOwnedMutation,
  RuneMutation
} from "../tree/mutations.js";
import {attachLazySnapshot} from "../tree/mutation-snapshot.js";
import {registerDocumentMetadataHooks} from "../tree/storage-commit.js";
import {structuralCandidate} from "../tree/node-relocation.js";
import {validateNativeStructuralTarget} from "../tree/structural-validation.js";
import {registerStructuralSurface} from "../tree/structural-trust.js";
import {candidateGuard, constructFreshNode, localNodeInput} from "../tree/node-factory.js";
import type {
  Info,
  Result,
  RuneDataInput,
  RuneDataJD,
  RuneDataPatch,
  RuneSetInput,
  RuneSetJD,
  RuneTreeInput,
  RuneTreeJD,
  WalkContext
} from "../core/interfaces.js";
import {
  beginTreeObservation,
  hasPendingEffectiveChange,
  pendingTransactionEffects,
  type RuneTreeCommitBatch,
  type RuneTreeCommitEffect,
  setCommitRecorder,
  setObservationErrorHandler,
  subscribeTree
} from "../tree/observation.js";
import {closeDraft, RuneTreeDraft} from "../tree/draft.js";

import {DATA_PATH_MAX, ROOT_RUNE_NAME, RUNE_SET_SCHEMA, RUNETREE_SCHEMA} from "../core/statics.js";
import {
  hasOwnKey,
  isEmptyValue,
  isLanguage,
  isObjectOrFunction,
  jsonEqual,
  makeIndexedStave,
  normalizeLanguage
} from "../util/std-funcs.js";
import {copyInfoJD, createInfoJD, createStubInfoJD, isBlankInfo} from "../util/immutables.js";
import {cloneJsonExact, hasUniqKeys} from "../util/verify.js";
import {assertAllowedKeys, validateRecordIdentity} from "../core/restrict.js";
import {assertInstance} from "../core/instance-checks.js";
import {childTreeDepth, isInfoInput, isInfoName, isRuneStoreValue} from "../core/validators.js";
import {asStoredRuneValidator, type IRune, type IRuneData, type IRuneSet, type IRuneTree} from "./class-interfaces.js";
import {finalizeRuneSet, normalizeRuneSetInput, RuneSet, StoredRuneSet} from "./rune-set.js";
import {RuneData, StoredRuneData, validateDelete} from "./data.js";
import {createExpectedDocument, hasExpectOptions, withoutUnsetExpectOptions, type RuneTreeExpectOptions}
  from "../runeset/rune-set-expect.js";
import type {RuneModel, TypedRuneSet, TypedRuneTree, TypedRuneData, RuneKey, RootRuneKey,
  RuneRecordInput, InputRuneKey, ExactRuneInput, RuneRecordPatch, TypedRuneTreeDraft,
  TypedRuneTreeCommitBatch} from "../runeset/typed-model.js";
import {builtinStructure, incrementalStructure} from "../tree/structure.js";
import {filterNodes, findNode} from "../tree/query.js";
import {createValidError, resultError, resultErrorOrThrow, resultOk, RuneTreeError, RuneTreeErrorCode, ruleError,
  ruleMessage} from "../util/error.js";

// Validate factory results before construction can adopt or modify an existing node.
function assertFreshRestorationNode(node: RuneData, data: RuneDataJD,
  rune: IRune, parent?: RuneData): void {
  const expected = structuredClone(localNodeInput(data));
  if (!(node instanceof RuneData) || restorationOwners.has(node) || !nodeRestorers.has(node) ||
    node.runeDefinition !== rune || node[INTERNAL_PARENT_REF] !== parent ||
    (node[INTERNAL_CHILDREN]?.length ?? 0) !== 0 || !jsonEqual(node[STORAGE_SNAPSHOT](false), expected)) {
    throw new Error(ruleMessage("tree.factory.fresh"));
  }
}

function assertDocumentOptions(options: RuneTreeOptions | undefined): void {
  if (options === undefined) {
    return;
  }
  if (!options || typeof options !== "object" || getPrototypeOf(options) !== Object.prototype
      || Reflect.ownKeys(options).some((key) => {
        const descriptor = getOwnPropertyDescriptor(options, key);
        return (key !== "runeSet" && key !== "limits") || !descriptor?.enumerable || !("value" in descriptor);
      })) {
    throw createValidError("options.document", undefined, "RuneTree options");
  }
}

function normalizeDocumentInfo(rawInfo: unknown, storedInput: boolean): Info {
  if (isInfoInput(rawInfo)) {
    return <Info>rawInfo;
  }
  if (!storedInput && rawInfo && typeof rawInfo === "object" && !isArray(rawInfo)
      && objectKeys(rawInfo).length === 1 && hasOwn(rawInfo, "name")) {
    const name = (<Record<string, unknown>>rawInfo)["name"];
    if (typeof name === "string" && isInfoName(name)) {
      return createInfoJD(name);
    }
  }
  throw createValidError("doc.info", undefined, "RuneTree");
}

// Schema-aware signatures are compile-time views of this one runtime class. Internal authority
// helpers explicitly erase the model: validation and storage continue to use their general contracts.
export class RuneTree<M extends RuneModel = RuneModel> {
  protected _data: RuneData[] = [];
  readonly #storedInput: boolean;

  #runeSet: IRuneSet;
  #lang = "en";
  #rtInfo: Info;

  // Baseline construction: Load the initial document and metadata without creating edit history.
  constructor(inJD: TypedRuneSet<M>
    | (RuneModel extends M ? RuneTreeJD | RuneTreeInput | RuneSetJD | RuneSetInput : never), options?: RuneTreeOptions);
  constructor(inJD: RuneTreeJD | RuneTreeInput | RuneSetJD | RuneSetInput,
    options?: RuneTreeOptions, storage?: typeof STORED_INPUT) {
    this.#storedInput = storage === STORED_INPUT;
    assertDocumentOptions(options);
    const limits = resolveProcessingLimits(options?.limits);
    let initKey = "", workJD: RuneTreeJD, runeSetInput: RuneSetJD | RuneSetInput | undefined;
    try {
      const isRuneSetInst = !this.#storedInput && inJD instanceof RuneSet;
      if (isRuneSetInst) {
        assertInstance(inJD, RuneSet, true);
      } else {
        preflightDocument(inJD, limits);
        if (!this.#storedInput) {
          inJD = detachPreflighted(inJD);
        }
      }
      if (this.#storedInput) {
        assertSchemaIdentity(inJD, "RuneTree");
        assertSchemaIdentity((<RuneTreeJD>inJD).runeSet, "RuneSet");
      }
      bindInitialLimits((<RuneTree><unknown>this), limits);
      initKey = isRuneSetInst ? (<RuneSet><unknown>inJD).name : ((<RuneTreeJD>inJD)?.rtInfo?.name ?? "");
      if (!this.#storedInput) {
        if (isRuneSetInst) {
          // Handled directly by #processValidateInJD via STORAGE_SNAPSHOT.
        } else if (hasOwnInputKeys(inJD, "runeSet", "rtInfo")) {
          const wire = <RuneTreeJD>inJD;
          assertSchemaIdentity(wire, "RuneTree", hasOwn(wire, "$id"));
          assertSchemaIdentity(wire.runeSet, "RuneSet", hasOwn(wire, "$id") || hasOwn(wire.runeSet, "$id"));
          runeSetInput = wire.runeSet;
          if (isArray(wire.data)) {
            wire.data.forEach(assertRTData);
          }
          assertAllowedKeys("RuneTree", ["$id", "rtInfo", "runeSet", "data", "lang"], inJD);
          if (inJD.$id !== undefined && inJD.$id !== RUNETREE_SCHEMA) {
            throw createValidError("doc.schema.unknown", undefined, "RuneTree");
          }
        } else if (!hasOwnInputKeys(inJD, "rtInfo", "fields", "runes")) {
          throw createValidError("doc.input.kind", undefined, "RuneTree");
        } else {
          assertSchemaIdentity(inJD, "RuneSet", hasOwn(inJD, "$id"));
          runeSetInput = <RuneSetJD>inJD;
        }
      }
      const normalized = this.#processValidateInJD(inJD);
      RuneTree[STORAGE_ASSERT](normalized);
      inJD = normalized;
    } catch (cause: unknown) {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, "doc.input", {key: initKey}, {jdType: "RuneTree", operation: "new"}, cause);
    }

    try {
      workJD = cloneJsonExact(inJD, "RuneTreeJD");
    } catch (cause: unknown) {
      throw ruleError(RuneTreeErrorCode.JSON_CONVERSION, "doc.copy", {name: inJD.rtInfo.name}, {jdType: "RuneTree", operation: "new"},
        cause);
    }
    if (!workJD.rtInfo || isBlankInfo(workJD.rtInfo)) {
      workJD.rtInfo = createInfoJD(workJD.rtInfo?.name || initKey);
    }

    try {
      assertDocumentOptions(options);
      const description = runeSetInput ? new RuneSet(runeSetInput) : new StoredRuneSet(workJD.runeSet);
      if (options?.runeSet !== undefined) {
        assertRuneSetReuse(options.runeSet, description);
        this.#runeSet = options.runeSet;
      } else {
        // Custom factories retain independent definitions and their existing override surface.
        this.#runeSet = finalizeRuneSet(description,
          // eslint-disable-next-line no-use-before-define
          new.target === RuneTree && this.createDataNode === nativeDocumentFactory);
      }
      this.#rtInfo = copyInfoJD(workJD.rtInfo);
    } catch (cause: unknown) {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, "doc.runeset.init", {name: workJD.runeSet.rtInfo.name},
        {jdType: "RuneTree", operation: "new"}, cause);
    }
    this.#lang = workJD.lang ? normalizeLanguage(workJD.lang) : "en";

    try {
      this.build(workJD, limits);
      bindProcessing((<RuneTree><unknown>this), limits, this.#snapshot(true));
      registerDocumentMetadataHooks((<RuneTree><unknown>this), {
        snapshot: () => copyInfoJD(this.#rtInfo),
        touch: (before) => this.#finalizeDocumentModified(before)
      });
    } catch (cause: unknown) {
      throw ruleError(RuneTreeErrorCode.INVALID_JD, "doc.build", {name: workJD.rtInfo.name}, {jdType: "RuneTree", operation: "new"}, cause);
    }
  }

  get data(): RuneModel extends M ? IRuneData[] : Array<TypedRuneData<M, RootRuneKey<M>>> {
    return <RuneModel extends M ? IRuneData[] : Array<TypedRuneData<M, RootRuneKey<M>>>><unknown>[...this._data];
  }

  get runeSet(): IRuneSet {
    return this.#runeSet;
  }

  get rtInfo(): Info {
    return copyInfoJD(this.#rtInfo);
  }

  get lang() {
    return this.#lang;
  }

  getBranch(dataPath: string): Result<RuneModel extends M ? IRuneData | IRuneData[]
    : TypedRuneData<M> | Array<TypedRuneData<M, RootRuneKey<M>>>>;
  getBranch(dataPath: string): Result<unknown> {
    return builtinStructure.dataByPath((<RuneTree><unknown>this), dataPath);
  }

  // adds & builds RuneDataJD @ dataPath RuneData, includes all children in RuneDataJD
  //
  // Root paths are "." and "/"; empty and bare paths are invalid.

  // Child addition: Document entry point supports root insertion and delegated nested insertion.
  addBranch<P extends string,
    const R extends RuneModel extends M ? RuneDataInput : RuneRecordInput<M, P extends "." | "/" ? RootRuneKey<M> : RuneKey<M>>>(
    dataPath: P, data: R & (RuneModel extends M ? unknown : ExactRuneInput<M, R>)):
  Result<RuneModel extends M ? IRuneData : TypedRuneData<M, InputRuneKey<M, R>>>;
  addBranch(dataPath: string, dataJD: RuneDataJD | RuneDataInput): Result<unknown> {
    let normalized: RuneDataJD;
    try {
      measureProcessing(dataJD, limitsFor(this), "record", 1);
      if (!this.#storedInput) {
        assertRTData(dataJD);
      }
      normalized = normalizeDataInput(detachPreflighted(dataJD));
      resolveSymbolicRuneInput(this.constructionRuneSet, normalized, this.#runeSet.name);
    } catch (cause: unknown) {
      const err = cause instanceof RuneTreeError
        ? cause : ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "record.child.invalid", undefined, undefined, cause);
      return this.executeMutation<IRuneData>("addChild", () => resultError(err));
    }
    const identityResult = validateRecordIdentity(normalized, "RuneDataJD");
    if (!identityResult.ok) {
      return this.executeMutation<IRuneData>("addChild", () => identityResult);
    }
    if (dataPath === "." || dataPath === "/") {
      return this.executeMutation(RuneMutation.ADD_CHILD, () => this.prepareAddRoot(normalized));
    } else {
      const lookup = (<RuneTree><unknown>this).getBranch(dataPath);
      if (!lookup.ok) {
        return this.executeMutation<IRuneData>("addChild", () => lookup);
      }
      if (isArray(lookup.value)) {
        return this.executeMutation(RuneMutation.ADD_CHILD, () => this.prepareAddRoot(normalized));
      }
      return lookup.value.addBranch(<RuneDataInput><unknown>normalized);
    }
  }

  // updates RuneDataJD of record @ dataPath, optional overwrite
  // Edit delegation: Resolve target path and delegate to node editing without a second history entry.
  updateBranch(dataPath: string, data: RuneModel extends M ? RuneDataPatch : RuneRecordPatch<M, RuneKey<M>>,
    overwrite?: boolean): Result<boolean>;
  updateBranch(dataPath: string, data: unknown, overwrite = false): Result<boolean> {
    const dataJD = <RuneDataPatch>data,
      lookupResult = (<RuneTree><unknown>this).getBranch(dataPath);
    if (!lookupResult.ok) {
      return this.executeMutation<boolean>("updateChild", () => lookupResult);
    }

    if (isArray(lookupResult.value)) {
      return this.executeMutation<boolean>("updateChild",
        () => resultError(ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "tree.update.root")));
    }
    return lookupResult.value.updateKeys(dataJD, overwrite);
  }

  // removes dataPath RuneData object
  // returns data on successful removal
  // Child deletion: Resolve the owning parent or root removal path before committing.
  deleteBranch(dataPath: string): Result<RuneModel extends M ? IRuneData : TypedRuneData<M>>;
  deleteBranch(dataPath: string): Result<unknown> {
    const lookupResult = (<RuneTree><unknown>this).getBranch(dataPath);
    if (!lookupResult.ok) {
      return this.executeMutation<IRuneData>(RuneMutation.DELETE_CHILD, () => lookupResult);
    }

    if (isArray(lookupResult.value)) {
      return this.executeMutation<IRuneData>(RuneMutation.DELETE_CHILD,
        () => resultError(ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "tree.delete.root")));
    }
    const child = lookupResult.value,
      parent = child.parent;

    if (!parent) {
      return this.executeMutation(RuneMutation.DELETE_CHILD, () => this.prepareDeleteRoot(child.stave));
    }

    const result = parent.deleteBranch(child.stave);
    return result;
  }

  getRootStaves(): string[] {
    let rtnAry: string[] = [];
    if (this._data && this._data.length > 0) {
      rtnAry = this.data.map((entry) => entry.stave);
    }
    return rtnAry;
  }

  /** Rename an existing ordinary node; indexed keys are controlled by position. */
  renameBranch(dataPath: string, newKey: string): Result<boolean> {
    return this.executeMutation("renameBranch", () => this.prepareRenameBranch(dataPath, newKey));
  }

  /** Destination index is the final position after removal; omitted means append. */
  moveBranch(dataPath: string, parentPath: string, index?: number): Result<boolean> {
    return this.executeMutation("moveBranch", () => this.prepareMoveBranch(dataPath, parentPath, index));
  }

  /** Same-parent move, represented by one moveBranch effect and one public mutation boundary. */
  reorderBranch(dataPath: string, index: number): Result<boolean> {
    return this.executeMutation("moveBranch", () => this.prepareReorderBranch(dataPath, index));
  }

  [STORAGE_SNAPSHOT](): RuneTreeJD {
    return this.#snapshot(true);
  }

  toRTJ(): RuneTreeJD {
    return this.#snapshot(false);
  }

  toJSON(): RuneTreeJD {
    return this.toRTJ();
  }

  // Metadata edit: Public name/language operation; record explicit name changes separately from baseline copy naming.
  setNameLang(name: string, lang?: string): Result<boolean> {
    return this.executeMutation("setNameLang", () => this.prepareSetNameLang(name, lang));
  }

  walk(visitor: (node: RuneModel extends M ? RuneData : TypedRuneData<M>, context: WalkContext) => void | false,
    order?: "pre" | "post"): void;
  walk(visitor: unknown, order: "pre" | "post" = "pre"): void {
    for (const rootNode of this._data) {
      rootNode.walk(<(node: RuneData, context: WalkContext) => void | false>visitor, order);
    }
  }

  filter(predicate: (node: RuneModel extends M ? RuneData : TypedRuneData<M>) => boolean):
  Array<RuneModel extends M ? RuneData : TypedRuneData<M>>;
  filter(predicate: unknown): unknown {
    return filterNodes((visitor) => (<RuneTree><unknown>this).walk(visitor), <(node: RuneData) => boolean>predicate);
  }

  /** The first node, in pre-order (the order `filter` returns), for which `predicate` is true. */
  find(predicate: (node: RuneModel extends M ? RuneData : TypedRuneData<M>) => boolean):
    (RuneModel extends M ? RuneData : TypedRuneData<M>) | undefined;
  find(predicate: unknown): unknown {
    return findNode((visitor) => (<RuneTree><unknown>this).walk(visitor), <(node: RuneData) => boolean>predicate);
  }

  findAll<T extends RuneKey<M>>(rune: T): Array<RuneModel extends M ? RuneData : TypedRuneData<M, T>>;
  findAll(rune: number | string): Array<RuneModel extends M ? RuneData : TypedRuneData<M>>;
  findAll(rune: number | string): unknown {
    return (<RuneTree><unknown>this).filter((node) => node.isRune(rune));
  }

  setObservationErrorHandler(handler?: (cause: unknown) => void): void {
    setObservationErrorHandler((<RuneTree><unknown>this), handler);
  }

  subscribe(listener: (batch: RuneModel extends M ? RuneTreeCommitBatch : TypedRuneTreeCommitBatch<M>) => void): () => void;
  subscribe(listener: unknown): () => void {
    return subscribeTree((<RuneTree><unknown>this), <(batch: RuneTreeCommitBatch) => void>listener);
  }

  manage<T>(scopeFn: (draft: RuneModel extends M ? RuneTreeDraft : TypedRuneTreeDraft<M>) =>
    T & (Extract<T, PromiseLike<unknown>> extends never ? unknown : never)): Result<T>;
  manage<T>(scopeFn: unknown): Result<T> {
    const {rollback, close} = this.#createSavepoint(), draft = new RuneTreeDraft((<RuneTree><unknown>this)),
      beforeDocInfo = copyInfoJD(this.#rtInfo),
      endObservation = beginTreeObservation((<RuneTree><unknown>this));
    let success = false, docMeta: MetadataChange | undefined;
    try {
      let result: T;
      try {
        result = (<(draft: RuneTreeDraft) => T>scopeFn)(draft);
        if (isObjectOrFunction(result) && typeof Reflect.get(result, "then") === "function") {
          // Rejected async work must not escape as an unhandled rejection after rollback.
          void Promise.resolve(result).catch(() => undefined);
          throw ruleError(RuneTreeErrorCode.OPERATION_ILLEGAL, "tree.manage.async");
        }
        if (!(result && typeof result === "object" && "ok" in result && result.ok === false)) {
          const effects = pendingTransactionEffects((<RuneTree><unknown>this));
          if (effects?.length) {
            const validation = this.validateManagedCommit(effects);
            if (!validation.ok) {
              return validation;
            }
          }
          if (hasPendingEffectiveChange((<RuneTree><unknown>this))) {
            docMeta = this.#finalizeDocumentModified(beforeDocInfo);
          }
          success = true;
        }
      } catch (cause: unknown) {
        return resultError(cause instanceof RuneTreeError ? cause
          : ruleError(RuneTreeErrorCode.OPERATION_FAILED, "tree.manage.rollback", undefined, {operation: "manage"}, cause));
      }
      return success ? resultOk(result) : <Result<T>><unknown>result;
    } finally {
      closeDraft(draft);
      try {
        if (!success) {
          rollback();
        }
      } finally {
        close();
        endObservation(success, docMeta);
      }
    }
  }

  /** Record committed effects before public observers can read dependent state. */
  protected setCommitRecorder(recorder: (batch: RuneTreeCommitBatch) => void): void {
    setCommitRecorder((<RuneTree><unknown>this), recorder);
  }

  /** Validate an outer transaction before its savepoint is released and observers run. */
  protected validateManagedCommit(_effects: readonly RuneTreeCommitEffect[]): Result<true> {
    return resultOk(true);
  }

  protected prepareRenameBranch(dataPath: string, newKey: string): Result<PreparedMutation<boolean>> {
    try {
      return this.#prepareStructuralChange("renameBranch", dataPath, newKey);

    } catch (cause: unknown) {
      return resultErrorOrThrow(cause);
    }
  }

  protected prepareMoveBranch(dataPath: string, parentPath: string, index?: number): Result<PreparedMutation<boolean>> {
    try {
      return this.#prepareStructuralChange("moveBranch", dataPath, parentPath, index);

    } catch (cause: unknown) {
      return resultErrorOrThrow(cause);
    }
  }

  protected prepareReorderBranch(dataPath: string, index: number): Result<PreparedMutation<boolean>> {
    try {
      // Index range is checked with the destination's size (tree.reorder.index, {max}) in structuralCandidate.
      if (typeof dataPath === "string" && dataPath.length > DATA_PATH_MAX) {
        return resultError(ruleError(RuneTreeErrorCode.PROCESSING_LIMIT, "limit.path", {max: DATA_PATH_MAX},
          {jdType: "RuneTree", operation: "reorderBranch"}));
      }
      const path = documentPath(dataPath),
        parts = path.split("/").slice(0, -1),
        parentPath = parts.length <= 1 ? "/" : parts.join("/");
      return this.#prepareStructuralChange("moveBranch", dataPath, parentPath, index, "reorderBranch");

    } catch (cause: unknown) {
      return resultErrorOrThrow(cause);
    }
  }

  protected prepareAddRoot(dataJD: RuneDataJD): Result<PreparedMutation<IRuneData>> {
    try {
      measureProcessing(dataJD, limitsFor(this), "record", 1);
      const identity = validateRecordIdentity(dataJD, "RuneDataJD");
      if (!identity.ok) {
        return identity;
      }
      {
        if (this._data.some((root) => root.stave === dataJD.stave)) {
          return resultError(ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "record.root.duplicate", {stave: dataJD.stave},
            {jdType: "RuneTree", operation: "addChild"}));
        }
        if (!isRuneStoreValue(dataJD)) {
          return resultError(ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "record.root.storage", undefined,
            {jdType: "RuneTree", operation: "addChild"}));
        }
        const validResult = this.#validateStruct(dataJD);
        if (!validResult.ok) {
          return validResult;
        }

        if (childTreeDepth([dataJD]) > limitsFor(this).maxDepth) {
          return resultError(ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "record.root.depth", {limit: limitsFor(this).maxDepth},
            {jdType: "RuneTree", operation: "addChild"}));
        }

        let candidate!: RuneData;
        try {
          runWithStructuralAuthority((_scope) => {
            const buildResult = this.#buildStruct(dataJD);
            if (!buildResult.ok) {
              throw buildResult.error;
            }

            candidate = buildResult.value;

            // #1: Build descendants on the candidate before inserting it.
            if (dataJD.branches) {
              this.createSubData(dataJD.branches, candidate);
            }

            // Check cardinality against the entire proposed root collection.
            this.#assertRootAddition(candidate);
          }, limitsFor(this));
        } catch (cause: unknown) {
          return resultError(cause instanceof RuneTreeError ? cause : ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "record.root.insert",
            {stave: dataJD.stave}, {jdType: "RuneTree", operation: "addChild"}, cause));
        }

        // State commit: Insert a completely built and validated root; preserve its insertion position in the action.
        const liveGuard = mutationGuard([(<RuneTree><unknown>this), ...this._data]), freshGuard = candidateGuard(candidate),
          guard = () => liveGuard() && freshGuard(),
          details = {operation: <const>"addChild",
            path: "/",
            index: this._data.length,
            changesData: true,
            metadata: []};
        attachLazySnapshot(details, "after", () => candidate[STORAGE_SNAPSHOT](true));
        return resultOk(prepareOwnedMutation((<RuneTree><unknown>this), details, guard, () => {
          runWithStructuralAuthority((scope) => {
            scope.grant(candidate);
            candidate[INTERNAL_CHILD_INDEX] = this._data.length;
            this._data.push(candidate);
          });
          advanceMutationVersion((<RuneTree><unknown>this));
          return resultOk(candidate);
        }));
      }

    } catch (cause: unknown) {
      return resultErrorOrThrow(cause);
    }
  }

  protected prepareSetNameLang(name: string, lang?: string): Result<PreparedMutation<boolean>> {
    try {
      if (typeof name !== "string" || (lang !== undefined && typeof lang !== "string")) {
        return resultError(ruleError(RuneTreeErrorCode.OPERATION_FAILED, "doc.name-lang.type", undefined,
          {jdType: "RuneTree", operation: "setNameLang"}));
      }
      // Bound the display label before validation or message formatting.
      if (name.length > limitsFor(this).maxStringCodeUnits) {
        return resultError(ruleError(RuneTreeErrorCode.PROCESSING_LIMIT, "limit.doc-name", undefined,
          {jdType: "RuneTree", operation: "setNameLang"}));
      }
      if (!isInfoName(name)) {
        return resultError(ruleError(RuneTreeErrorCode.INVALID_JD, "doc.name.set", undefined,
          {jdType: "RuneTree", operation: "setNameLang", path: [name]}));
      }

      if (lang !== undefined && !isLanguage(lang)) {
        return resultError(ruleError(RuneTreeErrorCode.INVALID_JD, "doc.lang.set", undefined,
          {jdType: "RuneTree", operation: "setNameLang", path:[lang]}));
      }

      // Metadata commit: Apply an explicit document-name edit that should be reproduced during replay.
      const nextLang = lang ? normalizeLanguage(lang) : this.#lang;
      return resultOk(prepareOwnedMutation((<RuneTree><unknown>this), {operation: "setNameLang",
        path: "/",
        changesData: name !== this.#rtInfo.name || nextLang !== this.#lang,
        before: {name: this.#rtInfo.name, lang: this.#lang},
        after: {name, lang: nextLang},
        metadata: []},
      mutationGuard([(<RuneTree><unknown>this)]), () => {
        this.#rtInfo.name = name;
        this.#lang = nextLang;
        advanceMutationVersion((<RuneTree><unknown>this));
        return resultOk(true);
      }));

    } catch (cause: unknown) {
      return resultErrorOrThrow(cause);
    }
  }

  /** Validate detached storage through the appropriate constructor without input conversion. */
  protected restorationCandidate(target: RuneTreeJD): RuneTreeJD {
    // eslint-disable-next-line no-use-before-define
    return new StoredRuneTree(structuredClone(target), {limits: limitsFor(this)})[STORAGE_SNAPSHOT]();
  }

  /** Storage identity used by trusted restoration; ownership and target validation remain mandatory. */
  protected restorationRune(node: RuneData): IRune {
    return node.runeDefinition;
  }

  protected createDataNode(data: RuneDataJD, rune: IRune, parent?: RuneData): RuneData {
    return hasOwnInputKeys(data, "stave", "rune") ? new RuneData(data, rune, parent) : new StoredRuneData(data, rune, parent);
  }

  protected executeMutation<Value>(_operation: RuneMutation,
    prepare: () => Result<PreparedMutation<Value>>): Result<Value> {
    const result = prepare();
    return result.ok ? this.commitPreparedMutation(result.value) : result;
  }

  protected commitPreparedMutation<Value>(plan: PreparedMutation<Value>): Result<Value> {
    return commitMutation(plan);
  }

  /**
   * The one trusted restoration entry point. Every target path either retains an owned node
   * (`{path, node}`) or requests a new one (`{path, create: true}`): history restoration retains
   * every node, snapshot replacement creates every node, and playback may mix the two. The target
   * must use this document's RuneSet, which restoration never changes.
   */
  protected prepareRestoreDocumentWithInsertions(input: RuneTreeJD,
    bindings: readonly RestorationTargetBinding[]): Result<PreparedDocumentRestoration>;
  protected prepareRestoreDocumentWithInsertions(input: RuneTreeJD | RuneTreeJD,
    bindings: readonly RestorationTargetBinding[]): Result<PreparedDocumentRestoration> {
    try {
      try {
        preflightDocument(input, limitsFor(this));
        if (!this.#storedInput && !hasOwnInputKeys(input, "runeSet", "rtInfo", "data")) {
          throw createValidError("restore.snapshot.incomplete", undefined, "RuneTree");
        }
        assertSchemaIdentity(input, "RuneTree");
        assertSchemaIdentity(input.runeSet, "RuneSet");
        const submitted = cloneJsonExact(input, "mixed restoration"),
          target = this.#processValidateInJD(submitted);
        if (hasOwnInputKeys(submitted, "runeSet", "rtInfo")) {
          const snapshot = <RuneTreeJD>submitted;
          assertSchemaIdentity(snapshot, "RuneTree");
          assertSchemaIdentity(snapshot.runeSet, "RuneSet");
          if (snapshot.$id !== RUNETREE_SCHEMA) {
            throw createValidError("restore.schema", undefined, "RuneTree");
          }
          assertAllowedKeys("RuneTree", ["$id", "rtInfo", "runeSet", "data", "lang"], snapshot);
          snapshot.data?.forEach(assertRTData);
          target.$id = RUNETREE_SCHEMA;
          target.runeSet = new RuneSet(snapshot.runeSet)[STORAGE_SNAPSHOT]();
          target.lang ??= "en";
        }
        const retained = bindings.filter((entry): entry is RestorationBinding => "node" in entry),
          {byPath, bound, live} = this.#restorationBindings(retained),
          guard = mutationGuard([(<RuneTree><unknown>this), ...live, ...bound]),
          requests = this.#mixedRestorationRequests(bindings);
        this.#validateRestorationTarget(target);
        const created = this.#createRestorationNodes(target, requests, byPath, bound),
          newGuard = mutationGuard(created),
          {writes, roots} = this.#planRestorationWrites(target, byPath, bound, live),
          info = copyInfoJD(target.rtInfo), lang = target.lang ?? "en",
          resolved = freeze([...byPath].map(([path, node]) => freeze({path, node})));
        if (!guard()) {
          throw new Error(ruleMessage("internal.restore.changed"));
        }
        const plan = prepareRestoration((<RuneTree><unknown>this), () => guard() && newGuard(), () => {
          for (const node of created) {
            restorationOwners.set(node, (<RuneTree><unknown>this));
          }
          for (const write of writes) {
            write();
          }
          this._data = roots;
          this.#rtInfo = info;
          this.#lang = lang;
          advanceMutationVersion((<RuneTree><unknown>this));
        }, target);
        return resultOk({plan, bindings: resolved});
      } catch (cause: unknown) {
        return resultError(cause instanceof RuneTreeError ? cause : ruleError(RuneTreeErrorCode.OPERATION_FAILED, "restore.prepare",
          undefined, {operation: "prepareRestoreDocumentWithInsertions"}, cause));
      }

    } catch (cause: unknown) {
      return resultErrorOrThrow(cause);
    }
  }

  protected commitPreparedRestoration(plan: PreparedRestoration, origin?: unknown, publish?: () => void): Result<boolean> {
    return commitRestoration((<RuneTree><unknown>this), plan, origin, publish);
  }

  // Baseline construction: Validate and construct initial roots; do not treat load-time insertions as edits.
  protected build(inJson: RuneTreeJD, limits?: Readonly<RuneTreeProcessingLimits>) {
    runWithStructuralAuthority((_scope) => {
      if (inJson.data && isArray(inJson.data)) {
        for (const rootNode of inJson.data) {
          resolveSymbolicRuneInput(this.constructionRuneSet, rootNode, this.#runeSet.name);
        }
      }
      const quickLocRef: RuneData[] = [];
      this.assertRootStruct(inJson.data);
      for (const topDataJD of (inJson.data ?? [])) {
        const validateResult = this.#validateStruct(topDataJD);
        if (!validateResult.ok) {
          throw validateResult.error;
        }
      }
      for (const topDataJD of (inJson.data ?? [])) {
        let topBuildData: RuneData;
        const buildResult = this.#buildStruct(topDataJD);
        if (buildResult.ok) {
          topBuildData = buildResult.value;
        } else {
          throw buildResult.error;
        }
        if (topDataJD.branches) {
          this.createSubData(topDataJD.branches, topBuildData);
        }
        quickLocRef.push(<RuneData>topBuildData);
        // Baseline state: Attach initial roots during loading rather than recording runtime additions.
        this._data.push(topBuildData);
      }
      for (const [idx, rtData] of quickLocRef.entries()) {
        rtData[INTERNAL_CHILD_INDEX] = idx;
      }
    }, limits ?? limitsFor(this));
  }

  // Candidate construction: Recursively assemble descendants for both initial loading and runtime root additions.
  protected createSubData(childrenJD: RuneDataJD[], parentRef: RuneData) {
    for (const childRef of childrenJD) {
      const validateResult = this.#validateStruct(childRef, incrementalStructure(this.constructionRuneSet.getRune(childRef.rune))
        ? {rune: parentRef.runeId, stave: parentRef.stave} : parentRef[STORAGE_SNAPSHOT](false));
      if (!validateResult.ok) {
        throw validateResult.error;
      }
    }
    const quickLocRef: RuneData[] = [];

    for (const childJD of childrenJD) {
      let newNode: RuneData;
      const buildResult = this.#buildStruct(childJD, parentRef);
      if (buildResult.ok) {
        newNode = buildResult.value;
      } else {
        throw buildResult.error;
      }
      if (childJD.branches) {
        try {
          this.createSubData(childJD.branches, newNode);
        } catch (cause: unknown) {
          throw ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "record.child.structure", {stave: childJD.stave},
            {jdType: "RuneTree", operation: "createSubData"}, cause);
        }
      }
      quickLocRef.push(newNode);
      // Construction delegation: Attach prepared descendants through the internal path without public edit notifications.
      parentRef[INTERNAL_ADD_CHILD](newNode);
    }

    for (const [idx, rtData] of quickLocRef.entries()) {
      rtData[INTERNAL_CHILD_INDEX] = idx;
    }
  }

  // Validation: Enforce root cardinality against the complete proposed collection before insertion.
  /** Active construction definitions can differ from the original data baseline during repair. */
  protected get constructionRuneSet(): IRuneSet {
    return this.#runeSet;
  }

  protected assertRootStruct(dataJDArray: RuneDataJD[] | undefined): void {
    const rootEnt = this.constructionRuneSet.runes[0];
    if (!rootEnt || !dataJDArray) {
      return;
    }

    const valid = asStoredRuneValidator(rootEnt).assertStruct(
      {stave: ROOT_RUNE_NAME, rune: 0, branches: dataJDArray},
      undefined
    );
    if (!valid) {
      throw ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "tree.root.structure", undefined,
        {jdType: "RuneTree", operation: "assertRootStruct"});
    }
  }

  // Root deletion: Validate cardinality, remove the root, and reindex remaining roots.
  protected prepareDeleteRoot(childRef: string): Result<PreparedMutation<IRuneData>> {
    try {
      const locIdx = this._data.findIndex((entry) => entry.stave === childRef),
        rtnChild = this._data[locIdx];
      if (!rtnChild) {
        return resultError(ruleError(RuneTreeErrorCode.MISSING_REFERENCE, "record.child.missing", {key: childRef}));
      }

      const deleteRestrictResult = validateDelete(rtnChild, this._data);
      if (!deleteRestrictResult.ok) {
        return deleteRestrictResult;
      }

      try {
      // With the built-in checks, validateDelete covers everything a removal can break.
        if (!this.#incrementalRootStructure()) {
          this.assertRootStruct(this._data.filter((root) => root !== rtnChild).map((root) => root[STORAGE_SNAPSHOT](true)));
        }
      } catch (cause: unknown) {
        return resultError(ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "tree.root.delete-structure", undefined,
          {operation: "deleteChild", jdType: "RuneTree"}, cause));
      }

      const details = {operation: <const>"deleteChild",
        path: "/",
        index: locIdx,
        changesData: true,
        metadata: []};
      attachLazySnapshot(details, "before", () => rtnChild[STORAGE_SNAPSHOT](true));
      return resultOk(prepareOwnedMutation((<RuneTree><unknown>this), details,
        mutationGuard([(<RuneTree><unknown>this), ...this._data]), () => {
          runWithStructuralAuthority((scope) => {
            scope.grant(rtnChild);
            for (const root of this._data) {
              scope.grant(root);
            }
            this._data.splice(locIdx, 1);
            rtnChild[INTERNAL_PARENT_REF] = undefined;
            rtnChild[INTERNAL_CHILD_INDEX] = 0;
            for (let position = locIdx; position < this._data.length; position += 1) {
              const root = this._data[position];
              if (root) {
                root[INTERNAL_CHILD_INDEX] = position;
              }
            }
          });
          revokeStructuralAuthority(rtnChild);
          advanceMutationVersion((<RuneTree><unknown>this));
          return resultOk(<IRuneData>rtnChild);
        }));

    } catch (cause: unknown) {
      return resultErrorOrThrow(cause);
    }
  }

  #finalizeDocumentModified(before: Info): MetadataChange {
    this.#rtInfo.modified = Date.now();
    advanceMutationVersion((<RuneTree><unknown>this));
    return freeze({path: "/", before: freeze(copyInfoJD(before)), after: freeze(copyInfoJD(this.#rtInfo))});
  }

  #createSavepoint() {
    const roots = [...this._data], info = copyInfoJD(this.#rtInfo), lang = this.#lang,
      original = new Set<RuneData>(), members = new Set<RuneData>(), writes: Array<() => void> = [],
      restoreBudget = captureProcessingSavepoint((<RuneTree><unknown>this)),
      capture = (nodes: RuneData[], parent: RuneData | undefined, depth: number): void => {
        nodes.forEach((node, index) => {
          original.add(node);
          const children = node[INTERNAL_CHILDREN]?.slice();
          let restore = nodeRestorers.get(node);
          if (restore) {
            writes.push(restore({data: node[STORAGE_SNAPSHOT](), parent, children, depth, index}));
            if (children) {
              capture(children, node, depth + 1);
            }
          }
        });
      };
    capture(roots, undefined, 0);

    const close = trackSavepointMembers((<RuneTree><unknown>this), members),
      rollback = () => {
        const {live} = this.#restorationBindings([]), detachWrites: Array<() => void> = [];
        this.#planDetachedRestoration([...new Set([...live, ...members])], original, detachWrites);
        for (const member of members) {
          if (!original.has(member)) {
            restorationOwners.delete(member);
          }
        }
        restoreBudget(() => {
          for (const write of detachWrites) {
            write();
          }
          for (const write of writes) {
            write();
          }
          this._data = roots;
          this.#rtInfo = info;
          this.#lang = lang;
          advanceMutationVersion((<RuneTree><unknown>this));
        });
      };
    return {rollback, close};
  }

  /** The built-in root checker, when neither assertRootStruct nor the root entity's checks are replaced. */
  #incrementalRootStructure() {
    return this.assertRootStruct === RuneTree.prototype.assertRootStruct
      ? incrementalStructure(this.constructionRuneSet.runes[0]) : undefined;
  }

  /** Root insertion check: only the new root's relationships can change, so avoid copying every root. */
  #assertRootAddition(candidate: RuneData): void {
    const structure = this.#incrementalRootStructure(), rootEnt = this.constructionRuneSet.runes[0];
    if (!structure || !rootEnt) {
      this.assertRootStruct([...this._data.map((root) => root[STORAGE_SNAPSHOT](true)), candidate[STORAGE_SNAPSHOT](true)]);
      return;
    }
    let sameRune = 0;
    for (const root of this._data) {
      if (root.runeId === candidate.runeId) {
        sameRune += 1;
      }
    }
    structure.assertChildAddition(rootEnt, {stave: ROOT_RUNE_NAME, rune: 0}, undefined, {rune: candidate.runeId, stave: candidate.stave},
      this._data.length, sameRune);
  }

  #invokeDataFactory(data: RuneDataJD, rune: IRune, parent?: RuneData): RuneData {
    const factory = this.createDataNode;
    // eslint-disable-next-line no-use-before-define
    if (factory !== nativeDocumentFactory && isSharedRuneSet(rune.runeSet)) {
      throw createValidError("tree.factory.definition", undefined, "createDataNode");
    }
    // eslint-disable-next-line no-use-before-define
    if (factory === nativeDocumentFactory) {
      return this.#storedInput ? new StoredRuneData(data, rune, parent) : new RuneData(dataToRTJD(data), rune, parent);
    }
    return factory.call((<RuneTree><unknown>this), this.#storedInput ? <RuneDataJD><unknown>data : dataToRTJD(data), rune, parent);
  }

  #prepareStructuralChange(operation: "renameBranch" | "moveBranch", path: string,
    keyOrParent: string, index?: number,
    diagnosticOperation: "renameBranch" | "moveBranch" | "reorderBranch" = operation): Result<PreparedMutation<boolean>> {
    try {
      const {live} = this.#restorationBindings([]), guard = mutationGuard([(<RuneTree><unknown>this), ...live]),
        {target, bindings, effect} = structuralCandidate((<RuneTree><unknown>this), operation, documentPath(path),
          operation === "moveBranch" ? documentPath(keyOrParent) : keyOrParent, index, diagnosticOperation);
      if (!effect.changesData) {
        return resultOk(prepareOwnedMutation((<RuneTree><unknown>this), effect, guard, () => resultOk(false), target));
      }
      this.#validateRestorationTarget(target, live);
      const {byPath, bound} = this.#restorationBindings(bindings),
        {writes, roots} = this.#planRestorationWrites(target, byPath, bound, live);
      if (!guard()) {
        throw new Error(ruleMessage("internal.structure.changed"));
      }
      return resultOk(prepareOwnedMutation((<RuneTree><unknown>this), effect, guard, () => {
        for (const write of writes) {
          write();
        }
        this._data = roots;
        advanceMutationVersion((<RuneTree><unknown>this));
        return resultOk(true);
      }, target));
    } catch (cause: unknown) {
      return resultError(cause instanceof RuneTreeError ? cause
        : ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "tree.structure.prepare", {operation: diagnosticOperation},
          {jdType: "RuneTree", operation: diagnosticOperation, path: [typeof path === "string" ? path : ""]}, cause));
    }
  }

  #mixedRestorationRequests(bindings: readonly RestorationTargetBinding[]): Map<string, RestorationTargetBinding> {
    const requests = new Map<string, RestorationTargetBinding>();
    for (const entry of bindings) {
      if (!entry || typeof entry.path !== "string" || requests.has(entry.path) ||
        (("node" in entry) === ("create" in entry)) || ("create" in entry && entry.create !== true)) {
        throw new Error(ruleMessage("internal.restore.binding-target"));
      }
      requests.set(entry.path, {...entry});
    }
    return requests;
  }

  #createRestorationNodes(target: RuneTreeJD, requests: Map<string, RestorationTargetBinding>,
    byPath: Map<string, RuneData>, bound: Set<RuneData>): RuneData[] {
    const created: RuneData[] = [], seen = new Set<string>(),
      walk = (nodes: readonly RuneDataJD[], prefix: string, parent?: RuneData): void => {
        for (const data of nodes) {
          const path = prefix === "/" ? "/" + data.stave : prefix + "/" + data.stave, request = requests.get(path),
            rune = this.#runeSet.getRune(data.rune);
          if (!request || !rune) {
            throw ruleError(RuneTreeErrorCode.MISSING_REFERENCE, "restore.binding.missing", undefined,
              {operation: "prepareRestoreDocumentWithInsertions", path: [path]});
          }
          seen.add(path);
          let node = byPath.get(path);
          if ("create" in request) {
            // eslint-disable-next-line no-use-before-define
            const input = this.createDataNode === nativeDocumentFactory ? localNodeInput(data) : data;
            node = this.#invokeDataFactory(structuredClone(input), rune, parent);
            assertFreshRestorationNode(node, data, rune, parent);
            if (bound.has(node)) {
              throw new Error(ruleMessage("internal.restore.factory-duplicate"));
            }
            created.push(node);
            byPath.set(path, node);
            bound.add(node);
          }
          if (!node) {
            throw new Error(ruleMessage("internal.restore.binding-retained"));
          }
          walk(data.branches ?? [], path, node);
        }
      };
    walk(target.data ?? [], "/");
    if (seen.size !== requests.size) {
      throw new Error(ruleMessage("internal.restore.binding-nonexistent"));
    }
    return created;
  }

  #restorationBindings(bindings: readonly RestorationBinding[]) {
    const byPath = new Map<string, RuneData>(), bound = new Set<RuneData>(), live: RuneData[] = [],
      walk = (nodes: readonly RuneData[]): void => {
        for (const node of nodes) {
          live.push(node);
          walk(node[INTERNAL_CHILDREN] ?? []);
        }
      };
    walk(this._data);
    for (const binding of bindings) {
      if (byPath.has(binding.path) || bound.has(binding.node) || restorationOwners.get(binding.node) !== this) {
        throw new Error(ruleMessage("internal.restore.binding-invalid"));
      }
      byPath.set(binding.path, binding.node);
      bound.add(binding.node);
    }
    return {byPath, bound, live};
  }

  #validateRestorationTarget(target: RuneTreeJD, nativeStructuralNodes?: readonly RuneData[]): void {
    preflightDocument(target, limitsFor(this));
    if (!jsonEqual(target.runeSet, storageSnapshot<RuneSetJD>(this.#runeSet))) {
      throw ruleError(RuneTreeErrorCode.RUNESET_MISMATCH, "restore.runeset.mismatch");
    }
    if (nativeStructuralNodes && validateNativeStructuralTarget((<RuneTree><unknown>this), nativeStructuralNodes,
      target, this.#runeSet, RuneTree[STORAGE_ASSERT])) {
      return;
    }
    // Construction validates detached normalized storage/structure without input converters.
    const candidate = this.restorationCandidate(target);
    if (!jsonEqual(candidate, target)) {
      throw new Error(ruleMessage("internal.restore.validation-changed"));
    }
  }

  #planRestorationWrites(target: RuneTreeJD, byPath: Map<string, RuneData>,
    bound: Set<RuneData>, live: RuneData[]) {
    const writes: Array<() => void> = [], used = new Set<RuneData>(),
      build = (data: RuneDataJD, path: string, parent: RuneData | undefined, depth: number, index: number): RuneData => {
        const node = byPath.get(path), rune = this.#runeSet.getRune(data.rune);
        if (!node || this.restorationRune(node) !== rune || used.has(node)) {
          throw new Error(ruleMessage("internal.restore.identity"));
        }
        used.add(node);
        const children = data.branches?.map((child, childIndex) => build(child, `${path}/${child.stave}`, node, depth + 1, childIndex)),
          restore = nodeRestorers.get(node);
        if (!restore) {
          throw new Error(ruleMessage("internal.restore.capability"));
        }
        writes.push(restore({data, parent, children, depth, index}));
        return node;
      },
      roots = (target.data ?? []).map((data, index) => build(data, "/" + data.stave, undefined, 0, index));
    if (used.size !== bound.size) {
      throw new Error(ruleMessage("internal.restore.binding-unused"));
    }
    this.#planDetachedRestoration(live, used, writes);
    return {writes, roots};
  }

  #planDetachedRestoration(live: RuneData[], used: Set<RuneData>, writes: Array<() => void>): void {
    const removed = new Set(live.filter((node) => !used.has(node))),
      detached = (node: RuneData, parent: RuneData | undefined, depth: number, index: number): void => {
        const children = node[INTERNAL_CHILDREN]?.filter((child) => removed.has(child)),
          data = node[STORAGE_SNAPSHOT]();
        // Detached history objects retain bookkeeping even when presence rules no longer hold.
        if (parent?.runeDefinition.childKeys === "indexed") {
          data.stave = makeIndexedStave(index);
          if (data.rtInfo) {
            data.rtInfo.name = data.stave;
          }
        }
        children?.forEach((child, childIndex) => detached(child, node, depth + 1, childIndex));
        const restore = nodeRestorers.get(node);
        if (!restore) {
          throw new Error(ruleMessage("internal.restore.detached"));
        }
        writes.push(restore({data, parent, children, depth, index}));
      };
    for (const node of removed) {
      if (!node[INTERNAL_PARENT_REF] || !removed.has(node[INTERNAL_PARENT_REF])) {
        detached(node, undefined, 0, 0);
      }
    }
  }

  #snapshot(storage: boolean): RuneTreeJD {
    const snapshot: RuneTreeJD = {
      $id: RUNETREE_SCHEMA,
      rtInfo: copyInfoJD(this.#rtInfo),
      runeSet: storage ? storageSnapshot<RuneSetJD>(this.#runeSet) : this.#runeSet.toRTJ(),
      data: this._data.map((node) => (storage ? node[STORAGE_SNAPSHOT](true) : node.toRTJ(true)))
    };
    // Internal snapshots retain the default language; portable exports omit it.
    if (storage || this.#lang !== "en") {
      snapshot.lang = this.#lang;
    }
    return snapshot;
  }
  // Baseline validation: Input normalization checks storage/depth validity and initializes baseline metadata.
  #processValidateInJD(inJD: RuneTreeJD | RuneTreeInput | RuneSetJD | RuneSetInput): RuneTreeJD {
    let rtnJson: RuneTreeJD,
      setOrJson: RuneTreeJD | RuneSetJD;

    if (inJD instanceof RuneSet) {
      rtnJson = {

        $id: RUNETREE_SCHEMA,
        rtInfo: createStubInfoJD(inJD.name + ".json"),
        runeSet: storageSnapshot<RuneSetJD>(inJD),
        data: []
      };
    } else if (!isObjectOrFunction(inJD) || !isRuneStoreValue(<IntAny>inJD)) {
      throw ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "doc.input.object", undefined,
        {jdType: "RuneTree", operation: "processValidateInJD"});
    } else {
      setOrJson = <RuneTreeJD | RuneSetJD | RuneTreeJD>inJD;
      if (hasOwn(setOrJson, "data") && !isArray(setOrJson.data)) {
        throw ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "doc.data.array", undefined,
          {jdType: "RuneTree", operation: "processValidateInJD"});
      }
      if (hasOwnKey(setOrJson, "runeSet")) {
        assertAllowedKeys("RuneTree", ["$id", "rtInfo", "runeSet", "data", "lang"], setOrJson);
        const rtj = <RuneTreeJD>setOrJson,
          normalizedData = isArray(rtj.data) ? rtj.data.map((d) => normalizeDataInput(d)) : [],
          normDesc = normalizeRuneSetInput(rtj.runeSet),
          docInfo = normalizeDocumentInfo(rtj.rtInfo, this.#storedInput);
        rtnJson = {

          $id: typeof rtj.$id === "string" ? rtj.$id : RUNETREE_SCHEMA,
          rtInfo: docInfo,
          runeSet: normDesc,
          data: normalizedData
        };
        if (rtj.lang !== undefined) {
          rtnJson.lang = rtj.lang;
        }
      } else if (hasOwnKey(inJD, "fields") && hasOwnKey(inJD, "runes")) {
        const runeSet = <RuneSetJD>inJD;
        if (runeSet.$id !== undefined && runeSet.$id !== RUNE_SET_SCHEMA) {
          throw createValidError("doc.runeset.schema", undefined, "RuneTree");
        }
        const definition = normalizeRuneSetInput(runeSet);
        rtnJson = {

          $id: RUNETREE_SCHEMA,
          rtInfo: createStubInfoJD(definition.rtInfo.name + ".rtj"),
          runeSet: definition,
          data: []
        };
      } else {
        // don't know what it is - send through std error
        rtnJson = <RuneTreeJD>inJD;
      }
    }

    return rtnJson;
  }

  // undefined parent is root
  // Validation: Resolve rune and enforce structure before constructing or attaching a candidate.
  #validateStruct (inDataJD: RuneDataJD, parent?: RuneDataJD): Result<boolean> {
    const entRef = this.constructionRuneSet.getRune(inDataJD.rune);
    if (entRef) {
      if (typeof inDataJD.rune === "string") {
        inDataJD.rune = entRef.id;
      }
      try {
        // Loading and insertion already checked the whole input as ordinary data. The built-in checker needs only this
        // record and its direct children, so do not rescan every descendant at every level.
        const structure = incrementalStructure(entRef);
        if (structure) {
          structure.assertStagedStructure(entRef, inDataJD, parent);
        } else {
          asStoredRuneValidator(entRef).assertStruct(inDataJD, parent);
        }
      } catch (cause: unknown) {
        return resultError(ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "record.structure", {stave: inDataJD.stave},
          {jdType: "RuneTree", operation: "validateStruct"}, cause));
      }
    } else {
      return resultError(ruleError(RuneTreeErrorCode.MISSING_REFERENCE, "rune.unknown", {rune: inDataJD.rune, runeset: this.#runeSet.name},
        {jdType: "RuneTree", operation: "validateStruct"}));
    }
    return resultOk(true);
  }

  // Node factory: Resolve definitions before dispatching subclass-aware construction.
  #buildStruct(inDataJD: RuneDataJD, parent?: RuneData): Result<RuneData> {
    const entRef = this.constructionRuneSet.getRune(inDataJD.rune);
    let buildData: RuneData;
    if (!entRef) {
      return resultError(ruleError(RuneTreeErrorCode.MISSING_REFERENCE, "rune.unknown", {rune: inDataJD.rune, runeset: this.#runeSet.name},
        {jdType: "RuneTree", operation: "buildStruct"}));
    }
    if (typeof inDataJD.rune === "string") {
      inDataJD.rune = entRef.id;
    }
    try {
      // Node factory: Build baseline and candidate nodes through the protected subclass factory.
      buildData = constructFreshNode(RuneData, (data) => this.#invokeDataFactory(data, entRef, parent), inDataJD, entRef, parent,
        // eslint-disable-next-line no-use-before-define
        this.createDataNode === nativeDocumentFactory);
      restorationOwners.set(buildData, (<RuneTree><unknown>this));
    } catch(cause: unknown) {
      return resultError(ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "record.build", {stave: inDataJD.stave},
        {jdType: "RuneTree", operation: "buildStruct"}, cause));
    }

    if (!buildData) {
      return resultError(ruleError(RuneTreeErrorCode.DATA_STRUCTURE, "record.build.unknown", {stave: inDataJD.stave},
        {jdType: "RuneTree", operation: "buildStruct"}));
    } else {
      return resultOk(buildData);
    }
  }

  static [STORAGE_ASSERT](inJson: RuneTreeJD) {
    const label = "RuneTree" + (inJson?.rtInfo?.name ? "." + inJson.rtInfo.name : "");
    if (inJson instanceof RuneTree) {
      throw createValidError("doc.input.nested-tree", undefined, label);
    }

    if (!isEmptyValue(inJson) && !jsonEqual(inJson, {})) {
      if (inJson.$id !== RUNETREE_SCHEMA) {
        throw createValidError("doc.schema.unknown", {schema: inJson.$id}, label);
      }
    } else {
      throw createValidError("doc.empty", undefined, "RuneTree.");
    }

    if (!isInfoInput(inJson.rtInfo)) {
      throw createValidError("doc.info.missing", undefined, label);
    }

    if (!inJson.runeSet || !inJson.runeSet.rtInfo || !isInfoInput(inJson.runeSet.rtInfo)) {
      throw createValidError("doc.runeset.missing", undefined, label);
    }
    assertSchemaIdentity(inJson, "RuneTree");
    assertSchemaIdentity(inJson.runeSet, "RuneSet");

    if (isArray(inJson.data) && inJson.data.length > 0 && !hasUniqKeys(inJson.data, true)) {
      throw createValidError("doc.roots.duplicate", undefined, label);
    }

    if (inJson.lang !== undefined && !isLanguage(inJson.lang)) {
      throw createValidError("doc.lang", undefined, label);
    }

    assertAllowedKeys(label,
      ["$id", "runeSet", "rtInfo", "data", "lang"], inJson);
  }
}


function constructDocument(input: RuneTreeJD | RuneTreeInput | RuneSetJD | RuneSetInput,
  options?: RuneTreeOptions, storage = true): Result<IRuneTree> {
  let rtnJson: IRuneTree;
  try {
    // eslint-disable-next-line no-use-before-define
    rtnJson = storage ? new StoredRuneTree(input, options)
      : new RuneTree(<RuneTreeJD | RuneTreeInput | RuneSetJD | RuneSetInput>input, options);
  } catch (cause: unknown) {
    if (cause instanceof RuneTreeError) {
      return resultError(cause);
    }
    return resultError(ruleError(RuneTreeErrorCode.OPERATION_FAILED, "doc.create", undefined, {operation: "tryCreateRuneTree"}, cause));
  }
  if (rtnJson) {
    return resultOk(<IRuneTree>rtnJson);
  } else {
    return resultError(ruleError(RuneTreeErrorCode.OPERATION_FAILED, "doc.create", undefined, {operation: "tryCreateRuneTree"}));
  }
}

/** Create an empty typed document from a TypedRuneSet. */
export function tryCreateRuneTree<M extends RuneModel>(input: TypedRuneSet<M>,
  options?: RuneTreeOptions): Result<TypedRuneTree<M>>;
/** Load input under an expected TypedRuneSet; the result is typed by that RuneSet. */
export function tryCreateRuneTree<M extends RuneModel>(input: unknown,
  options: RuneTreeCreateOptions & RuneTreeExpectOptions<TypedRuneSet<M>>): Result<TypedRuneTree<M>>;
export function tryCreateRuneTree(input: unknown,
  options: RuneTreeCreateOptions & RuneTreeExpectOptions): Result<IRuneTree>;
export function tryCreateRuneTree(input: RuneTreeJD | RuneTreeInput | RuneSetJD | RuneSetInput,
  options?: RuneTreeOptions): Result<IRuneTree>;
// Implementation signature (not callable): overload results above narrow the shared runtime result.
export function tryCreateRuneTree(input: unknown,
  options?: RuneTreeOptions | (RuneTreeCreateOptions & RuneTreeExpectOptions)): Result<unknown> {
  if (hasExpectOptions(options)) {
    return createExpectedDocument<RuneTreeOptions>(input, options, ["limits", "runeSet"],
      (value, opts) => constructDocument(value, opts, false), true);
  }
  return constructDocument(<RuneTreeJD | RuneTreeInput | RuneSetJD | RuneSetInput>input,
    <RuneTreeOptions | undefined>withoutUnsetExpectOptions(options), false);
}

export function tryCreateStoredRuneTree(input: unknown,
  options?: RuneTreeOptions | (RuneTreeCreateOptions & RuneTreeExpectOptions)): Result<IRuneTree> {
  if (hasExpectOptions(options)) {
    return createExpectedDocument<RuneTreeOptions>(input, options, ["limits", "runeSet"], constructDocument);
  }
  return constructDocument(<RuneTreeJD | RuneSetJD>input, <RuneTreeOptions | undefined>withoutUnsetExpectOptions(options));
}

const nativeDocumentFactory = getOwnPropertyDescriptor(RuneTree.prototype, "createDataNode")?.value;

registerStructuralSurface(RuneTree.prototype);

export interface RuneTreeOptions {
  readonly runeSet?: IRuneSet;
  readonly limits?: Partial<RuneTreeProcessingLimits>;
}

/** Construction options that may be combined with expect (a reusable RuneSet cannot). */
export interface RuneTreeCreateOptions {
  readonly limits?: Partial<RuneTreeProcessingLimits>;
}

type StoredTreeConstructor = Omit<typeof RuneTree, "prototype"> & {
  readonly prototype: RuneTree;
  new(input: RuneTreeJD | RuneTreeInput | RuneSetJD | RuneSetInput, options?: RuneTreeOptions): RuneTree;
};

export const StoredRuneTree = <StoredTreeConstructor><unknown>storageConstructor(RuneTree, 2);
export type StoredRuneTree = RuneTree;
