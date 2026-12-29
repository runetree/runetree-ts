---
title: multipleOf implementation equivalence
description: ECMAScript formatter reasoning and independent binary64 verification of the adopted Scale-to-Integer multipleOf policy.
section: reference
keywords: [multipleOf, binary64, rounding, constraints, equivalence]
---

# multipleOf implementation equivalence

The TypeScript evaluator implements the adopted RTJ Scale-to-Integer policy. This note explains its ECMAScript formatter shortcut and the independent verification behind retaining it. The normative procedure remains in [candidate.md](https://github.com/runetree/public-schemas/blob/main/spec/rtj/v1/candidate.md), under “Adopted cross-library multipleOf policy”; the [alignment record](https://github.com/runetree/public-schemas/blob/main/conformance/notes/multipleof-cross-library-alignment.md) and [policy addendum](https://github.com/runetree/public-schemas/blob/main/conformance/notes/runetree-multipleof-policy-addendum.md) record its provenance. Neither this note nor the tests changes that policy.

## Why the digit shortcut applies here

`fractionalDigits` returns zero for integers. Every finite binary64 value of magnitude at least 2^52 is already an integer, so the remaining fractional operands are below 2^52. Nonfinite values are rejected during evaluation, and divisors must be positive finite declarations.

ECMAScript Number string conversion uses fixed notation for magnitudes from 10^-6 up to, but excluding, 10^21. The remaining fractional operands at or above the contract's 10^-6 threshold therefore use fixed notation. Its shortest round-tripping decimal representation has the minimum fractional digit count required by the contract. A representation with fewer fractional places would supply a coarser decimal-grid point in the same binary64 rounding interval, contradicting shortestness. Insignificant leading zeros do not alter that minimality. At a decimal magnitude boundary, a round-tripping power of ten itself provides the shortest representation.

Below 10^-6, ECMAScript uses exponent notation and the contract explicitly assigns zero fractional digits. Above the formatter's upper fixed-notation boundary, the integer branch has already returned zero. Negative signs do not affect the fractional count. Thus the current exponent test implements the threshold rule for finite binary64 operands; it is not a general rule that all exponent spellings in arbitrary languages have zero digits. Raw exponent spelling and trailing zeros have already been discarded when JSON numbers decode to binary64.

This reasoning relies on ECMAScript's specified shortest Number conversion and thresholds. An implementation in another language must implement or establish equivalence to the normative procedure; substituting a generic native formatter is insufficient. The measured results below independently check decimal-grid minimality and complete evaluator verdicts on the identified runtime. They are not an exhaustive proof over every binary64 pair or a qualification of all ECMAScript engines.

## Independent test oracle

`test/fixtures/multipleof-binary64-oracle.mjs` implements the procedure with BigInt rationals and explicit rounding at the binary64 stages:

1. Decode each operand's sign, exponent and significand exactly.
2. Compute the midpoint interval between neighboring binary64 values. Midpoints are included only when ties-to-even selects the operand. Search successively finer decimal grids for the first integer coefficient in this interval. The digit oracle uses neither decimal formatting nor decimal parsing.
3. Form the scale and exact rational products, then explicitly round each to binary64 with nearest/ties-even behavior, including subnormal underflow and overflow. Exact arithmetic stops at each required binary64 rounding boundary; it does not replace the policy with exact-decimal divisibility.
4. Round the decoded products to integers using exact quotient/remainder arithmetic and halfway ties toward positive infinity. Enforce scaled safe-integer bounds and a nonzero divisor, then evaluate a BigInt integer remainder. The both-safe-integer fast path uses an exact integer remainder too.

The oracle has explicit controls for nearest/ties-even binary64 rounding, underflow/overflow, shortest decimal grids, and positive/negative halfway integer rounding. The production comparisons exercise constraint evaluation with portable loading, live-add atomicity, declaration-domain, and JSON spelling checks. No private production helper is exported for testing, and the production arithmetic is unchanged.

## Scope and result

Run `node node_modules/vitest/vitest.mjs run test/core/multipleof-equivalence.test.mjs` from the core checkout. This is a bounded synthetic suite, not a qualification run against the fixtures. It writes a report under ignored `tmp/` with runtime identity, evaluator source hash, coverage counters, and mismatches.

The December 9, 2026 run on Node 24.16.0 / V8 13.6.233.17-node.49, Windows x64 compared 137,312 evaluator pairs over 22,883 operand visits and checked 4,704 formatter/minimal-grid results, with zero mismatches. The pair comparisons included 258 cases with halfway scaled products. Both verdicts and all evaluator branches were exercised: safe integers, scaled remainder, zero scaled divisor, unsafe scaled operands, overflow and invalid nonfinite values.

Inputs cover every normal exponent stratum with selected mantissas and both signs, fixed neighbors around ±10^-6 and decimal/integer/safe-integer boundaries, subnormals, finite extremes, deterministic random bit patterns and long decimal values. They do not enumerate every significand or operand pair. This evidence concerns the current working-tree evaluator on this runtime; it does not assess another language, a packed artifact, browsers, other Node versions or the full RTJ contract. No qualification run, freeze or publication accompanies it.
