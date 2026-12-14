// Benefits checked against Kela's published examples and limits (see the source ids).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { benefits, yleistuki, opintotuki, asumistuki, lapsilisa, housingGroup, studyCalendar } from '../engine/benefits.js';
import { values, merge } from '../engine/params.js';

const file = JSON.parse(await readFile(new URL('../data/2027/benefits.json', import.meta.url), 'utf8'));
const p = values(file);

const person = (over = {}) => ({
  wage: 0, capitalIncome: 0, age: 35, children: 0, childrenUnder3: 0, singleParent: false,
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
