# Publishing the initial npm alpha

The package is `runetree@0.9.4-alpha.1`, published publicly with the `alpha` dist-tag. RTJ v1 is a separate frozen file contract; releasing this package does not rewrite its resources or its historical assessment. A new qualification identifies the final release archive and commit.

## Qualification and release workflows

`Library` (`.github/workflows/library.yml`) is manual-only and reusable by `npm alpha release` (`release.yml`). It checks generated error rules/docs, types, non-corpus tests, staged package qualification, and clean/stale lifecycle packing on Linux and Windows. Runtime jobs exercise the exact Linux archive on Linux Node 22.13.0, Linux Node 24, and Windows Node 24. The evidence gate requires matching package, digest, and source-commit identities. Neither workflow runs corpus suites. A workflow definition is not evidence of a passing hosted run.

`npm alpha release` accepts an exact alpha version and a `publish` boolean, defaulting to false. It first runs the complete qualification workflow. On `main` in `runetree/runetree-ts`, the release job downloads that run's `library-package-ubuntu-latest` and `runtime-support` artifacts, verifies the archive's SHA-256/SHA-512, embedded manifest and runtime evidence, then runs `npm publish --dry-run` against the tarball. It requires a public repository. With `publish` true, it publishes those same bytes using npm trusted publishing and provenance. There are no push/tag/release-event publishing triggers, no automatic Git tags, and no rebuild in the publication job.

Before dispatch, create the `npm` GitHub environment in repository settings. It can have required reviewers and a branch restriction to `main`; configure those protections in GitHub settings. Environment creation alone does not establish approval protection. Publication uses Node 24 and npm 11.21.0, independently of the library's minimum supported Node version.

## First package creation

1. Make the source repository public and confirm the intended release commit is on `main`.
2. Run **npm alpha release** on `main` with version `0.9.4-alpha.1` and **publish unchecked**. Require every qualification and preview job to pass. Download and retain that run's package and runtime-evidence artifacts.
3. If `runetree` does not yet exist under your npm ownership, bootstrap it using your npm account with 2FA. Check `npm whoami`, package-name availability, and the downloaded `package.tgz` against its `identity.json` before publication. From a directory containing that qualified tarball, publish it explicitly:

   ```sh
   npm publish ./package.tgz --ignore-scripts --tag alpha --access public --registry https://registry.npmjs.org/
   ```

   This is an actual public publication, not a reservation or dry run. Local bootstrap publishing does not get GitHub Actions OIDC provenance. Do not publish a dummy `0.9.4-alpha.1`: an npm name/version cannot be reused. The existing package.json already defines the package; do not run npm init again.
4. Verify `npm view runetree@0.9.4-alpha.1 version dist.integrity` matches the qualified identity, inspect `npm dist-tag ls runetree`, and install `runetree@0.9.4-alpha.1` in a fresh consumer. The explicit version or `runetree@alpha` selects this prerelease; do not assume it is `latest`.
5. Create the corresponding Git release tag only after deciding which exact commit is the release. Tag creation is a separate authorized action.

## Trusted publishing after bootstrap

In the npm package settings, add a GitHub Actions trusted publisher with owner `runetree`, repository `runetree-ts`, workflow filename `release.yml`, and environment `npm`. Permit direct `npm publish` for this workflow; configurations limited to staged publishing will not authorize it. The repository metadata must match the publishing repo. No npm write token is required in GitHub secrets. Configure the publisher when ready to complete its first successful publish within npm's two-day validation window.

For a subsequent alpha, update the package/runtime version consistently, qualify the new commit, and manually dispatch the release workflow with that version and `publish` selected. Do not rerun publication of an existing version. Keep the default `alpha` dist-tag until a deliberate stable-release policy replaces it. Restrict token-based publishing in npm settings after trusted publishing is working.

See [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) and [unscoped package publishing](https://docs.npmjs.com/creating-and-publishing-unscoped-public-packages/). Hosted success, npm account ownership/2FA, environment protections, and registry installation checks must be confirmed externally; local checks cannot establish them.
