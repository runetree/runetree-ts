// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Shared, host-free checks for the actual packaged Node and browser entry points.
export function checkSchemaDocumentContract(api, check) {
  const stamp = 1800000000000,
    info = name => ({name, uniqId: "123e4567-e89b-42d3-a456-426614174000", created: stamp, modified: stamp}),
    schema = {$id: api.RUNETREE_SCHEMA[0], rtInfo: info("schema.rtj"), runeSet: {
      $id: api.RUNE_SET_SCHEMA, rtInfo: info("definition"),
      fields: [{id: 2, key: "tags", type: "ary-str", required: true, constraint: {enum: ["red", "blue"]}}],
      runes: [{id: 1, name: "item", fields: [2], parentIds: [0], minCount: 1}]
    }, data: []},
    before = JSON.stringify(schema),
    loaded = api.tryLoadSchemaDocument(schema);
  check(loaded.ok, "required-root schema loads");
  check(!api.tryCreatePortableRuneTree(schema).ok, "ordinary empty data remains strict");
  check(!api.tryInstantiateDataDocument(loaded.value, []).ok, "empty initialization fails");
  check(!api.tryInstantiateDataDocument(loaded.value, [{rune: 1, stave: "item", tags: ["green"]}]).ok,
    "collection enum rejects invalid members");
  const initialized = api.tryInstantiateDataDocument(loaded.value, [{rune: 1, stave: "item", tags: ["red", "blue"]}]);
  check(initialized.ok, "complete initialization succeeds");
  const populated = initialized.value.toRTJ(), populatedBefore = JSON.stringify(populated),
    extracted = api.tryExtractSchemaDocument(populated);
  check(extracted.ok && extracted.value.document.data.length === 0, "extraction returns schema without records");
  check(JSON.stringify(populated) === populatedBefore, "extraction preserves source");
  check(!api.tryLoadSchemaDocument(populated).ok, "schema loading rejects populated input");
  const exported = api.exportSchemaDocument(loaded.value);
  check(api.tryParseSchemaDocument(JSON.stringify(exported)).ok, "schema save/reopen succeeds");
  check(!api.tryParseSchemaDocument(JSON.stringify(exported), {maxBytes: 4}).ok, "parse byte budget enforced");
  check(!api.tryLoadSchemaDocument(schema, {limits: {maxTotalStringCodeUnits: 8}}).ok, "schema processing budget enforced");
  for (const field of [
    {id: 3, key: "unused", type: "sd-index"},
    {id: 3, key: "unused", type: "vec3", constraint: {uniqueItems: false}},
    {id: 3, key: "unused", type: "ary-str", constraint: {const: "red"}}
  ]) {
    const invalid = structuredClone(schema);
    invalid.runeSet.fields.push(field);
    check(!api.tryLoadSchemaDocument(invalid).ok, "unused invalid schema field rejected");
    invalid.data = [{rune: 1, stave: "item", tags: ["red"]}];
    check(!api.tryCreatePortableRuneTree(invalid).ok, "unused invalid populated field rejected");
    check(!api.tryExtractSchemaDocument(invalid).ok, "invalid definition cannot be extracted");
  }
  check(JSON.stringify(schema) === before, "schema input remains unchanged");
  exported.rtInfo.name = "detached.rtj";
  check(loaded.value.document.rtInfo.name === "schema.rtj", "schema export is detached");
}
