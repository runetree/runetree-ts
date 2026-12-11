// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Test-only implementation of the adopted procedure. Decimal grids, binary64 products,
// integer rounding and remainders use exact BigInt arithmetic, with explicit binary64
// rounding between stages. This is NOT an exact-decimal divisibility replacement.
const SIGN = 1n << 63n, FRACTION = (1n << 52n) - 1n, HIDDEN = 1n << 52n;
const MAX_SAFE = (1n << 53n) - 1n;
const digitCache = new Map();

export function bitsOf(value) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return view.getBigUint64(0);
}

export function fromBits(bits) {
  const view = new DataView(new ArrayBuffer(8));
  view.setBigUint64(0, bits);
  return view.getFloat64(0);
}

export function rational(value) {
  const bits = bitsOf(value), exponent = Number((bits >> 52n) & 2047n);
  if (exponent === 2047) throw new Error("Finite binary64 required");
  let numerator = (bits & FRACTION) + (exponent ? HIDDEN : 0n), denominator = 1n;
  const shift = exponent ? exponent - 1075 : -1074;
  if (shift >= 0) numerator <<= BigInt(shift);
  else denominator <<= BigInt(-shift);
  if (bits & SIGN) numerator = -numerator;
  return {numerator, denominator};
}

function midpoint(a, b) {
  return {numerator: a.numerator * b.denominator + b.numerator * a.denominator,
    denominator: 2n * a.denominator * b.denominator};
}

/** Smallest decimal grid intersecting the exact binary64 rounding interval. No formatter or decimal parser. */
export function referenceDigits(value) {
  const positive = Math.abs(value);
  if (digitCache.has(positive)) return digitCache.get(positive);
  const exact = rational(positive);
  let digits = 0;
  if (exact.numerator % exact.denominator !== 0n && positive >= 1e-6) {
    const bits = bitsOf(positive), closed = (bits & 1n) === 0n;
    const lower = midpoint(rational(fromBits(bits - 1n)), exact);
    const upper = midpoint(exact, rational(fromBits(bits + 1n)));
    let scale = 1n;
    for (; digits <= 24; digits++, scale *= 10n) {
      const lo = lower.numerator * scale, hi = upper.numerator * scale;
      const first = lo / lower.denominator + (lo % lower.denominator !== 0n || !closed ? 1n : 0n);
      const last = hi / upper.denominator - (hi % upper.denominator === 0n && !closed ? 1n : 0n);
      if (first <= last) break;
    }
    if (digits > 24) throw new Error("Unexpected fixed-point digit capacity");
  }
  digitCache.set(positive, digits);
  return digits;
}

/** Correct nearest/ties-even binary64 rounding of an exact rational, including underflow and overflow. */
export function roundedBinary64(numerator, denominator) {
  const negative = numerator < 0n;
  if (negative) numerator = -numerator;
  if (numerator === 0n) return 0;
  let exponent = numerator.toString(2).length - denominator.toString(2).length;
  if (exponent >= 0 ? numerator < (denominator << BigInt(exponent)) : (numerator << BigInt(-exponent)) < denominator) exponent--;
  const subnormal = exponent < -1022, shift = subnormal ? 1074 : 52 - exponent;
  const top = shift >= 0 ? numerator << BigInt(shift) : numerator;
  const bottom = shift >= 0 ? denominator : denominator << BigInt(-shift);
  let significand = top / bottom;
  const remainder = top % bottom;
  if (2n * remainder > bottom || (2n * remainder === bottom && (significand & 1n))) significand++;
  if (!subnormal && significand === 2n * HIDDEN) {
    significand >>= 1n;
    exponent++;
  }
  if (exponent > 1023) return negative ? -Infinity : Infinity;
  const magnitude = subnormal ? significand : (BigInt(exponent + 1023) << 52n) | (significand - HIDDEN);
  return fromBits(magnitude | (negative ? SIGN : 0n));
}

function product(a, b) {
  const x = rational(a), y = rational(b);
  return roundedBinary64(x.numerator * y.numerator, x.denominator * y.denominator);
}

/** Exact rounding of a decoded binary64 product to an integer, ties toward positive infinity. */
export function roundedInteger(value) {
  const {numerator, denominator} = rational(value), negative = numerator < 0n;
  const magnitude = negative ? -numerator : numerator;
  const whole = magnitude / denominator, remainder = magnitude % denominator;
  const increment = negative ? 2n * remainder > denominator : 2n * remainder >= denominator;
  const rounded = whole + (increment ? 1n : 0n);
  return negative ? -rounded : rounded;
}

function safeInteger(value) {
  const {numerator, denominator} = rational(value);
  return numerator % denominator === 0n && numerator / denominator >= -MAX_SAFE && numerator / denominator <= MAX_SAFE;
}

export function referenceMultipleOf(value, divisor) {
  if (!Number.isFinite(value) || !Number.isFinite(divisor) || divisor <= 0) return {accepted: false, stage: "invalid"};
  if (safeInteger(value) && safeInteger(divisor)) {
    return {accepted: BigInt(value) % BigInt(divisor) === 0n, stage: "safe-integer"};
  }
  const digits = Math.max(referenceDigits(value), referenceDigits(divisor));
  const scale = roundedBinary64(10n ** BigInt(digits), 1n);
  const scaledValue = product(value, scale), scaledDivisor = product(divisor, scale);
  if (!Number.isFinite(scaledValue) || !Number.isFinite(scaledDivisor)) return {accepted: false, stage: "overflow", digits};
  const v = roundedInteger(scaledValue), d = roundedInteger(scaledDivisor);
  if (v < -MAX_SAFE || v > MAX_SAFE || d > MAX_SAFE) return {accepted: false, stage: "unsafe-scaled", digits};
  if (d === 0n) return {accepted: false, stage: "zero-divisor", digits};
  return {accepted: v % d === 0n, stage: "scaled-remainder", digits,
    halfway: [scaledValue, scaledDivisor].some(n => {
      const {numerator, denominator} = rational(n);
      const magnitude = numerator < 0n ? -numerator : numerator;
      return 2n * (magnitude % denominator) === denominator;
    })};
}
