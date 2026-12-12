---
title: npm releases and publishing policy
description: Published npm artifact provenance, dist-tag installation policy, published vs. development source guidance, and release verification checklist.
section: releases
keywords: [publishing, npm, release, dist-tags, beta, alpha, latest, sha256, integrity, install, save-exact]
---

# npm releases and publishing policy

## Published beta `0.9.5-beta.3`

`runetree@0.9.5-beta.3` was published to the public npm registry on **2026-12-11 at 22:28:32 UTC**, by hand with the package owner's npm account. It was not an OIDC publication and does not claim GitHub Actions publishing provenance.

- Source commit: `ee43e65c882205d5289b521a9b2d8ae4621118474aa43e615b572a399a80ed88`.
- Release tag: `v0.9.5-beta.3`.
- [Published npm package](https://www.npmjs.com/package/runetree/v/0.9.5-beta.3).
- Archive SHA-256: `559ee440d1159aaae2478ff3f510b297accb7443bb0bcfd824ab6586fd1dec94`.
- Archive integrity: `sha512-kDmcnRk1yarVbS4VtKV+l8lT5TRMU8OqDQXADJbX7GVLYxU6/PIywe1mJQix4LqAv7VAHD/yuefoOKAZrv0U1A==` (shasum `477c2bd67dbf1590d0e8d0b737c9c09ef618426b`).

Registry check on 2026-12-12: the downloaded tarball matches the integrity above; dist-tags **`beta` and `latest` → `0.9.5-beta.3`, `alpha` → `0.9.4-alpha.1`**. The packaged README for this version still names `0.9.5-beta.2` as the current release; published archives are immutable, so the correction reaches the npm page with the next release.

## Published beta `0.9.5-beta.2` (history)

`runetree@0.9.5-beta.2` was published to the public npm registry on **2026-12-11 at 03:02:02 UTC**, by hand with the package owner's npm account. The published file is the locally built archive that the RTJ v1 freeze assessed; it was not an OIDC publication and does not claim GitHub Actions publishing provenance. The `0.9.5-beta.1` candidate was qualified for a bounded scope (Gate 6) but never published; `0.9.5-beta.2` carries its changes plus the RTJ v1 contract alignment.

- Source commit: `1e5be45b4ee7a62ce94877049b35110b7ef706ad9bb9bfbd5a98f8f8047a6871`.
- Release tag: `v0.9.5-beta.2`.
- [Published npm package](https://www.npmjs.com/package/runetree/v/0.9.5-beta.2).
- Archive SHA-256: `f92014088fc4b419a2465ee11b8d7ad815849a7bbb915fb7cfa3a2e68c062f25`.
- Archive integrity: `sha512-CT0kOy2svgviWpFcZrRBf5MoVey0prJPTY5GtfmtUgHXb5ppTICDcm3YzSDZ+bsWI/5q5Jai8xBn9noPAL/n+Q==` (shasum `0d64ae5b4e9c5cd748cbd00eb4f49926d63cff8b`).
- RTJ v1 freeze: the public-schemas freeze record (`rtj/v1/freeze.json`, revision `rtj-v1-2026-12-12`) names this archive as the assessed artifact. Its evidence is `evidence/qualification/freeze-rtj-v1-2026-12-12/` and `evidence/qualification/freeze-rtj-v1-2026-12-12-bounded-win32.json`: 425/425 neutral checks within a 585/585 bounded run on win32-x64, Node.js v24.16.0.

Independent registry verification on 2026-12-11 downloaded the npm tarball; its SHA-256 and integrity match the archive above. Observed dist-tags: **`beta` and `latest` → `0.9.5-beta.2`, `alpha` → `0.9.4-alpha.1`**.

The packaged README for this version still describes RTJ v1 as editable alpha `rtj-v1-2026-12-10` in one paragraph and its CHANGELOG entry still calls it a candidate; both were written before the freeze and are corrected in the repository. Published archives are immutable, so the correction reaches the npm page with the next release.

Install the exact release with:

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

The local `0.9.4-alpha.2` archive was [qualified for a recorded scope](qualification.md) but never published, and no Git or npm tag was created for it. Its changes shipped in `0.9.5-beta.2`.

## Installation and dist-tag policy

There is no stable (1.0) release yet. While the API is in beta, every release is published under the **`beta`** dist-tag and **`latest` follows it** (decided 2026-12-09); `alpha` stays on `0.9.4-alpha.1`. From `0.9.6`, beta releases use plain version numbers (`0.9.6`, not `0.9.6-beta.1`): the beta status is the `beta` tag and the 0.x major version. `latest` is npm's default selection tag, not a stability certification, and `beta` and `alpha` are moving selection tags. Each release section above records the dist-tags observed when it was verified. `runetree` and `runetree-utils` release in lockstep under the same version, and `runetree-utils` declares `runetree` as a `^<version>` peer dependency. Prefer `--save-exact`, commit your lockfile, and use `npm ci` to reproduce the locked dependency graph. Review [CHANGELOG.md](../../CHANGELOG.md) and saved-file compatibility before changing pinned versions.

`npm install runetree@beta` (or `@latest`) follows that tag at install time rather than immutable bytes. Use `npm view runetree dist-tags --json` to inspect current tags without modifying them. This document's tag observations are dated evidence, not a live registry status page.

Registry history also includes `0.0.0-stage` (recorded December 7, 2026), a staging placeholder—not a stable alternative to the beta and not used by any guide.

## Published package versus development source

Published archives are immutable; source corrections reach installed users only through a new release. The current release is `0.9.5-beta.3`; see [Migration notes](migration.md) for the changes in each release and [structural-edit improvements](../reference/performance.md#structural-edit-improvements).

## Checks for a future authorized release

1. Identify the candidate version, exact archive, and intended tag. Inspect current registry versions and tags (`npm view runetree dist-tags versions --json`). Every release names its dist-tag explicitly (`beta` while the API is in beta); `publishConfig` alone cannot move an existing tag. Release `runetree` first: `runetree-utils` moves to the same version only after it, because its version script records the published core archive.
2. Give the candidate a distinct version; move relevant changelog entries out of `Unreleased` into the matching version/date section. Verify tag links use `v<VERSION>`. `npm run version:set -- <VERSION> --changelog [YYYY-MM-DD]` does this: it sets `package.json` `version`, `VERSION` in `src/core/statics.ts` and the `version` input's default in `.github/workflows/release.yml`, moves the `Unreleased` entries under the dated heading and updates the compare links (`--dry-run` shows the result without writing). It does not touch documentation that names the published version; update that only after publication. Pack the archive from a fresh clone (`git clone`), not a working tree: on Windows, working-tree files can carry CRLF line endings that git stores as LF, and `npm pack` packs the bytes on disk, so an archive packed in place differs from a CI build of the same commit. Qualify the exact archive and document API/extension changes separately from RTJ contract changes.
3. Only after separate publication authorization, publish the identified archive with its channel tag (`--tag beta` for a beta) and, for a beta, point `latest` at it (`npm dist-tag add runetree@<VERSION> latest`). The `release.yml` workflow can do both (its `channel` input selects the tag), but releases are currently published by hand: download the qualified workflow artifact, check it with `scripts/verify-release-download.ps1`, then run `npm publish package.tgz --tag beta` and `npm dist-tag add runetree@<VERSION> latest` with your npm account. Do not repoint `latest` to `0.0.0-stage`, and do not publish a release without the `beta` tag while the API is in beta.
4. Re-read registry versions, dist-tags, and published integrity to confirm intended selection and archive bytes, and record the result. `RELEASE_VERSION=<VERSION> RELEASE_CHANNEL=beta node scripts/verify-npm-release.mjs --dist-tags alpha=0.9.4-alpha.1` checks the tags; `RELEASE_CHANNEL` is required for a version without a prerelease suffix.

[Qualification](qualification.md) · [Migration notes](migration.md) · [Supported runtimes](runtime-support.md) · [Documentation index](../README.md).
