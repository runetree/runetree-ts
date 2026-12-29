// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {tryCreateRuneTree, tryCreatePortableRuneTree, RuneTree, RuneTreeError, RuneFieldType, type ChildKeys,
  type FuncValueInput, type FieldConstraint,
  type RuneTreeJD, type IRuneTree, type IRuneData, type IRuneField, type IRune,
  type IRuneSet, type RuneDataJD, type RuneFieldJD, type RuneJD,
  type RuneSetJD, type JDRecord, type Result} from 'runetree';
import {type PreparedMutation} from 'runetree/extend';
import {tryCreatePortableRuneSet, tryParsePortableRuneSet, type RuneSetParsePortableOptions} from 'runetree';

declare const standaloneInput: unknown;
const standaloneOptions: RuneSetParsePortableOptions = {maxBytes: 1024};
const parsedStandalone: Result<IRuneSet> = tryParsePortableRuneSet(standaloneInput, standaloneOptions);
const createdStandalone: Result<IRuneSet> = tryCreatePortableRuneSet(standaloneInput);
// @ts-expect-error standalone RuneSet processing budgets are fixed
tryParsePortableRuneSet(standaloneInput, {limits: {maxDepth: 1}});
// @ts-expect-error raw byte limit is numeric
tryParsePortableRuneSet(standaloneInput, {maxBytes: '1024'});
declare const unwrapResult: Result<number>;
const unwrappedNumber: number = unwrapResult.unwrap();
const defaultedNumber: number = unwrapResult.unwrap(0);
const optionalNumber: number | undefined = unwrapResult.unwrap(undefined);
const alternateValue: number | string = unwrapResult.unwrap('fallback');
// @ts-expect-error a fallback does not eliminate the successful value type
const invalidDefaultedValue: string = unwrapResult.unwrap('fallback');
// @ts-expect-error an explicit undefined fallback can return undefined
const invalidOptionalValue: number = unwrapResult.unwrap(undefined);
// @ts-expect-error unwrap accepts at most one fallback
unwrapResult.unwrap(0, 1);
if (unwrapResult.ok) {
  const knownSuccess: number = unwrapResult.unwrap();
} else {
  const knownFailure: string = unwrapResult.unwrap('fallback');
  const throwingFailure: never = unwrapResult.unwrap();
}
import {tryLoadSchemaDocument, tryParseSchemaDocument, tryExtractSchemaDocument,
  exportSchemaDocument, tryInstantiateDataDocument, type SchemaDocument} from 'runetree';
const schemaResult = tryLoadSchemaDocument({});
if (schemaResult.ok) {
  const schema: SchemaDocument = schemaResult.value;
  const envelope: RuneTreeJD = exportSchemaDocument(schema);
  const initialized: Result<IRuneTree> = tryInstantiateDataDocument(schema, []);
  // @ts-expect-error schema handles do not expose data-runtime edits
  schema.setKey('title', 'invalid');
}
const parsedSchema: Result<SchemaDocument> = tryParseSchemaDocument('{}', {maxBytes: 1024});
const extractedSchema: Result<SchemaDocument> = tryExtractSchemaDocument({}, {limits: {maxRecords: 100}});
// @ts-expect-error extension hooks are not part of the application entry
import {RuneMutation} from 'runetree';
// @ts-expect-error internal helpers are not reachable through the package exports
import {normDataJD as probe} from 'runetree/util/immutables.js';
const extendPlan: PreparedMutation<boolean> | undefined = undefined;
const erase: FuncValueInput = () => undefined;
declare const input: import("runetree").RuneTreeJD;
declare const parsedPortable: unknown;
const portable: Result<IRuneTree> = tryCreatePortableRuneTree(parsedPortable);
if (portable.ok) {
  const loadedPortable: IRuneTree = portable.value;
} else {
  const portableError: RuneTreeError = portable.error;
}
const runtime: IRuneTree = new RuneTree(input);
const synchronousValue: Result<number> = runtime.manage(() => 42);
// @ts-expect-error Transactions require synchronous callbacks.
runtime.manage(async () => 42);
// @ts-expect-error Concrete trees also reject promise-returning callbacks.
new RuneTree(input).manage(() => Promise.resolve(42));
const profile: Partial<import('runetree').RuneTreeProcessingLimits> = {maxRecords: 1000, maxDepth: 32};
const limited: Result<IRuneTree> = tryCreateRuneTree(input, {limits: profile});
const limitedPortable: Result<IRuneTree> = tryCreatePortableRuneTree(parsedPortable, {limits: profile});
// @ts-expect-error former independent controls are not policy fields
const formerLimit: Partial<import('runetree').RuneTreeProcessingLimits> = {maxPerChild: 100};
// @ts-expect-error default profiles are immutable
(await import('runetree')).DEFAULT_PROCESSING_LIMITS.maxRecords = 1;
const renameResult: Result<boolean> = runtime.renameBranch('/home', 'renamed');
const moveResult: Result<boolean> = runtime.moveBranch('/home', '/', 0);
const reorderResult: Result<boolean> = runtime.reorderBranch('/home', 0);
declare const location: import('runetree/extend').NodeLocation;
const parentPath: string = location.parentPath;
declare const structural: import('runetree/extend').StructuralChange;
const relocations: readonly import('runetree/extend').NodeRelocation[] = structural.relocations;
// @ts-expect-error structural locations are readonly
location.index = 1;
// @ts-expect-error rename cannot change entity type
runtime.renameBranch('/home', 2);
// @ts-expect-error destination uses a path, not a node instance
runtime.moveBranch('/home', runtime.data[0]);
// @ts-expect-error reorder requires a final index
runtime.reorderBranch('/home');
const saved: RuneTreeJD = runtime.toRTJ();
const savedRecords: RuneDataJD[] = saved.data;
// @ts-expect-error portable RuneTreeJD requires a data array
const missingDataDoc: RuneTreeJD = {$id: saved.$id, rtInfo: saved.rtInfo, runeSet: saved.runeSet};
void savedRecords;
void missingDataDoc;
const description: IRuneSet = runtime.runeSet;
const savedDesc: RuneSetJD = description.toRTJ();
declare const item: IRuneField;
declare const entity: IRune;
declare const data: IRuneData;
// @ts-expect-error legacy boolean/strict Entity API has been removed
entity.validData(data.data);
// @ts-expect-error consuming key validation helper is no longer exported
const removedHelper: typeof import('runetree').validObjKeys = undefined;
const valueType: RuneFieldType = RuneFieldType.STRING;
const fieldRequired: boolean = item.required;
const runeMinCount: number = entity.minCount;
const runeMaxCount: number = entity.maxCount;
const childKeys: ChildKeys = entity.childKeys;
// @ts-expect-error the old rule property has been removed
entity.rule;
// @ts-expect-error entities do not have item value constraints
entity.constraint;
// @ts-expect-error an item value constraint is not a structural limiter
const badRule: ChildKeys = item.constraint;
const indexedChildren: ChildKeys = "indexed";
// @ts-expect-error limiter values cannot be used as value types
const badType: RuneFieldType = "indexed";
const savedItem: RuneFieldJD = item.toRTJ();
const constraint: FieldConstraint = {enum: [false, 0, ''], const: false,
  minimum: 0, maximum: 10, exclusiveMinimum: -1, exclusiveMaximum: 11, multipleOf: 0.1,
  minLength: 0, maxLength: 10, minItems: 0, maxItems: 10, uniqueItems: true,
  minProperties: 0, maxProperties: 10};
const constrainedItem: RuneFieldJD = {...savedItem, constraint};
const runtimeConstraint: FieldConstraint | undefined = item.constraint;
// @ts-expect-error constraint choices cannot contain null
const nullConstraint: FieldConstraint = {const: null};
// @ts-expect-error constraint choices cannot contain objects
const objectConstraint: FieldConstraint = {enum: [{}]};
const savedEntity: RuneJD = entity.toRTJ();
const savedData: RuneDataJD = data.toRTJ(true);
const record: JDRecord = savedData;
// @ts-expect-error callback configuration is not code-free JSON Data
const badConfigData: JDRecord = converter;
const loaded = tryCreateRuneTree(input);
if (loaded.ok) {
  const result: Result<boolean> = loaded.value.setNameLang('consumer.json', 'en');
  const child = loaded.value.getBranch('/home');
  if (child.ok) {
    if (!Array.isArray(child.value)) { const node: IRuneData = child.value; node.setKey('title', 'Valid'); }
  }
  else { const error: RuneTreeError = child.error; }
} else { const error: RuneTreeError = loaded.error; }
// @ts-expect-error null is not accepted Item input
const nullInput: Parameters<FuncValueInput>[0] = null;
// @ts-expect-error functions cannot be stored as field values
const badValue: import('runetree').JDValue = () => 1;
// @ts-expect-error fixed inputs cannot return null storage
const badConverter: FuncValueInput = () => null;
// @ts-expect-error unknown errors are not successful boolean results
const badResult: Result<boolean> = {ok: true, value: 'yes'};
class DeltaNode extends (await import('runetree')).RuneData {
  protected override createDataNode(data: import('runetree').RuneDataJD,
    entity: import('runetree').IRune, parent?: import('runetree').RuneData): import('runetree').RuneData {
    return new DeltaNode(data, entity, parent);
  }
  prepareTitle(value: string): Result<import('runetree/extend').PreparedMutation<boolean>> {
    return this.prepareSetKey('title', value);
  }
  commit(plan: import('runetree/extend').PreparedMutation<boolean>): Result<boolean> {
    return this.commitPreparedMutation(plan);
  }
}
class DeltaDocument extends (await import('runetree')).RuneTree {
  protected override createDataNode(data: import('runetree').RuneDataJD,
    entity: import('runetree').IRune, parent?: import('runetree').RuneData): import('runetree').RuneData {
    return new DeltaNode(data, entity, parent);
  }
  restoreWithInsertions(input: import('runetree').RuneTreeJD,
    bindings: readonly import('runetree/extend').RestorationTargetBinding[]): Result<import('runetree/extend').PreparedDocumentRestoration> {
    return this.prepareRestoreDocumentWithInsertions(input, bindings);
  }
  commitState(plan: import('runetree/extend').PreparedRestoration): Result<boolean> {
    return this.commitPreparedRestoration(plan);
  }
}
declare const document: DeltaDocument;
const createBinding: import('runetree/extend').RestorationTargetBinding = {path: '/home', create: true};
// @ts-expect-error explicit creation requires true
const invalidBinding: import('runetree/extend').RestorationTargetBinding = {path: '/home', create: false};
// @ts-expect-error restoration preparation is protected
document.prepareRestoreDocumentWithInsertions(input, [createBinding]);
declare const node: DeltaNode;
// @ts-expect-error core preparation is protected, not an ordinary consumer API
node.prepareSetKey('title', 'value');
// @ts-expect-error plans have no public executable commit capability
node.prepareTitle('value').value.commit();
