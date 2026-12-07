# Utility tests

Verified on 2026-09-29 with Node.js 24.16.0 and Vitest 5.0.2.

## Running the checks

```bash
npm test -- test/util/
npm run test:coverage
npm run test:node
npm run typecheck
```

Unit tests import TypeScript source directly; no build is required. Coverage is
written to `coverage/`, including `index.html` and `coverage-summary.json`.
`test:node` forces a fresh TypeScript build before exercising compiled ESM in
Node's native test runner. Type checking is separate from Vitest transformation.

## Suite responsibilities

| Suite | Cases | Scope |
| --- | ---: | --- |
| `func.std.test.mjs` | — | Key/index lookup, data updates, UUIDs, validator names, and freezing |
| `immutables.test.mjs` | — | Metadata factories, entity/item/data copies, falsy values, and reference independence |
| `verify.test.mjs` | 27 | Key validation, sequence/uniqueness checks, metadata reset, optional members, and JSON cloning |
| `regex.test.mjs` | 17 | All named expressions, valid/invalid input, length boundaries, and embedded multiline rejection |
| `std.test.mjs` | — | Native helpers (`jsonEqual`, `cloneJson`, `isPlainRecord`, `isObjectOrFunction`, `isEmptyValue`, `hasOwnKey`, `readKey`): edge cases and seeded comparisons with Node and platform primitives |

Tests use the shared fake clock; UUID generation also has a deterministic random-byte test.
`std.test.mjs` uses fixed seeds to reproduce failures across 4,500 generated values.
Type-only interfaces have no runtime behavior; private helpers are exercised
through public APIs.

## Coverage

These historical figures come from the September 29 full suite, not only the utility files. They have not been rerun for subsequent naming and UUID changes.

| Utility module | Lines | Branches | Functions |
| --- | ---: | ---: | ---: |
| `std-funcs.ts` | 100% | 98.43% | 100% |
| `immutables.ts` | 100% | 98.00% | 100% |
| `regex.ts` | 100% | 100% | 100% |
| `verify.ts` | 98.68% | 97.67% | 100% |

