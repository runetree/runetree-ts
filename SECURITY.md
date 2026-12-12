# Security policy

RuneTree is built to load untrusted `.rtj` uploads safely. If you find a way around that protection, please report it privately so it can be fixed before details are public.

## Supported versions

RuneTree is in beta (`0.9.6`). Security fixes are made only for the latest published release of `runetree` (the `beta` and `latest` npm dist-tags); earlier releases, including `0.9.4-alpha.1` and the `0.9.5` betas, are no longer supported. Upgrade to that version before reporting, and say which version you tested.

## Reporting a vulnerability

Do not open a public issue, pull request or discussion for a suspected vulnerability.

- **Preferred:** use **Report a vulnerability** on the repository's Security tab (GitHub private vulnerability reporting), when it is available.
- **Otherwise:** email **carver@runetree.dev** with "RuneTree security" in the subject.

Please include:

- the `runetree` version, runtime and platform;
- the API you called and the options you passed (`maxBytes`, `limits`, `expect`, `expectMode`, `versionPolicy`);
- a minimal input or script that reproduces the problem;
- what you expected the documentation to guarantee, and what happened instead.

## Response

This is a single-maintainer project. Targets, not guarantees:

- acknowledgement within **7 days**;
- an initial assessment within **14 days**;
- a fix or mitigation plan agreed with you before any public disclosure.

Fixes are published as a GitHub Security Advisory and listed under **Security** in [CHANGELOG.md](CHANGELOG.md). Reporters are credited unless they ask not to be.

## Scope

In scope are failures of the guarantees in [RTJ file format](docs/trees/rtj-format.md#how-a-file-is-checked), [Limits](docs/reference/limits.md) and [Compatibility](docs/reference/compatibility.md), for example:

- input that gets past `maxBytes` or the processing budgets, or exhausts memory or CPU before they apply;
- duplicate JSON members, malformed UTF-8 or unpaired surrogates that are accepted;
- prototype pollution or reserved-key handling that can be bypassed (`__proto__`, `constructor`, `prototype`);
- regular-expression denial of service (ReDoS) in RuneTree's own patterns;
- an uploaded RuneSet that weakens or replaces the application's rules when `expect` is supplied;
- a rejected edit or failed transaction that still changes the live document;
- a crafted file that loads but violates its own RuneSet (types, constraints, placement or counts).

Out of scope:

- responsibilities the documentation assigns to the application: transport and decompression limits, request timeouts, concurrency, authorization, business rules and safe rendering of stored values;
- slow but bounded processing within the documented limits and budgets;
- reports that require application code to pass untrusted options or to call `JSON.parse` on untrusted text before RuneTree sees it;
- vulnerabilities in other projects, including forks and libraries built on RuneTree.
