// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Zero-dependency, runtime-agnostic public-API smoke suite for RuneTree.
// Must not import any Node, Deno, Bun, or DOM-specific modules.

function assert(condition, message) {
  if (!condition) {
    throw new Error(message || "Assertion failed");
  }
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message || "Values differ"}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function assertDeepEqual(actual, expected, message) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) {
    throw new Error(`${message || "Deep values differ"}:\n  expected: ${b}\n  actual:   ${a}`);
  }
}

export function runSmokeSuite(api, targetLabel = "unknown") {
  const checks = [];
  const runCheck = (name, fn) => {
    const start = typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();
    try {
      fn();
      const end = typeof performance !== "undefined" && typeof performance.now === "function"
        ? performance.now()
        : Date.now();
      checks.push({name, ok: true, durationMs: Number((end - start).toFixed(3))});
    } catch (error) {
      const end = typeof performance !== "undefined" && typeof performance.now === "function"
        ? performance.now()
        : Date.now();
      checks.push({
        name,
        ok: false,
        durationMs: Number((end - start).toFixed(3)),
        error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
      });
    }
  };

  // Shared schema used across checks
  let editorRunes;
  let tree;
  let savedBytes;

  runCheck("exports-and-crypto-info", () => {
    assert(typeof api.VERSION === "string" && api.VERSION.length > 0, "VERSION should be a non-empty string");
    assert(api.RUNESET_LIMITS && api.RUNESET_LIMITS.maxRunes === 63, "RUNESET_LIMITS.maxRunes should be 63");
    assert(api.RUNESET_LIMITS.maxFields === 126, "RUNESET_LIMITS.maxFields should be 126");
    assert(typeof api.defineRuneSet === "function", "defineRuneSet missing");
    assert(typeof api.typedRuneSet === "function", "typedRuneSet missing");
    assert(typeof api.tryParsePortableRuneTree === "function", "tryParsePortableRuneTree missing");

    const info = api.createInfoJD("smoke.rtj");
    assertEqual(info.name, "smoke.rtj", "createInfoJD name");
    assert(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(info.uniqId),
      `createInfoJD should emit RFC UUIDv4, got ${info.uniqId}`,
    );
  });

  runCheck("define-and-typed-runeset", () => {
    editorRunes = api.defineRuneSet("editorRunes", [
      {
        scene: {
          rule: "req_single",
          branches: ["layer"],
          fields: {
            title: {type: "str", minLength: 1, maxLength: 64},
            createdOn: "date",
            sceneId: "uuid",
          },
        },
      },
      {
        layer: {
          rule: "list",
          parents: ["scene"],
          branches: ["mesh"],
          fields: {
            label: {type: "str", minLength: 1, maxLength: 40},
            opacity: {type: "numb", minimum: 0, maximum: 1, multipleOf: 0.25},
          },
        },
      },
      {
        mesh: {
          rule: "req",
          parents: ["layer"],
          fields: {
            position: "vec3",
            tags: {type: "ary-str", uniqueItems: true, enum: ["hero", "static", "fx"], required: false},
            weights: {type: "obj-num", required: false},
            token: {type: "base64url", required: false},
            mode: {type: "enum-int", enum: [0, 1, 2]},
          },
        },
      },
    ]);

    const typed = api.typedRuneSet({
      $id: "https://schemas.runetree.dev/rtj/v1/rune-set-schema.json",
      rtInfo: api.createInfoJD("typed_smoke"),
      version: 1,
      fields: [
        {id: 2, key: "name", type: "str", required: true},
      ],
      runes: [
        {id: 1, name: "item", fields: [2]},
      ],
    });
    assert(Object.isFrozen(typed), "typedRuneSet should return a frozen RuneSetJD");
    assertEqual(typed.runes.length, 1, "typedRuneSet rune count");
  });

  runCheck("create-tree-and-domain-fields", () => {
    const schemaDoc = api.tryParseSchemaDocument(JSON.stringify({
      $id: "https://schemas.runetree.dev/rtj/v1/runetree-schema.json",
      rtInfo: api.createInfoJD("smoke-scene.rtj"),
      runeSet: editorRunes.toRTJ(),
      data: [],
    }));
    assert(schemaDoc.ok, `tryParseSchemaDocument failed: ${schemaDoc.ok ? "" : schemaDoc.error.message}`);

    const runesByName = new Map(schemaDoc.value.document.runeSet.runes.map((r) => [r.name, r.id]));
    const inst = api.tryInstantiateDataDocument(schemaDoc.value, [
      {
        rune: runesByName.get("scene"),
        stave: "mainScene",
        title: "Demo Scene",
        createdOn: "2024-02-29",
        sceneId: "11111111-1111-4111-8111-111111111111",
        branches: [
          {
            rune: runesByName.get("layer"),
            stave: "fgLayer",
            label: "Foreground",
            opacity: 0.75,
            branches: [
              {
                rune: runesByName.get("mesh"),
                stave: "rtIdx0",
                position: [1, 2.5, -3],
                tags: ["hero", "fx"],
                weights: {lod0: 1, lod1: 0.5},
                token: "AQID",
                mode: 1,
              },
            ],
          },
        ],
      },
    ]);
    assert(inst.ok, `tryInstantiateDataDocument failed: ${inst.ok ? "" : inst.error.message}`);
    tree = inst.value;

    const mesh = tree.getBranch("/mainScene/fgLayer/0");
    assert(mesh.ok, "Should resolve indexed child by numeric segment");
    assertEqual(mesh.value.stave, "rtIdx0", "Indexed child stave");
    assertDeepEqual(mesh.value.getKey("position").unwrap(), [1, 2.5, -3], "vec3 field");
  });

  runCheck("live-validation-and-rollback-invariants", () => {
    const before = JSON.stringify(tree.toRTJ());

    // 1. Illegal root placement
    const badRoot = tree.addData("/", {
      rune: "mesh",
      stave: "orphanMesh",
      position: [0, 0, 0],
      mode: 0,
    });
    assert(!badRoot.ok, "Mesh at root must fail");
    assertEqual(badRoot.error.code, "data_structure", "Bad root error code");

    // 2. Invalid calendar leap day
    const scene = tree.getBranch("/mainScene").unwrap();
    const badDate = scene.setKey("createdOn", "2025-02-29");
    assert(!badDate.ok, "Non-leap-year Feb 29 must fail");

    // 3. Invalid vec3 width & out-of-range multipleOf
    const mesh = tree.getBranch("/mainScene/fgLayer/0").unwrap();
    const badVec = mesh.setKey("position", [1, 2]);
    assert(!badVec.ok, "2-element array must fail vec3");

    const badTags = mesh.setKey("tags", ["hero", "hero"]);
    assert(!badTags.ok, "Duplicate tags must fail uniqueItems");

    // 4. Prototype key in record field
    const protoObj = Object.create(null);
    protoObj["__proto__"] = 1;
    const badProto = mesh.setKey("weights", protoObj);
    assert(!badProto.ok, "__proto__ key must be rejected");

    // 5. Deleting last required child (minCount: 1) must fail
    const delLast = tree.deleteBranch("/mainScene/fgLayer/0");
    assert(!delLast.ok, "Deleting only required mesh in layer must fail");

    assertEqual(JSON.stringify(tree.toRTJ()), before, "Rejected edits must preserve state identically");
  });

  runCheck("transactional-manage-commit-and-rollback", () => {
    const committed = tree.manage((draft) => {
      draft.addData("/mainScene/fgLayer", {
        rune: "mesh",
        stave: "rtIdx1",
        position: [4, 5, 6],
        mode: 2,
      });
      draft.set("/mainScene/fgLayer", "opacity", 0.5);
    });
    assert(committed.ok, `manage commit failed: ${committed.ok ? "" : committed.error.message}`);
    assertEqual(tree.getBranch("/mainScene/fgLayer/1").ok, true, "Added mesh should exist after commit");
    assertEqual(tree.getBranch("/mainScene/fgLayer").unwrap().getKey("opacity").unwrap(), 0.5, "Opacity updated");

    const snapshotBeforeRollback = JSON.stringify(tree.toRTJ());
    const rolledBack = tree.manage((draft) => {
      draft.set("/mainScene/fgLayer", "opacity", 1);
      // Invalid multipleOf (0.3 is not a multiple of 0.25) throws inside draft
      draft.set("/mainScene/fgLayer", "opacity", 0.3);
    });
    assert(!rolledBack.ok, "manage with invalid step must fail");
    assertEqual(
      JSON.stringify(tree.toRTJ()),
      snapshotBeforeRollback,
      "Failed manage() draft must roll back earlier edits",
    );
  });

  runCheck("portable-rtj-utf8-roundtrip-with-expect", () => {
    const rtjJson = JSON.stringify(tree.toRTJ());
    savedBytes = new TextEncoder().encode(rtjJson);

    const loaded = api.tryParsePortableRuneTree(savedBytes, {
      expect: editorRunes.toRTJ(),
    });
    assert(loaded.ok, `tryParsePortableRuneTree failed: ${loaded.ok ? "" : loaded.error.message}`);
    assertDeepEqual(loaded.value.toRTJ().data, tree.toRTJ().data, "Round-trip data equality");
    assertEqual(
      loaded.value.getBranch("/mainScene/fgLayer/1").unwrap().getKey("mode").unwrap(),
      2,
      "Reopened record field",
    );
  });

  runCheck("expect-mismatch-and-version-policy", () => {
    const evolvedRunes = api.defineRuneSet("editorRunes", [
      {
        scene: {
          rule: "req_single",
          branches: ["layer"],
          fields: {
            title: {type: "str", minLength: 1, maxLength: 64},
            createdOn: "date",
            sceneId: "uuid",
            author: {type: "str", required: false},
          },
        },
      },
      {
        layer: {
          rule: "list",
          parents: ["scene"],
          branches: ["mesh"],
          fields: {
            label: {type: "str", minLength: 1, maxLength: 40},
            opacity: {type: "numb", minimum: 0, maximum: 1, multipleOf: 0.25},
          },
        },
      },
      {
        mesh: {
          rule: "req",
          parents: ["layer"],
          fields: {
            position: "vec3",
            tags: {type: "ary-str", uniqueItems: true, enum: ["hero", "static", "fx"], required: false},
            weights: {type: "obj-num", required: false},
            token: {type: "base64url", required: false},
            mode: {type: "enum-int", enum: [0, 1, 2]},
          },
        },
      },
    ]);

    const mismatch = api.tryParsePortableRuneTree(savedBytes, {expect: evolvedRunes.toRTJ()});
    assert(!mismatch.ok, "Mismatched RuneSet must fail under expectMode exact");
    assertEqual(mismatch.error.code, "runeset_mismatch", "Mismatch error code");
    assert(Array.isArray(mismatch.error.context?.path), "Mismatch should expose context.path");

    const v2Expected = {...editorRunes.toRTJ(), version: 2};
    const versionFail = api.tryParsePortableRuneTree(savedBytes, {
      expect: v2Expected,
      versionPolicy: "exact",
    });
    assert(!versionFail.ok, "Mismatched RuneSet version must fail under exact versionPolicy");
  });

  runCheck("untrusted-input-security-guards", () => {
    // 1. Duplicate JSON member
    const dup = api.tryParsePortableRuneTree('{"data": [], "data": []}');
    assert(!dup.ok, "Duplicate JSON key must fail");
    assertEqual(dup.error.code, "json_conversion", "Duplicate key error code");

    // 2. Malformed UTF-8 bytes
    const badUtf8 = api.tryParsePortableRuneTree(new Uint8Array([0xff, 0xfe, 0x00]));
    assert(!badUtf8.ok, "Malformed UTF-8 must fail");
    assertEqual(badUtf8.error.code, "invalid_jd", "Malformed UTF-8 error code");

    // 3. Raw byte budget pre-parse rejection
    const tooBig = api.tryParsePortableRuneTree(savedBytes, {maxBytes: 64});
    assert(!tooBig.ok, "Payload exceeding maxBytes must fail");
    assertEqual(tooBig.error.code, "processing_limit", "maxBytes error code");
  });

  runCheck("schema-only-document-roundtrip", () => {
    const extracted = api.tryExtractSchemaDocument(tree.toRTJ());
    assert(extracted.ok, `tryExtractSchemaDocument failed: ${extracted.ok ? "" : extracted.error.message}`);

    const exported = api.exportSchemaDocument(extracted.value);
    assert(Array.isArray(exported.data) && exported.data.length === 0, "Schema-only export must have empty data");

    const parsedSchema = api.tryParseSchemaDocument(JSON.stringify(exported));
    assert(parsedSchema.ok, "Schema-only RTJ must parse via tryParseSchemaDocument");

    const rejectedPopulated = api.tryParseSchemaDocument(savedBytes);
    assert(!rejectedPopulated.ok, "Populated RTJ must be rejected by tryParseSchemaDocument");
    assertEqual(rejectedPopulated.error.code, "data_structure", "Populated schema-only error code");
  });

  const passed = checks.filter((c) => c.ok).length;
  const failed = checks.length - passed;
  return {
    target: targetLabel,
    version: api.VERSION ?? "unknown",
    ok: failed === 0,
    passed,
    failed,
    total: checks.length,
    checks,
  };
}
