# Fictional sample data conventions

These conventions come from the November 1, 2026 content pass over RuneTree's fictional sample documents (49 strict JSON documents at the time). Most of those documents, including several named below, are not distributed in this repository. This `examples/` directory contains `appSettingsPreset.rtj`, `appSettingsPreset.schema.rtj`, `indexedReadingQueue.rtj`, `projectWorkspace.rtj`, `runeStructures.rtj`, `sceneEditorSample.rtj` and `taskRunes.rtj`; all of them follow the frozen RTJ v1 contract (`rtj-v1-2026-12-12`) and the conventions below.

## Feature index and availability

| Fixture | Features to inspect | Included in the npm package |
| --- | --- | --- |
| [projectWorkspace.rtj](projectWorkspace.rtj) | Nested workspace records, placement and typed fields | Yes |
| [indexedReadingQueue.rtj](indexedReadingQueue.rtj) | Ordered children and concrete `rtIdx` staves | Yes |
| [runeStructures.rtj](runeStructures.rtj) | All eight count/child-key combinations | Yes |
| [appSettingsPreset.rtj](appSettingsPreset.rtj) | Application settings document | Repository only |
| [taskRunes.rtj](taskRunes.rtj) | Schema-only document used by the README quickstart | Repository only |
| [appSettingsPreset.schema.rtj](appSettingsPreset.schema.rtj) | Schema-only counterpart with empty data | Repository only |
| [sceneEditorSample.rtj](sceneEditorSample.rtj) | Scene-oriented typed records | Repository only |

This index itself is repository-only in the initial published package. The [documentation index](../docs/README.md) links directly to the three packaged fixtures. The [workspace tutorial](../docs/guides/workspace-tutorial.md) uses a smaller schema so the first run is self-contained.

## Names, keys and IDs

Existing record `stave` values are retained. Display values describe the keyed record: animal names match `maple`/`cedar`, a `field_guide` has a field-guide title, recipes name their dishes, and spacecraft and vessels have fictional display names. Business IDs use explicit domain prefixes such as `ORDER`, `STATION`, `PATIENT` and `ASSET`. The same student keeps the same student ID across courses. The clinical records reuse a fictional patient identity across that patient's records.

These are invented examples. Identifiers with familiar formats, including ISBN-13 values with valid check digits, do not assert actual registration or ownership. Certificate records illustrate metadata rather than usable cryptographic credentials. No asset files, live services or external integrations are supplied by these documents.

## References and relationships

The content pass assigns references and target IDs together within each owning root:

| Example | Reference convention |
| --- | --- |
| `waterUtilitySystem` | Pipe `sourceId`/`destinationId` identify reservoir business IDs. |
| `railwayNetwork` | Connection `from`/`to` identify station business IDs. |
| `gameSceneGraph` | Edge `from`/`to` identify scene-node business IDs. |
| `electricalCircuit` | Connection endpoints contain `componentId` and terminal names. Component IDs resolve to component records. |
| `miningOperation` | Equipment assignment `areaId` resolves to an extraction-area ID. Equipment IDs represent external equipment. |
| `softwareDependencyGraph` | Dependency endpoints retain sibling-local package keys; version constraints match the referenced package versions. The graph is illustrative, not an audited dependency manifest for the named registry packages. |

Other external identities, such as bidders, guests, robots, assets and business accounts, do not require their own target records in these documents. Domain reference integrity belongs to the consuming application; core does not update these fields automatically when records are renamed or moved.

## Coherent field values

Named objects replace `sample_1` members: positions use coordinate components; weather uses latitude/longitude, wind speed and direction; patient records use named vital measurements; addresses contain streets, cities and postal details. Units are explicit in field/member names. Numeric parcel dimensions use `lengthCm`, `widthCm` and `heightCm` members.

Temperatures, ages, weights, calendar dates, voltages, capacities, scores, prices and durations use plausible illustrative ranges. Payments sum to the associated order's line-item total, portfolio targets sum to 100%, seat numbers are distinct within table capacity, reservoir/humidity percentages stay within 0–100, and grades do not exceed their maximum. Hotel check-out dates follow check-in dates; certificate expiry follows its start date. Translation source/target language codes match the English/French, English/German and English/Spanish phrase and glossary pairs.

Eight main-ingredient records were added to the recipe example using its existing ingredient Entity and Item definitions. Recipes keep their original keys and pantry ingredients, and now include vegetables, pasta, squash or tomatoes as appropriate. Instructions are consecutively numbered and describe the corresponding dish. No Item or Entity definitions, document metadata or pre-existing keys were changed by this pass. Apart from those eight additions, record order and topology are preserved.

## Verification

Historical verification before the structural-property update: the corpus passed 1,068 tests across six files. That result does not qualify the current files; no qualification run was made for this update. The editing harness still exercises loading, navigation, edits, structural operations, rejection and export/reload. The new sample-data checks (now `public-schemas/test/example-content.test.mjs`, moved from conformance-rtj) add 12 cases covering placeholder absence, reference targets, totals/percentages, seat/score bounds, dates/measurements, recipe ingredients/order and ISBN check digits. Every example also passes the document JSON Schema.

When extending the fixtures, keep keys and display values aligned, assign references alongside their targets, and update the consistency checks for any new cross-record rules.

## Rune structural examples

| Common name | minCount | maxCount | childKeys |
|---|---|---|---|
| Rune | 0 | 0 | named |
| Required Rune | 1 | 0 | named |
| Single Rune | 0 | 1 | named |
| Required Single Rune | 1 | 1 | named |
| List Rune | 0 | 0 | indexed |
| Required List Rune | 1 | 0 | indexed |
| Single List Rune | 0 | 1 | indexed |
| Required Single List Rune | 1 | 1 | indexed |

See [Runes and structural rules](../docs/runesets/runes.md) for scope, defaults, schema identities, and nested lists. [runeStructures.rtj](runeStructures.rtj) contains all eight common names as property combinations; no common-name field is serialized. The default is Rune. Single limits instances per parent, and List controls children inside each instance. Required list containers may be empty unless their child Rune is required.
