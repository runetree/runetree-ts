---
title: Installation and package versions
description: Exact-version installation, npm dist-tags, and the boundary between published packages and current source.
section: releases
keywords: [npm, dist-tags, beta, latest, install, save-exact]
---

# Installation and package versions

## Installation and dist-tag policy

**`0.9.6` is the first supported beta.** Install matching exact versions of core and utilities:

```sh
npm install --save-exact runetree@0.9.6 runetree-utils@0.9.6
```

Only install utilities if your application needs its helpers. It declares core as a `^0.9.6` peer dependency; using the same exact version for both packages keeps the documented baseline reproducible. Retain your lockfile and use your package manager's frozen-lockfile installation mode (`npm ci` for npm).

The **`beta`** tag selects the beta channel, and **`latest` follows it**. Beta releases use plain version numbers: the beta status is expressed by the tag and the 0.x major version. `latest` is npm's default selection tag, not a stability certification.

Installing `runetree@beta` or `runetree@latest` follows that tag at installation time. For reproducible results, use the exact version above. Inspect tags without changing them:

```sh
npm view runetree dist-tags --json
npm view runetree-utils dist-tags --json
```

Earlier package versions and contract revisions are unsupported. The supported file contract is frozen **RTJ v1 `rtj-v1-2026-12-12`**. No changes to the current core API or contract are planned until further notice.

## Published package versus development source

Published archives are immutable. A source correction does not change an installed `0.9.6` archive; distributing corrected code requires a separately identified release. See the [evidence index](../reference/evidence.md) for exact package identities and the scope of recorded checks.

[Qualification and evidence](qualification.md) · [Supported runtimes](../reference/runtimes.md) · [Documentation index](../README.md).
