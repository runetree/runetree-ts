# npm releases

## Published initial alpha

`runetree@0.9.4-alpha.1` was published to the public npm registry on **2026-12-07 at 20:51:37 UTC**. The initial publication used the manually downloaded, qualified tarball with npm account authentication. It was not an OIDC publication and does not claim GitHub Actions publishing provenance.

- Source commit: `3bd6c3964c8467dfd1b88a784b32b33e6b9f9aecf2368172b79738e5b61c64ee`.
- Release tag: `v0.9.4-alpha.1`.
- [Successful hosted qualification and publication preview](https://github.com/runetree/runetree-ts/actions/runs/47901100607).
- [Published npm package](https://www.npmjs.com/package/runetree/v/0.9.4-alpha.1).
- Archive SHA-256: `07c634973cbe11a18db0893dd2e2bffc30b71ef5e300c83069c0c0af83e30dea`.
- Archive integrity: `sha512-9ys3GIe9VrXa3MmbLKX36ppWmevckinbEKF9r9JNq8v09WA4g5hQfaTcYCrzR/hCnQYEePvk/CssqCQ2HPzD4A==`.

Independent registry verification downloaded the npm tarball and confirmed both hashes match the qualified artifact. At verification, **both `alpha` and `latest` pointed to `0.9.4-alpha.1`**. Consequently, an unversioned `npm install runetree` currently selects this alpha; the `latest` tag is not a stability guarantee. Dist-tags can change independently of immutable package versions. Prefer an explicit version when reproducing this release:
