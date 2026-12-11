---
title: npm releases and publishing policy
description: Published npm artifact provenance, dist-tag installation policy, published vs. development source guidance, and release verification checklist.
section: releases
keywords: [publishing, npm, release, dist-tags, beta, alpha, latest, sha256, integrity, install, save-exact]
---

# npm releases and publishing policy

## Unpublished beta candidate `0.9.5-beta.2`

The `0.9.5-beta.1` candidate was qualified for a bounded scope (Gate 6) but never published. `0.9.5-beta.2` carries its changes plus the `rtj-v1-2026-12-10` contract alignment.

Not yet published. After the manual publication (plan Phase 9), record here: publication time, source commit and `v0.9.5-beta.2` tag, archive SHA-256 and npm integrity, and the observed dist-tags (`latest` and `beta` on `0.9.5-beta.2`, `alpha` still on `0.9.4-alpha.1`).

After publication, install the exact release with:

```sh
npm install --save-exact runetree@0.9.5-beta.2
```

## Published initial alpha (history)

`runetree@0.9.4-alpha.1` was published to the public npm registry on **2026-12-07 at 20:51:37 UTC**. The initial publication used the manually downloaded, qualified tarball with npm account authentication. It was not an OIDC publication and does not claim GitHub Actions publishing provenance.

- Source commit: `3bd6c3964c8467dfd1b88a784b32b33e6b9f9aecf2368172b79738e5b61c64ee`.
- Release tag: `v0.9.4-alpha.1`.
- [Successful hosted qualification and publication preview](https://github.com/runetree/runetree-ts/actions/runs/47901100607).
- [Published npm package](https://www.npmjs.com/package/runetree/v/0.9.4-alpha.1).
- Archive SHA-256: `07c634973cbe11a18db0893dd2e2bffc30b71ef5e300c83069c0c0af83e30dea`.
- Archive integrity: `sha512-9ys3GIe9VrXa3MmbLKX36ppWmevckinbEKF9r9JNq8v09WA4g5hQfaTcYCrzR/hCnQYEePvk/CssqCQ2HPzD4A==`.

Independent registry verification downloaded the npm tarball and confirmed both hashes match the qualified artifact. At verification, **both `alpha` and `latest` pointed to `0.9.4-alpha.1`**. Consequently, an unversioned `npm install runetree` selected this alpha; the `latest` tag is not a stability guarantee. Dist-tags can change independently of immutable package versions. Prefer an explicit version when reproducing this release:

```sh
npm install --save-exact runetree@0.9.4-alpha.1
```

## The unpublished `0.9.4-alpha.2` candidate

The local `0.9.4-alpha.2` archive was [qualified for a recorded scope](qualification.md) but never published, and no Git or npm tag was created for it. Its changes are included in the unpublished `0.9.5-beta.2` candidate.

## Installation and dist-tag policy

There is no stable (1.0) release yet. **The planned policy is for `latest` to follow the beta** (decided 2026-12-09): when `0.9.5-beta.2` is published, both `beta` and `latest` are intended to point at it, while `alpha` stays on `0.9.4-alpha.1`. This tag change has not been performed; the last verified `latest` and `alpha` observations above refer to the initial alpha publication. `latest` is npm's default selection tag, not a stability certification, and `beta` and `alpha` are moving selection tags. Prefer `--save-exact`, commit your lockfile, and use `npm ci` to reproduce the locked dependency graph. Review [CHANGELOG.md](../../CHANGELOG.md) and saved-file compatibility before changing pinned versions.

`npm install runetree@beta` (or `@latest`) follows that tag at install time rather than immutable bytes. Use `npm view runetree dist-tags --json` to inspect current tags without modifying them. This document's tag observations are dated evidence, not a live registry status page.

Registry history also includes `0.0.0-stage` (recorded December 7, 2026), a staging placeholder—not a stable alternative to the beta and not used by any guide.

## Published package versus development source

Published archives are immutable; source corrections reach installed users only through a new release. Current development source is the unpublished `0.9.5-beta.2` candidate, with the [API changes since `0.9.4-alpha.1`](migration.md) and [structural-edit improvements](../reference/performance.md#unreleased-structural-edit-improvement).

## Checks for a future authorized release

1. Identify the candidate version, exact archive, and intended tag. Inspect current registry versions and tags (`npm view runetree dist-tags versions --json`). A prerelease must have an explicitly selected prerelease tag; `publishConfig` alone cannot move an existing tag.
2. Give the candidate a distinct version; move relevant changelog entries out of `Unreleased` into the matching version/date section. Verify tag links use `v<VERSION>`. Qualify the exact archive and document API/extension changes separately from RTJ contract changes.
3. Only after separate publication authorization, publish the identified archive with its channel tag (`--tag beta` for a beta) and, for a beta, point `latest` at it (`npm dist-tag add runetree@<VERSION> latest`). The `release.yml` workflow can do both, but releases are currently published by hand: download the qualified workflow artifact, check it with `scripts/verify-release-download.ps1`, then run `npm publish package.tgz --tag beta` and `npm dist-tag add runetree@<VERSION> latest` with your npm account. Do not repoint `latest` to `0.0.0-stage` or label a prerelease stable.
4. Re-read registry versions, dist-tags, and published integrity to confirm intended selection and archive bytes, and record the result. `RELEASE_VERSION=<VERSION> node scripts/verify-npm-release.mjs --dist-tags alpha=0.9.4-alpha.1` checks the tags.

[Qualification](qualification.md) · [Migration notes](migration.md) · [Supported runtimes](runtime-support.md) · [Documentation index](../README.md).
