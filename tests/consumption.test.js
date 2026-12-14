import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { consumptionBaseline, consumptionChange, defaultSpending, defaultFuelLitres, vatRate } from '../engine/consumption.js';
import { values, merge } from '../engine/params.js';

const read = async (f) => JSON.parse(await readFile(new URL(f, import.meta.url), 'utf8'));
const base = values(await read('../data/2027/consumption.json'));
const data = await read('../data/2027/spending.json');

test('baseline VAT rates by group class', () => {
  assert.equal(vatRate(base, data, 'food'), 0.135);
  assert.equal(vatRate(base, data, 'beer'), 0.255);
  assert.equal(vatRate(merge(base, { vatGroupRates: { books: 0 } }), data, 'books'), 0);
  assert.equal(vatRate(merge(base, { vatGroupRates: { repairs: 'reduced' } }), data, 'repairs'), 0.135);
});

test('baseline VAT is the VAT share of spending', () => {
  const r = consumptionBaseline(base, data, { spending: { food: 1135 } });
  assert.equal(r.lines.find((l) => l.key === 'food').vat, 135);
});

test('no change between identical parameters', () => {
  const household = { spending: defaultSpending(data, 30000, 1), fuel: { type: 'petrol', litres: 600 } };
  assert.deepEqual(consumptionChange(base, base, data, household), []);
});

test('a VAT cut lowers the price by the ratio of (1 + rate)', () => {
  const plan = merge(base, { vatRates: { general: 0.24 } });
  const lines = consumptionChange(base, plan, data, { spending: { otherGeneral: 1255 } });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].category, 'vat');
  assert.ok(Math.abs(lines[0].amount - (1240 - 1255)) < 0.01);
});

test('fuel: excise per litre gets VAT on top; pump price change is taken as is', () => {
  const plan = merge(base, { fuelExcise: { petrol: 0.027 }, fuelPumpPrice: { petrol: 0.071 } });
  const lines = consumptionChange(base, plan, data, { fuel: { type: 'petrol', litres: 1000 } });
  assert.ok(Math.abs(lines.find((l) => l.key === 'fuelExcise').amount - 27 * 1.255) < 0.01);
  assert.ok(Math.abs(lines.find((l) => l.key === 'fuelPumpPrice').amount - 71) < 0.01);
});

test('electric cars use no fuel', () => {
  const plan = merge(base, { fuelExcise: { petrol: 0.1, diesel: 0.1 } });
  assert.deepEqual(consumptionChange(base, plan, data, { fuel: { type: 'electric', litres: 0 } }), []);
});

test('beer excise change applies after the VAT change', () => {
  const plan = merge(base, { vatRates: { general: 0.24 }, priceChanges: { beer: 0.0152 } });
  const lines = consumptionChange(base, plan, data, { spending: { beer: 1000 } });
  const total = lines.reduce((s, l) => s + l.amount, 0);
  assert.ok(Math.abs(total - (1000 * (1.24 / 1.255) * 1.0152 - 1000)) < 0.02);
});

test('default spending interpolates between quintiles and scales with consumption units', () => {
  const q = data.quintiles.disposableIncomePerConsumptionUnit;
  const atQ3 = defaultSpending(data, q[2], 1);
  assert.equal(atQ3.food, data.groups.food.perConsumptionUnit[2]);
  const mid = defaultSpending(data, (q[2] + q[3]) / 2, 1);
  assert.ok(Math.abs(mid.food - (data.groups.food.perConsumptionUnit[2] + data.groups.food.perConsumptionUnit[3]) / 2) <= 1);
  const below = defaultSpending(data, 1000, 1);
  assert.equal(below.food, data.groups.food.perConsumptionUnit[0]);
  const family = defaultSpending(data, q[2] * 1.6, 1.6);
  assert.ok(Math.abs(family.food - atQ3.food * 1.6) <= 1);
  assert.equal(defaultFuelLitres(data, 1), data.fuel.litresPerConsumptionUnitInCarHousehold);
});
