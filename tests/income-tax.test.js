// Validates the income tax engine against published official calculations.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { incomeTax, scaleTax } from '../engine/income-tax.js';
import { values, merge } from '../engine/params.js';

const p2027 = values(JSON.parse(await readFile(new URL('../data/2027/income-tax.json', import.meta.url), 'utf8')));

// HE 174/2026 vp, section 4.2.4 (pages 34–36 of sources/files/he-174-2026.pdf):
// tax rates under the proposed 2027 scale and deductions, computed by the Ministry of
// Finance with 2026 average municipal and church tax rates and 2026 contribution rates.
// The 2026 contribution rates come from sources/vero-ennakonpidatys-2026 (kohdat 4.3.1, 7.1).
// The averages are not printed in the bill: 7.57 % is the published 2026 mainland average
// municipal rate (Kuntaliitto); the church rate 1.38 % is our assumption. Results depend
// almost only on their sum, and every row matches to the table's rounding.
const heTableParams = merge(p2027, {
  employeeUnemploymentRate: 0.0089,
  dailyAllowanceContribution: { rate: 0.0088, threshold: 17255 },
  medicalCareContribution: { rate: 0.0110, surchargeRate: 0.0039 },
});
const heAverages = { municipalRate: 0.0757, churchRate: 0.0138 };

// Table rows: [income €/yr, tax rate % under the 2027 proposal]
const HE_WAGE = [[5000, 8.19], [10000, 8.19], [20000, 9.58], [30000, 17.88], [40000, 23.21], [50000, 28.31],
  [60000, 31.97], [70000, 34.87], [80000, 37.05], [90000, 38.75], [100000, 40.10], [110000, 41.21],
  [120000, 42.14], [130000, 42.92], [140000, 43.59], [150000, 44.17], [160000, 44.68], [170000, 45.13],
  [180000, 45.53], [190000, 45.88], [200000, 46.21]];
const HE_BENEFIT = [[5000, 3.27], [10000, 15.25], [20000, 21.85], [30000, 25.16], [40000, 28.03], [50000, 31.08],
  [60000, 33.62], [70000, 35.67], [80000, 37.20], [90000, 38.39], [100000, 39.35], [150000, 42.21], [200000, 43.64]];

// The table gives rates to 2 decimals: allow half a unit of that rounding, plus €2.
const tolerance = (income, decimals) => income * 0.5 * 10 ** -decimals / 100 + 2;

test('state scale reproduces the cumulative amounts printed in the law', () => {
  for (const b of p2027.stateScale) assert.ok(Math.abs(scaleTax(p2027.stateScale, b.from) - b.taxAtFrom) < 0.01, `at ${b.from}`);
});

test('wage earners match HE 174/2026 tax-rate table', () => {
  for (const [wage, rate] of HE_WAGE) {
    const { total } = incomeTax(heTableParams, { wage, ...heAverages });
    const expected = wage * rate / 100;
    assert.ok(Math.abs(total - expected) <= tolerance(wage, 2), `wage ${wage}: got ${total.toFixed(0)}, table ${expected.toFixed(0)}`);
  }
});

test('benefit income matches HE 174/2026 tax-rate table', () => {
  for (const [benefits, rate] of HE_BENEFIT) {
    const { total } = incomeTax(heTableParams, { taxableBenefits: benefits, ...heAverages });
    const expected = benefits * rate / 100;
    assert.ok(Math.abs(total - expected) <= tolerance(benefits, 2), `benefits ${benefits}: got ${total.toFixed(0)}, table ${expected.toFixed(0)}`);
  }
});

// Veronmaksajain Keskusliitto, 20.11.2026 (sources/files/veronmaksajat-palkansaajan-veroprosentti-2027.pdf):
// 2027 tax rates with 2027 contribution rates, average municipal and church rates
// (2026 + 0.02 points), and 2026 wages raised 3.2 %. Rates are given to 1 decimal.
const VM_2027 = [[20000, 9.5], [25000, 14.4], [30000, 18.4], [35000, 21.1], [37500, 22.3], [40000, 23.8], [45000, 26.5],
  [50000, 28.9], [56250, 31.3], [62500, 33.3], [75000, 36.5], [87500, 38.7], [100000, 40.4], [125000, 42.8]];

// Their exact average rates are not published, so this secondary check allows the
// rate rounding plus €40; the strict check is the HE 174/2026 table above.
test('wage earners match Veronmaksajat 2027 estimates', () => {
  for (const [wage2026, rate] of VM_2027) {
    const wage = wage2026 * 1.032;
    const { total } = incomeTax(p2027, { wage, municipalRate: 0.0759, churchRate: 0.0140 });
    const expected = wage * rate / 100;
    assert.ok(Math.abs(total - expected) <= tolerance(wage, 1) + 40, `wage ${wage}: got ${total.toFixed(0)}, estimate ${expected.toFixed(0)}`);
  }
});

test('lines sum to total and no line is negative', () => {
  for (const wage of [0, 3000, 15000, 40000, 90000]) {
    const r = incomeTax(p2027, { wage, taxableBenefits: 2000, capitalIncome: 500, municipalRate: 0.075, churchRate: 0.014 });
    const sum = r.lines.reduce((s, l) => s + l.amount, 0);
    assert.ok(Math.abs(sum - r.total) < 0.05);
    for (const l of r.lines) assert.ok(l.amount >= 0, `${l.key} negative at ${wage}`);
  }
});

test('children raise the work income deduction cap', () => {
  const base = { wage: 30000, municipalRate: 0.075, churchRate: 0 };
  const none = incomeTax(p2027, base);
  const two = incomeTax(p2027, { ...base, children: 2 });
  const twoSole = incomeTax(p2027, { ...base, children: 2, soleGuardianChildren: 2 });
  assert.equal(two.detail.workIncomeDeduction - none.detail.workIncomeDeduction, 210);
  assert.equal(twoSole.detail.workIncomeDeduction - none.detail.workIncomeDeduction, 420);
});

test('Åland residents pay the media fee instead of the Yle tax and a lower state tax', () => {
  const mainland = incomeTax(p2027, { wage: 50000, municipalRate: 0.17 });
  const aland = incomeTax(p2027, { wage: 50000, municipalRate: 0.17, aland: true });
  const line = (r, k) => r.lines.find((l) => l.key === k)?.amount ?? 0;
  assert.equal(line(aland, 'alandMediaFee'), 128);
  assert.equal(line(aland, 'yleTax'), 0);
  assert.ok(line(aland, 'stateTax') < line(mainland, 'stateTax'));
});

test('capital income tax: 30 % up to 30 000 €, 34 % above', () => {
  const line = (cap) => incomeTax(p2027, { capitalIncome: cap }).lines.find((l) => l.key === 'capitalTax').amount;
  assert.equal(line(10000), 3000);
  assert.equal(line(40000), 9000 + 3400);
});

const line = (r, k) => r.lines.find((l) => l.key === k)?.amount ?? 0;

test('age limits: contributions and Yle tax by age reached in 2027', () => {
  const base = { wage: 30000, municipalRate: 0.075 };
  const teen = incomeTax(p2027, { ...base, birthYear: 2010 }); // 17 in 2027
  assert.equal(line(teen, 'unemployment'), 0);
  assert.equal(line(teen, 'yleTax'), 0);
  assert.ok(line(teen, 'pension') > 0);
  const old = incomeTax(p2027, { ...base, birthYear: 1961 }); // 66 in 2027, turned 65 before it
  assert.equal(line(old, 'unemployment'), 0);
  assert.ok(line(old, 'pension') > 0);
  const veryOld = incomeTax(p2027, { ...base, birthYear: 1957 }); // 70, stopped at 68
  assert.equal(line(veryOld, 'pension'), 0);
  assert.equal(line(veryOld, 'dailyAllowance'), 0);
});

test('work income deduction is raised by 1 200 € for those who turned 65 before the tax year', () => {
  const base = { wage: 40000, municipalRate: 0.075 };
  const at64 = incomeTax(p2027, { ...base, birthYear: 1962 }); // turned 64 in 2026
  const at65 = incomeTax(p2027, { ...base, birthYear: 1961 }); // turned 65 in 2026
  // 40 000 € wage: 18 % = 7 200, so the higher cap is fully used.
  assert.equal(at65.detail.workIncomeDeduction - at64.detail.workIncomeDeduction, 1200);
});

test('work income deduction phase-out with several segments', () => {
  const p = merge(p2027, { workIncomeDeduction: { phaseOut: [{ from: 24250, to: 42550, rate: 0.0222 }, { from: 42550, to: null, rate: 0.0484 }] } });
  const r = incomeTax(p, { wage: 60000 });
  const expected = 3660 - (0.0222 * (42550 - 24250) + 0.0484 * (r.detail.netEarned - 42550));
  assert.ok(Math.abs(r.detail.workIncomeDeduction - Math.max(0, expected)) < 0.01);
});

test('union fees are deductible only when the rules say so; fund fees always', () => {
  const base = { wage: 40000, municipalRate: 0.075, unionFee: 500, unemploymentFundFee: 100 };
  const now = incomeTax(p2027, base);
  assert.equal(now.detail.feeDeductions, 100);
  const restored = incomeTax(merge(p2027, { unionFeeDeduction: { deductible: true } }), base);
  assert.equal(restored.detail.feeDeductions, 600);
  const doubled = incomeTax(merge(p2027, { unionFeeDeduction: { deductible: true, multiplier: 2 } }), base);
  assert.equal(doubled.detail.feeDeductions, 1100);
  assert.ok(doubled.total < restored.total && restored.total < now.total);
});

test('bicycle benefit is taxed as wage unless a tax-free amount applies', () => {
  const base = { wage: 40000, municipalRate: 0.075, bikeBenefit: 1500 };
  const taxed = incomeTax(p2027, base);
  assert.equal(taxed.detail.taxableBikeBenefit, 1500);
  const free = incomeTax(merge(p2027, { bikeBenefitTaxFree: { max: 1200 } }), base);
  assert.equal(free.detail.taxableBikeBenefit, 300);
  assert.equal(incomeTax(p2027, { wage: 41500, municipalRate: 0.075 }).total, taxed.total);
});

test('capital income on the earned income scale plus municipal tax', () => {
  const p = merge(p2027, { capitalIncomeTax: { method: 'earnedScale' } });
  const r = incomeTax(p, { capitalIncome: 30000, municipalRate: 0.07 });
  assert.ok(Math.abs(line(r, 'capitalTax') - (scaleTax(p2027.stateScale, 30000) + 2100)) < 0.01);
});

test('household deduction (kotitalousvähennys): Vero 2027 examples, party changes, and tax cap', () => {
  const base = { wage: 50000, municipalRate: 0.075 };
  const noWork = incomeTax(p2027, base);
  // Vero example 1: 600 € work -> 600 * 40% - 150 = 90 €
  const small = incomeTax(p2027, { ...base, householdWork: 600 });
  assert.equal(small.detail.householdDeduction, 90);
  assert.ok(Math.abs((noWork.total - small.total) - 90) < 0.01);
  // Vero example 2: 8 000 € renovation -> 8000 * 40% - 150 = 3050, capped at 2 100 €
  const capped = incomeTax(p2027, { ...base, householdWork: 8000 });
  assert.equal(capped.detail.householdDeduction, 2100);
  assert.ok(Math.abs((noWork.total - capped.total) - 2100) < 0.01);
  // Vasemmistoliitto reversal: 35 % and 1 600 € cap
  const vas = incomeTax(merge(p2027, { householdDeduction: { rate: 0.35, careRate: 0.35, max: 1600 } }), { ...base, householdWork: 8000 });
  assert.equal(vas.detail.householdDeduction, 1600);
  assert.ok(Math.abs((vas.total - capped.total) - 500) < 0.01);
  // SDP: 100 € self-share, 60 % on care work
  const sdp = incomeTax(merge(p2027, { householdDeduction: { selfShare: 100, rate: 0.4, careRate: 0.6 } }), { ...base, householdCareWork: 2000 });
  const baseCare = incomeTax(p2027, { ...base, householdCareWork: 2000 });
  assert.equal(baseCare.detail.householdDeduction, 650); // 2000 * 0.4 - 150
  assert.equal(sdp.detail.householdDeduction, 1100); // 2000 * 0.6 - 100
  assert.ok(Math.abs((baseCare.total - sdp.total) - 450) < 0.01);
  // Low income with no state/local tax: cannot make tax negative
  const low = incomeTax(p2027, { wage: 5000, municipalRate: 0.075, householdWork: 5000 });
  const lowBase = incomeTax(p2027, { wage: 5000, municipalRate: 0.075 });
  assert.equal(low.total, lowBase.total);
});
