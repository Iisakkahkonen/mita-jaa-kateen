import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASELINE_YEAR, CATEGORIES, calculate } from '../engine/index.js';

test('baseline year is 2027', () => {
  assert.equal(BASELINE_YEAR, 2027);
});

test('result categories match the spec breakdown', () => {
  assert.deepEqual(CATEGORIES, ['incomeTax', 'benefits', 'vat', 'fuelAndExcise', 'other']);
});

test('engine refuses to produce numbers until implemented', () => {
  assert.throws(() => calculate({ income: 40000 }));
});
