# Contributing to RuneTree

Thank you for your interest in RuneTree. Please read this page before opening an issue or pull request. It explains what the project will and will not take on, so neither of us spends time on a change that cannot be accepted.

## Project goals and scope

RuneTree is deliberately small and fixed. Its goal is that a v1 `.rtj` file saved today stays predictable, bounded and readable, without schema churn. The core keeps the v1 `.rtj` format, the 26 built-in field types and the 8 structural presets stable, has zero runtime dependencies, and focuses on correctness and safe loading of untrusted files.

**Out of scope.** These proposals will be closed without discussion:

- changes to the v1 `.rtj` format, unless they fix a bug, defect or security problem;
- new field types or new constraint keywords (including a regular-expression `pattern`, which is excluded by design);
- anything listed under [Deliberate exclusions](docs/guides/overview.md#deliberate-exclusions), such as stored `null` values, referential integrity for application references, positional union/tuple rules, live RuneSet replacement or automatic schema conversion.

RuneTree is licensed under Apache-2.0, so you are welcome to fork it and change any of this in your own project. A fork is not RuneTree's v1 format, and the project's contract has been frozen for stability, so acceptance of alternate forks, changes, or modifications is unlikely.

## What is welcome

- **Bug reports** with a minimal reproduction: the `runetree` version, runtime, the API call and options, the input, and what you expected from the documentation.
- **Documentation fixes:** anything that is wrong, unclear or out of date.
- **Fixes** for behavior that contradicts the documentation, including performance problems on documented workloads.
- **Questions** about using the existing API.

For anything larger than a small fix, open an issue first and wait for agreement before writing code. Pull requests that arrive without a prior issue may be closed.

**Security problems:** do not open an issue. Follow [SECURITY.md](SECURITY.md).

## Development setup

- Node.js **22.13** or later (the CI workflow also runs Node 24).
- pnpm, at the version pinned in `package.json` (`packageManager`).

```sh
pnpm install --frozen-lockfile
```

Package installation uses the pinned pnpm version. Package scripts shown with `npm run` also run with `pnpm run`.

Tests import TypeScript from `src/` directly, so no build is needed to run them.

| Command | What it does |
| --- | --- |
| `pnpm run typecheck` | Type-checks the source. |
| `npx eslint .` | Lints. `pnpm run lint` also applies `--fix`. |
| `pnpm test` | Runs the Vitest suite. Qualification runs against the fixtures are excluded. |
| `npx vitest run test/<area>/<file>.test.mjs` | Runs one test file. |
| `pnpm run build` | Clean build: modules, declarations, schemas and the ESM and UMD bundles. |
| `pnpm run test:build` | Checks clean and stale builds and runs the Node smoke entries. |
| `pnpm run test:package` | Packs the package and checks it in an isolated consumer. |
| `pnpm run test:pack` | Checks lifecycle packing, offline installs, docs links and smoke entries. |
| `pnpm run errors:rules` | Regenerates `src/errors/error-rules.json` and `docs/reference/errors.md`. |

Qualification runs against the RTJ fixtures (bounded and matrix) are not part of normal development and are not run in CI.

## Pull request checklist

- One focused change per pull request, linked to its issue.
- A test for every behavior change. Changes to loading, limits or validation need a test with hostile input, not only valid input.
- Errors use `ruleError` with a rule ID. After adding or changing a rule, run `pnpm run errors:rules` and commit both generated files.
- Public API or documented behavior changes update the docs, and add an entry under `[Unreleased]` in [CHANGELOG.md](CHANGELOG.md).
- Typecheck, lint and tests pass.
- Text files use LF line endings, UTF-8 and a final newline (`.gitattributes` and `.editorconfig` enforce this).

## License of contributions

By submitting a contribution, you agree that it is licensed under the [Apache License 2.0](LICENSE), the same license as the project, as described in section 5 of the license.
