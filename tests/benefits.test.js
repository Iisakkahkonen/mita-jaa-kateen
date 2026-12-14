// Benefits checked against Kela's published examples and limits (see the source ids).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { benefits, yleistuki, opintotuki, asumistuki, lapsilisa, toimeentulotuki, housingGroup, studyCalendar } from '../engine/benefits.js';
import { incomeTax } from '../engine/income-tax.js';
import { calculate } from '../engine/index.js';
import { values, merge } from '../engine/params.js';

const file = JSON.parse(await readFile(new URL('../data/2027/benefits.json', import.meta.url), 'utf8'));
const taxFile = JSON.parse(await readFile(new URL('../data/2027/income-tax.json', import.meta.url), 'utf8'));
const consumptionFile = JSON.parse(await readFile(new URL('../data/2027/consumption.json', import.meta.url), 'utf8'));
const spending = JSON.parse(await readFile(new URL('../data/2027/spending.json', import.meta.url), 'utf8'));
const municipalities = JSON.parse(await readFile(new URL('../data/2027/municipalities.json', import.meta.url), 'utf8'));
const ttHousing = JSON.parse(await readFile(new URL('../data/2027/toimeentulotuki-housing.json', import.meta.url), 'utf8'));
const p = values(file);
const tp = values(taxFile);
const limits = ttHousing.limits;

const person = (over = {}) => ({
  wage: 0, capitalIncome: 0, age: 35, children: 0, childrenUnder3: 0, children10to17: 0, singleParent: false,
  unemployedMonths: 0, wageWhileUnemployed: 0, studyMonths: 0, assets: 0,
  municipality: 'Tampere', aland: false,
  housing: { type: 'rent', rent: 0, waterSeparate: false, heatingSeparate: false, heatingRegion: 'base', maintenance: 0, loanInterest: 0 },
  ...over,
});
const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

test('municipality groups', () => {
  const g = p.asumistuki.municipalityGroups;
  assert.equal(housingGroup(g, 'Helsinki', false), 'capital');
  assert.equal(housingGroup(g, 'Turku', false), 'cities');
  assert.equal(housingGroup(g, 'Pori', false), 'other');
  assert.equal(housingGroup(g, 'Maarianhamina', true), 'aland');
});

test('yleistuki: full amount is 800,02 €/kk (kela-yleistuki-tulot)', () => {
  const y = yleistuki(p, person({ unemployedMonths: 12 }));
  near(y.monthly, 800.02);
  near(y.amount, 800.02 * 12);
});

test('yleistuki: capital income over 311 €/kk cuts half of the excess (Liisa, 411 €/kk → −50 €)', () => {
  const y = yleistuki(p, person({ unemployedMonths: 1, capitalIncome: 411 * 12 }));
  near(y.monthly, 800.02 - 50);
});

test('yleistuki: half of wages earned while unemployed reduces it, no protected amount', () => {
  const y = yleistuki(p, person({ unemployedMonths: 2, wageWhileUnemployed: 1000 }));
  near(y.monthly, 800.02 - 250);
  const restored = yleistuki(merge(p, { yleistuki: { protectedEarnings: 300 } }), person({ unemployedMonths: 2, wageWhileUnemployed: 1000 }));
  near(restored.monthly, 800.02 - 100);
});

test('yleistuki: none outside ages 18–64', () => {
  assert.equal(yleistuki(p, person({ unemployedMonths: 6, age: 66 })).amount, 0);
});

test('asumistuki: Kela income limit for one person in Helsinki is 1 844 €/kk (15 € minimum)', () => {
  const s = person({ municipality: 'Helsinki', housing: { ...person().housing, rent: 800 } });
  near(asumistuki(p, s, 'capital', 1844, 1844).monthly, 15.05);
  assert.equal(asumistuki(p, s, 'capital', 1845, 1845).monthly, 0);
});

test('asumistuki: other published income limits match the formula', () => {
  for (const [group, limit] of [['cities', 1612], ['other', 1506]]) {
    const s = person({ housing: { ...person().housing, rent: 2000 } });
    assert.ok(asumistuki(p, s, group, limit, limit).monthly >= 15, `${group} at ${limit}`);
    assert.equal(asumistuki(p, s, group, limit + 1, limit + 1).monthly, 0, `${group} above ${limit}`);
  }
});

test('asumistuki: yleistuki recipient alone in Turku: own share 19,50 €, 0,7 × (447 − 19,50)', () => {
  const s = person({ municipality: 'Turku', unemployedMonths: 12, housing: { ...person().housing, rent: 600 } });
  const b = benefits(p, s);
  near(b.detail.asumistuki.ownShare, 19.5);
  near(b.detail.asumistuki.monthly, 0.7 * (447 - 19.5));
});

test('asumistuki: water and heating norms, single parent with two children', () => {
  const s = person({ municipality: 'Pori', children: 2, housing: { ...person().housing, rent: 500, waterSeparate: true, heatingSeparate: true, heatingRegion: 'north' } });
  const b = benefits(p, s);
  // 500 + 3 × 20 + 50 + 2 × 17 = 644 < 734 (3 persons, other municipalities)
  near(b.detail.asumistuki.accepted, 644);
});

test('asumistuki: none for owner-occupiers or with 50 000 € of assets', () => {
  const owner = person({ housing: { ...person().housing, type: 'ownerShare', maintenance: 300, loanInterest: 200 } });
  assert.equal(benefits(p, owner).detail.asumistuki.amount, 0);
  const rich = person({ assets: 50000, housing: { ...person().housing, rent: 600 } });
  assert.equal(benefits(p, rich).detail.asumistuki.amount, 0);
});

test('asumistuki: assets over 10 000 € count 20 % a year as income (Pekka, 15 000 € → 83,33 €/kk)', () => {
  const s = person({ assets: 15000, unemployedMonths: 12, housing: { ...person().housing, rent: 600 } });
  const b = benefits(p, s);
  assert.equal(b.detail.asumistuki.income, Math.round(800.02 + 1000 / 12));
});

test('asumislisä: 80 % of rent up to the municipal maximum (Aada 296 €, Lumi 232 €)', () => {
  const aada = opintotuki(p, person({ studyMonths: 9, housing: { ...person().housing, rent: 650 } }), 'capital');
  near(aada.monthlyAsumislisa, 296);
  const lumi = opintotuki(p, person({ studyMonths: 9, housing: { ...person().housing, rent: 290 } }), 'cities');
  near(lumi.monthlyAsumislisa, 232);
  near(lumi.monthlyOpintoraha, 279.38);
});

test('opintotuki: annual income limit removes support months (1 118 / 3 355 €, 374 € tolerance)', () => {
  const months = (wage) => opintotuki(p, person({ studyMonths: 9, wage, housing: { ...person().housing, rent: 400 } }), 'other').months;
  assert.equal(months(20000), 9);
  assert.equal(months(9 * 1118 + 3 * 3355 + 374), 9);
  assert.equal(months(9 * 1118 + 3 * 3355 + 375), 8);
  assert.equal(months(60000), 0);
});

test('student: no general housing allowance during studies or the summer between terms', () => {
  const s = person({ studyMonths: 9, housing: { ...person().housing, rent: 600 } });
  assert.equal(benefits(p, s).detail.asumistuki.amount, 0);
  const graduating = person({ studyMonths: 5, housing: { ...person().housing, rent: 600 } });
  assert.equal(benefits(p, graduating).detail.asumistuki.months, 7);
  assert.deepEqual(studyCalendar(9), [1, 2, 3, 4, 5, 9, 10, 11, 12]);
});

test('student parent: guardian increase, +30 € per other child from October; general allowance instead of asumislisä', () => {
  const s = person({ studyMonths: 9, children: 2, housing: { ...person().housing, rent: 700 } });
  const b = benefits(p, s);
  near(b.detail.opintotuki.guardian, 9 * 141.63 + 3 * 30);
  assert.equal(b.detail.opintotuki.asumislisa, 0);
  assert.ok(b.detail.asumistuki.amount > 0);
});

test('lapsilisä: two children, one under 3, single parent', () => {
  const l = lapsilisa(p, person({ children: 2, childrenUnder3: 1, singleParent: true }));
  near(l.monthly, 94.88 + 104.84 + 26 + 2 * 73.3);
});

test('benefits: taxable part is yleistuki and opintoraha', () => {
  const b = benefits(p, person({ unemployedMonths: 12, children: 1, housing: { ...person().housing, rent: 500 } }));
  near(b.taxable, 800.02 * 12);
  assert.ok(b.total > b.taxable);
});

test('index factor scales frozen amounts', () => {
  const q = merge(p, { indexFactors: { nationalPension: 1983 / 1805 } });
  near(yleistuki(q, person({ unemployedMonths: 1 })).monthly, Math.round(37.21 * 1983 / 1805 * 100) / 100 * 21.5);
});

test('toimeentulotuki: unemployed single renter in Tampere (basic 591,56 + 567 rent)', () => {
  const s = person({ municipality: 'Tampere', unemployedMonths: 12, housing: { ...person().housing, rent: 567 } });
  const ben = benefits(p, s);
  const muni = municipalities.municipalities.find((m) => m.name === 'Tampere');
  const tax = incomeTax(tp, { wage: 0, taxableBenefits: ben.taxable, municipalRate: muni.municipalRate, churchRate: 0, aland: false });
  const tt = toimeentulotuki(p, s, limits, ben, tax);
  near(tt.basicAmount, 591.56);
  near(tt.acceptedHousing, 567);
  near(tt.expenses, 591.56 + 567);
  assert.equal(tt.housingCapped, false);
  const expectedNetMonthly = (ben.taxable - tax.total + ben.detail.asumistuki.amount) / 12;
  near(tt.income, expectedNetMonthly, 0.02);
  near(tt.monthly, tt.expenses - tt.income, 0.02);
  assert.ok(tt.amount > 1500 && tt.amount < 2600, `unexpected annual toimeentulotuki: ${tt.amount}`);
});

test('toimeentulotuki: child basic amounts ordered oldest-first (Sipoo single parent)', () => {
  const twoOlder = person({ municipality: 'Sipoo', children: 2, children10to17: 2, singleParent: true, unemployedMonths: 12, housing: { ...person().housing, rent: 800 } });
  const ttOlder = toimeentulotuki(p, twoOlder, limits, benefits(p, twoOlder), { total: 0, lines: [] });
  near(ttOlder.basicAmount, 680.29 + 427.11 + 397.53);

  const mixed = person({ municipality: 'Sipoo', children: 2, children10to17: 1, singleParent: true, unemployedMonths: 12, housing: { ...person().housing, rent: 800 } });
  const ttMixed = toimeentulotuki(p, mixed, limits, benefits(p, mixed), { total: 0, lines: [] });
  // 1st child (10–17): 427.11; 2nd child (under 10): 354.94
  near(ttMixed.basicAmount, 680.29 + 427.11 + 354.94);
});

test('toimeentulotuki: municipal housing cap (VNA 765/2026) and separate water (+30 €/person on top)', () => {
  const s = person({ municipality: 'Helsinki', unemployedMonths: 12, housing: { ...person().housing, rent: 900, waterSeparate: true } });
  const tt = toimeentulotuki(p, s, limits, benefits(p, s), { total: 0, lines: [] });
  assert.equal(tt.maxHousing, 715);
  assert.equal(tt.housingCapped, true);
  assert.equal(tt.water, 30);
  near(tt.acceptedHousing, 745);
});

test('toimeentulotuki: living with parents uses adultWithParents basic amount and 0 housing', () => {
  const s = person({ municipality: 'Tampere', housing: { ...person().housing, type: 'parents' } });
  const tt = toimeentulotuki(p, s, limits, benefits(p, s), { total: 0, lines: [] });
  near(tt.basicAmount, 431.84);
  assert.equal(tt.acceptedHousing, 0);
  near(tt.monthly, 431.84);
});

test('toimeentulotuki: liquid assets reduce annual assistance euro-for-euro', () => {
  const s0 = person({ municipality: 'Helsinki', unemployedMonths: 12, housing: { ...person().housing, rent: 700 } });
  const ben = benefits(p, s0);
  const tax = { total: 1000, lines: [] };
  const tt0 = toimeentulotuki(p, s0, limits, ben, tax);
  const ttWithAssets = toimeentulotuki(p, { ...s0, assets: 1000 }, limits, ben, tax);
  near(ttWithAssets.amount, tt0.amount - 1000);
  assert.equal(ttWithAssets.assetsDeducted, 1000);
  const ttRich = toimeentulotuki(p, { ...s0, assets: 20000 }, limits, ben, tax);
  assert.equal(ttRich.amount, 0);
  assert.equal(ttRich.reason, 'assets');
});

test('toimeentulotuki: student loan (850 €/kk) counts as income during study months', () => {
  const fullYear = person({ municipality: 'Helsinki', studyMonths: 12, housing: { ...person().housing, rent: 600 } });
  const tt12 = toimeentulotuki(p, fullYear, limits, benefits(p, fullYear), { total: 0, lines: [] });
  near(tt12.studentLoan, 850);
  assert.equal(tt12.amount, 0);

  const nineMonths = person({ municipality: 'Helsinki', studyMonths: 9, housing: { ...person().housing, rent: 600 } });
  const tt9 = toimeentulotuki(p, nineMonths, limits, benefits(p, nineMonths), { total: 0, lines: [] });
  near(tt9.studentLoan, 850 * 9 / 12);
  assert.ok(tt9.amount > 0);
});

test('toimeentulotuki: Åland excluded (own provincial legislation)', () => {
  const s = person({ municipality: 'Maarianhamina', aland: true, housing: { ...person().housing, rent: 600 } });
  const tt = toimeentulotuki(p, s, limits, benefits(p, s), { total: 0, lines: [] });
  assert.equal(tt.amount, 0);
  assert.equal(tt.reason, 'aland');
});

test('toimeentulotuki: earned income deduction (150 €/kk), lapsilisä exemption, and primary benefit offset', () => {
  const s = person({ municipality: 'Helsinki', wage: 6000, children: 2, singleParent: true, unemployedMonths: 12, wageWhileUnemployed: 6000, housing: { ...person().housing, rent: 950 } });
  const ben = benefits(p, s);
  const muni = municipalities.municipalities.find((m) => m.name === 'Helsinki');
  const tax = incomeTax(tp, { wage: 6000, taxableBenefits: ben.taxable, municipalRate: muni.municipalRate, churchRate: 0, aland: false, children: 2, soleGuardianChildren: 2 });
  const baseTt = toimeentulotuki(p, s, limits, ben, tax);
  const withDed = toimeentulotuki(merge(p, { toimeentulotuki: { earnedIncomeDeduction: 150 } }), s, limits, ben, tax);
  near(withDed.earnedDeduction, 150);
  near(withDed.monthly - baseTt.monthly, 150, 0.02);

  const withExempt = toimeentulotuki(merge(p, { toimeentulotuki: { lapsilisaExempt: true } }), s, limits, ben, tax);
  near(withExempt.amount - baseTt.amount, ben.detail.lapsilisa.amount, 0.05);

  // End-to-end interaction: raising asumistuki alone reduces toimeentulotuki euro-for-euro while recipient remains on toimeentulotuki.
  const model = {
    files: { incomeTax: taxFile, consumption: consumptionFile, benefits: file },
    spending,
    municipalities,
    toimeentulotukiHousing: ttHousing,
    plans: [{
      id: 'test-offset',
      party: 'Test',
      document: { title: 'Test', source: 'he-116-2025' },
      measures: [{
        id: 'raise-asumistuki',
        title: 'Raise asumistuki',
        category: 'benefits',
        confidence: 'exact',
        changes: { benefits: { asumistuki: { rate: 0.8 } } },
        sources: [{ id: 'he-116-2025', locator: 'test', excerpt: 'test' }],
      }],
    }],
  };
  const r = calculate({ wage: 0, municipality: 'Helsinki', unemployedMonths: 12, toimeentulotuki: true, housing: { type: 'rent', rent: 700 } }, model);
  const off = calculate({ wage: 0, municipality: 'Helsinki', unemployedMonths: 12, housing: { type: 'rent', rent: 700 } }, model);
  assert.equal(off.baseline.benefits.detail.toimeentulotuki.amount, 0);
  assert.ok(off.baseline.benefits.detail.toimeentulotuki.estimate > 1000);
  assert.equal(off.plans[0].lines.find((l) => l.key === 'toimeentulotuki')?.amount ?? 0, 0);
  assert.ok(r.baseline.benefits.detail.toimeentulotuki.amount > 1000);
  const atChange = r.plans[0].lines.find((l) => l.key === 'asumistuki')?.amount ?? 0;
  const ttChange = r.plans[0].lines.find((l) => l.key === 'toimeentulotuki')?.amount ?? 0;
  assert.ok(atChange > 500);
  near(ttChange, -atChange, 0.05);
  near(r.plans[0].byCategory.benefits, 0, 0.05);
});

// --- Study and unemployment across the year (työttömyysturvalaki 2 luku 10 §, yleistukilaki
// 12, 14, 18 ja 24 §, laki yleisestä asumistuesta 8 §, opintotukilaki 11 ja 14 §) ---------------

const renter = (over = {}) => person({ municipality: 'Tampere', housing: { ...person().housing, rent: 450 }, ...over });
const parentsHome = (over = {}) => person({ housing: { ...person().housing, type: 'parents' }, ...over });

test('student all year: no yleistuki in the summer, and no general housing allowance at all', () => {
  const b = benefits(p, renter({ study: 'allYear', aidMonths: null, unemployedMonths: 3 }));
  assert.equal(b.detail.yleistuki.amount, 0);
  assert.equal(b.detail.yleistuki.blockedMonths, 3);
  assert.equal(b.detail.opintotuki.months, 9);
  assert.equal(b.detail.asumistuki.amount, 0);
  assert.equal(b.detail.asumistuki.reason, 'student');
});

test('student all year with study-aid months used up: general housing allowance all year, still no yleistuki', () => {
  const b = benefits(p, renter({ study: 'allYear', aidMonths: 0, unemployedMonths: 3 }));
  assert.equal(b.detail.opintotuki.months, 0);
  assert.equal(b.detail.asumistuki.months, 12);
  assert.equal(b.detail.yleistuki.amount, 0);
});

test('study-aid months running out in March: general housing allowance from April', () => {
  const b = benefits(p, renter({ study: 'allYear', aidMonths: 3 }));
  assert.equal(b.detail.opintotuki.months, 3);
  assert.equal(b.detail.asumistuki.months, 9);
});

test('graduating in spring, then unemployed: yleistuki without waiting period, 7 deductible days', () => {
  const b = benefits(p, renter({ study: 'untilSpring', aidMonths: null, unemployedMonths: 7, noDegree: true }));
  const y = b.detail.yleistuki;
  assert.equal(y.waiting, false);
  assert.equal(y.unpaidDays, 7);
  near(y.amount, 800.02 * (7 - 7 / 21.5), 0.02);
  assert.equal(b.detail.opintotuki.months, 5);
  assert.equal(b.detail.asumistuki.months, 7);
});

test('graduating in spring cannot be unemployed for more than the 7 months after', () => {
  const y = yleistuki(p, renter({ study: 'untilSpring', unemployedMonths: 9 }));
  assert.equal(y.months, 7);
  assert.equal(y.blockedMonths, 2);
});

test('starting in autumn without a degree: 21-week waiting period and 7 deductible days first', () => {
  const b = benefits(p, renter({ study: 'fromAutumn', aidMonths: null, unemployedMonths: 8, noDegree: true }));
  const y = b.detail.yleistuki;
  assert.equal(y.waiting, true);
  assert.equal(y.unpaidDays, 21 * 5 + 7);
  near(y.amount, 800.02 * (8 - 112 / 21.5), 0.02);
  assert.equal(b.detail.opintotuki.months, 4);
  assert.equal(b.detail.asumistuki.months, 8);
});

test('the work condition removes the waiting period; a degree does too', () => {
  const met = yleistuki(p, renter({ unemployedMonths: 6, noDegree: true, workCondition: true }));
  assert.equal(met.waiting, false);
  const degree = yleistuki(p, renter({ unemployedMonths: 6, noDegree: false }));
  assert.equal(degree.unpaidDays, 7);
});

test('unemployed all year: the spell continues from the year before, nothing unpaid', () => {
  const y = yleistuki(p, renter({ unemployedMonths: 12, noDegree: true }));
  assert.equal(y.unpaidDays, 0);
  near(y.amount, 800.02 * 12);
});

test('living with parents without the work condition: 35 % unless parents report income under the limit (Kela)', () => {
  const full = 800.02;
  near(yleistuki(p, parentsHome({ unemployedMonths: 12 })).monthly, 0.35 * full, 0.02);
  near(yleistuki(p, parentsHome({ unemployedMonths: 12, parentsIncome: 2500 * 12 })).monthly, full);
  near(yleistuki(p, parentsHome({ unemployedMonths: 12, parentsIncome: 2606 * 12, parentsChildren: 1 })).monthly, full);
  // Kela: with no other children the tuki falls to 35 % at 3 540 €/kk.
  near(yleistuki(p, parentsHome({ unemployedMonths: 12, parentsIncome: 3540 * 12 })).monthly, 0.35 * full, 0.02);
  near(yleistuki(p, parentsHome({ unemployedMonths: 12, parentsIncome: 3000 * 12 })).monthly, full - 250);
  near(yleistuki(p, parentsHome({ unemployedMonths: 12, workCondition: true })).monthly, full);
});

test('a monthly yleistuki under half the daily amount is not paid', () => {
  const y = yleistuki(p, renter({ unemployedMonths: 12, capitalIncome: 12 * (311 + 2 * 790) }));
  assert.equal(y.monthly, 0);
  assert.equal(y.belowMinimum, true);
});

test('opintoraha living with parents: 43,15 € under 20, 90,85–204,42 € from 20 by parents\' income', () => {
  const ot = (over) => opintotuki(p, parentsHome({ study: 'allYear', ...over }), 'other');
  near(ot({ age: 19 }).monthlyOpintoraha, 43.15);
  near(ot({ age: 22 }).monthlyOpintoraha, 90.85);
  near(ot({ age: 22, parentsIncome: 20000 }).monthlyOpintoraha, 204.42);
  near(ot({ age: 22, parentsIncome: 21800 + 2180 }).monthlyOpintoraha, 90.85 + 102.21);
  near(ot({ age: 22, parentsIncome: 41101 }).monthlyOpintoraha, 90.85);
  assert.equal(ot({ age: 22 }).asumislisa, 0);
  assert.equal(benefits(p, parentsHome({ study: 'allYear' })).detail.asumistuki.amount, 0);
});

// --- Toimeentulotuki month by month (Kela: granted for one month at a time) -------------------

test('toimeentulotuki is computed per month: a spring graduate at their parents\' gets support only in the low-income months', () => {
  const s = parentsHome({ municipality: 'Oulu', age: 22, study: 'untilSpring', aidMonths: null, unemployedMonths: 7 });
  const ben = benefits(p, s);
  const tt = toimeentulotuki(p, s, limits, ben, { total: 0, lines: [] });
  // Spring: opintoraha 90,85 + loan 850 > 431,84, so nothing. June: 7 unpaid days, then 35 % yleistuki.
  assert.equal(tt.calendar.slice(0, 5).every((x) => x === 0), true);
  const june = 431.84 - 280.01 * (1 - 7 / 21.5);
  near(tt.calendar[5], june, 0.02);
  near(tt.calendar[6], 431.84 - 280.01, 0.02);
  assert.equal(tt.supportMonths, 7);
  near(tt.amount, june + 6 * (431.84 - 280.01), 0.1);
});

test('toimeentulotuki with the same income every month equals the old yearly average', () => {
  const s = person({ municipality: 'Helsinki', unemployedMonths: 12, housing: { ...person().housing, rent: 750 } });
  const ben = benefits(p, s);
  const tt = toimeentulotuki(p, s, limits, ben, { total: 0, lines: [] });
  near(tt.amount, 12 * (tt.expenses - tt.income), 0.1);
  assert.equal(tt.supportMonths, 12);
});

test('toimeentulotuki: wages earned while unemployed are counted in the unemployed months only', () => {
  const s = renter({ wage: 12000, unemployedMonths: 6, wageWhileUnemployed: 0 });
  const tt = toimeentulotuki(p, s, limits, benefits(p, s), { total: 0, lines: [] });
  // Working months: 2 000 €/kk wages, no support. Unemployed months (Jul–Dec): support.
  assert.equal(tt.calendar.slice(0, 6).every((x) => x === 0), true);
  assert.ok(tt.calendar[11] > 0);
});

test('toimeentulotuki for a student all year: support only in the summer, flagged as study time without aid', () => {
  const s = renter({ municipality: 'Turku', wage: 0, study: 'allYear', aidMonths: null });
  const tt = toimeentulotuki(p, s, limits, benefits(p, s), { total: 0, lines: [] });
  // Term months: opintoraha + asumislisä + 850 loan cover the expenses. Summer: nothing else.
  assert.deepEqual(tt.calendar.map((x) => x > 0), [false, false, false, false, false, true, true, true, false, false, false, false]);
  near(tt.calendar[6], tt.expenses, 0.01);
  assert.equal(tt.studentNoAidMonths, 3);
  const noSummer = merge(p, { toimeentulotukiStudents: { summerSupport: false } });
  assert.equal(toimeentulotuki(noSummer, s, limits, benefits(noSummer, s), { total: 0, lines: [] }).amount, 0);
});
