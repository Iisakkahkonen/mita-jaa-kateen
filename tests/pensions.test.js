// Pension income tax and eläkkeensaajan asumistuki, checked against official calculations.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { benefits, pensionerHousing, yleistuki, opintotuki } from '../engine/benefits.js';
import { incomeTax, pensionIncomeDeduction } from '../engine/income-tax.js';
import { calculate } from '../engine/index.js';
import { values, merge } from '../engine/params.js';

const read = async (path) => JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), 'utf8'));
const taxFile = await read('data/2027/income-tax.json');
const benefitFile = await read('data/2027/benefits.json');
const tp = values(taxFile);
const bp = values(benefitFile);
const planIds = await read('plans/index.json');
const plans = await Promise.all(planIds.map((id) => read(`plans/${id}.json`)));
const model = {
  files: { incomeTax: taxFile, consumption: await read('data/2027/consumption.json'), benefits: benefitFile },
  spending: await read('data/2027/spending.json'),
  municipalities: await read('data/2027/municipalities.json'),
  toimeentulotukiHousing: await read('data/2027/toimeentulotuki-housing.json'),
  plans,
};

const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);
const housing = (over = {}) => ({ type: 'rent', rent: 0, waterSeparate: false, heatingSeparate: false, heatingRegion: 'base', maintenance: 0, loanInterest: 0, area: 0, builtBefore1974: false, ...over });
const situation = (over = {}) => ({
  wage: 0, pension: 0, partialPension: false, capitalIncome: 0, age: 70, children: 0, childrenUnder3: 0, children10to17: 0,
  singleParent: false, unemployedMonths: 0, wageWhileUnemployed: 0, assets: 0, municipality: 'Tampere', aland: false,
  housing: housing(), ...over,
});
const run = (input) => calculate({ church: 'none', birthYear: 1955, wage: 0, ...input, housing: housing(input.housing) }, model);

// --- Tax ---------------------------------------------------------------------------------

// HE 174/2026 vp, section 4.2.4, page 35 (sources/files/he-174-2026.pdf): tax rates on pension
// income under the proposed 2027 scale, with 2026 average municipal and church rates and 2026
// contribution rates. The table uses the 2026 full pension income deduction, 11 080 €
// (sources/vero-ennakonpidatys-elake-2026, kohta 4.2.1), as 2027 national pension amounts were
// not yet set. Same averages and 2026 rates as the wage table in income-tax.test.js.
const HE_PENSION = [[5000, 0], [10000, 0], [20000, 12.96], [30000, 20.98], [40000, 26.17], [50000, 31.08],
  [60000, 33.62], [70000, 36.50], [80000, 38.66], [90000, 40.34], [100000, 41.69], [110000, 42.79],
  [120000, 43.70], [130000, 44.48], [140000, 45.15], [150000, 45.72], [160000, 46.23], [170000, 46.67],
  [180000, 47.07], [190000, 47.42], [200000, 47.74]];
const heTableParams = merge(tp, {
  employeeUnemploymentRate: 0.0089,
  dailyAllowanceContribution: { rate: 0.0088, threshold: 17255 },
  medicalCareContribution: { rate: 0.0110, surchargeRate: 0.0039 },
  pensionIncomeDeduction: { max: 11080 },
});
const heAverages = { municipalRate: 0.0757, churchRate: 0.0138 };

test('pension income matches HE 174/2026 tax-rate table', () => {
  for (const [pension, rate] of HE_PENSION) {
    const { total } = incomeTax(heTableParams, { pension, birthYear: 1955, ...heAverages });
    const expected = pension * rate / 100;
    const tol = pension * 0.005 / 100 + 2;
    assert.ok(Math.abs(total - expected) <= tol, `pension ${pension}: got ${total.toFixed(0)}, table ${expected.toFixed(0)}`);
  }
});

test('pension income deduction: full up to the maximum, then 51 % and 19,6 % phase-out (TVL 100 §)', () => {
  const d = tp.pensionIncomeDeduction;
  assert.equal(pensionIncomeDeduction(d, 10000, 10000), 10000);
  assert.equal(pensionIncomeDeduction(d, 11340, 11340), 11340);
  near(pensionIncomeDeduction(d, 20000, 20000), 11340 - 0.51 * (20000 - 11340));
  near(pensionIncomeDeduction(d, 24000, 24000), Math.max(0, 11340 - 0.51 * (22500 - 11340) - 0.196 * 1500));
  // Wages are not pension: they raise net earned income and so cut the deduction.
  near(pensionIncomeDeduction(d, 12000, 15000), 11340 - 0.51 * (15000 - 11340));
  assert.equal(pensionIncomeDeduction(d, 0, 30000), 0);
});

test('pension surtax: 5,85 % of pension over 60 000 € after the deduction, not reduced by credits', () => {
  const r = incomeTax(tp, { pension: 72000, birthYear: 1955, municipalRate: 0.0753 });
  const line = r.lines.find((l) => l.key === 'pensionSurtax');
  near(line.amount, 0.0585 * (72000 - 60000));
  const low = incomeTax(tp, { pension: 50000, birthYear: 1955, municipalRate: 0.0753 });
  assert.equal(low.lines.find((l) => l.key === 'pensionSurtax').amount, 0);
});

test('Åland: municipal tax uses the Åland pension income deduction (max 11 530 €)', () => {
  const r = incomeTax(tp, { pension: 11500, birthYear: 1955, municipalRate: 0.17, aland: true });
  near(r.detail.pensionIncomeDeduction, 11340 - 0.51 * (11500 - 11340));
  assert.equal(r.detail.municipalPensionIncomeDeduction, 11500);
});

// --- Eläkkeensaajan asumistuki -------------------------------------------------------------

// SISU model example (eläkeläinen, takuueläke 1 015 €/kk, vuokra 640 €/kk, Tampere): EAT 437 €/kk,
// disposable income 1 452 €/kk under 2027 law; 465 €/kk with Vasemmistoliitto's alternative budget.
test('EAT: guarantee pension 1 015 €/kk, rent 640 €/kk in Tampere → 437,19 €/kk (SISU 437 €)', () => {
  const r = run({ pension: 1015 * 12, municipality: 'Tampere', housing: { rent: 640 } });
  const e = r.baseline.benefits.detail.pensionerHousing;
  near(e.monthly, 437.19);
  assert.equal(r.baseline.incomeTax.total, 0);
  near(r.baseline.netIncome / 12, 1452.19);
  assert.equal(r.baseline.benefits.detail.asumistuki.reason, 'pensioner');
});

test('EAT with Vasemmistoliitto: index freeze reversed and 41,3 % extra own share → 465,06 €/kk (SISU 465 €)', () => {
  const r = run({ pension: 1015 * 12, municipality: 'Tampere', housing: { rent: 640 } });
  const vas = r.plans.find((p) => p.id === 'vasemmistoliitto');
  near((r.baseline.benefits.total + vas.byCategory.benefits) / 12, 465.06);
  assert.ok(vas.measures.find((m) => m.id === 'eat-lisaomavastuu').total > 0);
});

// Kela's example (kela-elakkeensaajan-asumistuki): Aino, 1 000 €/kk pension, own detached house of
// 100 m² in Mikkeli. Kela gets 100,24 €/kk with water 35,22 €/kk; the decree (VNA 977/2022 3 §) and
// the table on the same page give 32,40 €/kk, which makes it 97,84 €/kk.
test('EAT: Kela\'s detached-house example with the decree\'s water norm', () => {
  const e = pensionerHousing(bp, situation({ pension: 12000, municipality: 'Mikkeli', housing: housing({ type: 'ownerHouse', area: 100 }) }));
  assert.equal(e.area, 70);
  near(e.heating, 70 * 2.2);
  near(e.water, 32.40);
  near(e.costs, 154 + 32.40 + 47.84);
  near(e.monthly, 97.84);
  // With Kela's water figure the formula gives Kela's result.
  const kelaWater = merge(bp, { pensionerHousingCosts: { water: 35.22 } });
  near(pensionerHousing(kelaWater, situation({ pension: 12000, municipality: 'Mikkeli', housing: housing({ type: 'ownerHouse', area: 100 }) })).monthly, 100.24);
});

test('EAT: heating and upkeep are 30 % higher for buildings from before 1974', () => {
  const s = (old) => situation({ pension: 12000, municipality: 'Mikkeli', housing: housing({ type: 'ownerHouse', area: 70, builtBefore1974: old }) });
  const e = pensionerHousing(bp, s(true));
  near(e.heating, 70 * 2.86);
  near(e.costs, 70 * 2.86 + 32.40 + 62.19);
  assert.ok(e.monthly > pensionerHousing(bp, s(false)).monthly);
});

test('EAT: maximum housing costs by municipality group (VNA 977/2022 4 §)', () => {
  const at = (municipality) => pensionerHousing(bp, situation({ pension: 12000, municipality, housing: housing({ rent: 1500 }) }));
  near(at('Helsinki').maxCost, 9287 / 12);
  near(at('Tampere').maxCost, 8541 / 12);
  near(at('Pori').maxCost, 8541 / 12);
  near(at('Mikkeli').maxCost, 7493 / 12);
  assert.equal(at('Helsinki').accepted, at('Helsinki').maxCost);
});

test('EAT: assets over 15 000 € (after 2 000 € spending money) count 15 % a year as income', () => {
  const base = situation({ pension: 15000, housing: housing({ rent: 700 }) });
  const e = pensionerHousing(bp, { ...base, assets: 27000 });
  near(e.assetIncome, 0.15 * (27000 - 2000 - 15000));
  near(e.income, 15000 + 1500);
  near(pensionerHousing(bp, { ...base, assets: 17000 }).assetIncome, 0);
});

test('EAT: none for a partial pension or with children; the household gets general housing allowance', () => {
  const partial = situation({ pension: 12000, partialPension: true, age: 50, housing: housing({ rent: 700 }) });
  assert.equal(pensionerHousing(bp, partial).reason, 'partialPension');
  assert.ok(benefits(bp, partial).detail.asumistuki.amount > 0);
  const family = situation({ pension: 24000, age: 50, children: 1, housing: housing({ rent: 900 }) });
  assert.equal(pensionerHousing(bp, family).reason, 'children');
  const withPension = benefits(bp, family).detail.asumistuki;
  const without = benefits(bp, { ...family, pension: 0 }).detail.asumistuki;
  assert.ok(withPension.amount > 0 && withPension.amount < without.amount, 'pension counts as income in general housing allowance');
});

test('EAT: high income leaves nothing', () => {
  const e = pensionerHousing(bp, situation({ pension: 40000, housing: housing({ rent: 700 }) }));
  assert.equal(e.amount, 0);
  assert.equal(e.reason, 'income');
});

// --- Other benefits ----------------------------------------------------------------------

test('a full pension rules out yleistuki and study aid; a partial disability pension does not', () => {
  const full = situation({ pension: 15000, age: 55, unemployedMonths: 12 });
  assert.equal(yleistuki(bp, full).amount, 0);
  assert.equal(yleistuki(bp, full).note, 'pension');
  assert.ok(yleistuki(bp, { ...full, partialPension: true }).amount > 0);
  const student = situation({ pension: 15000, age: 30, study: 'allYear', aidMonths: 9 });
  assert.equal(opintotuki(bp, student).opintoraha, 0);
  assert.ok(opintotuki(bp, student).pensionBlocked);
  assert.ok(opintotuki(bp, { ...student, partialPension: true }).opintoraha > 0);
});

test('pension counts as income in basic social assistance, after tax', () => {
  const r = run({ pension: 900 * 12, municipality: 'Tampere', housing: { rent: 800 }, toimeentulotuki: true });
  const tt = r.baseline.benefits.detail.toimeentulotuki;
  const eat = r.baseline.benefits.detail.pensionerHousing.monthly;
  // Income is the net pension plus the housing allowance.
  near(tt.income, 900 - r.baseline.incomeTax.total / 12 + eat, 1);
});

test('benefit lines: pensioners\' housing allowance is tax-free', () => {
  const b = benefits(bp, situation({ pension: 12000, housing: housing({ rent: 640 }) }), tp);
  const line = b.lines.find((l) => l.key === 'pensionerHousing');
  assert.equal(line.taxable, false);
  assert.ok(line.amount > 0);
});
