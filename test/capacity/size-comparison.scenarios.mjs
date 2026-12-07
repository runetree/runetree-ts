// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {capacityInput} from './scenarios.mjs';

// Construct fixtures outside timed sections. Only plain, acyclic JSON values.
export function sizeComparisonScenarios(api) {
  const rows = (text, count = 1000) => Array.from({length: count}, (_, i) =>
    ({id: i + 1, enabled: true, name: `row_${i + 1}`, text}));
  let deep = {text: 'x'.repeat(64)};
  for (let i = 1; i < 32; i++) deep = {child: deep, level: i};
  return [
    {name: 'small', value: {id: 1, enabled: true, text: 'hello'}},
    {name: 'fKhOTPBmThCFnoVEKlk13Q', value: rows('x'.repeat(256))},
    {name: 'chinese-1000', value: rows('漢'.repeat(256))},
    {name: 'HylYyCL6SaO7sUmpAvrr-A', value: rows('😀'.repeat(128))},
    {name: 'escaped-1000', value: rows('"\\\n\t\u0000'.repeat(50))},
    {name: 'surrogates-1000', value: rows('\ud800x\udfff'.repeat(80))},
    {name: 'wide-10000', value: rows('short', 10000)},
    {name: 'depth-32', value: deep},
    {name: 'mvmh1SxISl6iP14_KEv_IA', value: Array.from({length: 1000}, () =>
      ({zero: 0, negativeZero: -0, flag: false, empty: '', nil: null}))},
    {name: 'sdj-1000', value: capacityInput(api, {roots: 1000, payloadChars: 256})}
  ];
}
