# Core tests

These Vitest suites import TypeScript source. Select the files affected by a change instead of running broad suites by default.

Coverage areas include fixed built-in types, ordinary-data boundaries, numeric and Unicode string semantics, identifiers/languages, RuneSet limits, processing policy, constraints, graph rules and mutation capabilities. Public identifier and language checks remain supported and retain their regression coverage.

Representation-schema tests and runtime semantic tests cover different contracts. Immutable reuse and caller-owned resolved views have their own focused cases. Test counts and coverage percentages must identify their exact run; no historical totals are presented as current measurements here. Fixture qualification require a separate explicit request.
