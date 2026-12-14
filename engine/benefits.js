// Kela benefits for one adult (with children) over a calendar year: yleistuki,
// yleinen asumistuki, opintoraha with asumislisä, lapsilisä, and perustoimeentulotuki.
// Pure functions. Parameter shapes: data/2027/benefits.json.
//
// situation (from engine/index.js resolveInput):
//   wage                 gross wage €/yr (all months)
//   capitalIncome        €/yr
//   age                  age reached during the year, or undefined
//   children, childrenUnder3, children10to17, singleParent
//   unemployedMonths     months on yleistuki (0–12)
//   wageWhileUnemployed  wages earned during those months, €
//   studyMonths          months of full-time study with opintotuki rights (0–12)
//   housing: { type: 'rent' | 'rightOfOccupancy' | 'ownerShare' | 'ownerHouse' | 'none',
//              rent, waterSeparate, heatingSeparate, heatingRegion ('base' | 'east' | 'north'),
//              maintenance, loanInterest }   (€/month; rent is your own share)
//   assets               deposits and investments counted in the housing allowance and toimeentulotuki, €
//   municipality         name;  aland  boolean

const pos = (x) => Math.max(0, Number(x) || 0);
const cents = (x) => Math.round(x * 100) / 100;
const euros = (x) => Math.round(x);

// Study months are assumed to fall in this order: spring term, autumn term, then summer.
const STUDY_ORDER = [1, 2, 3, 4, 5, 9, 10, 11, 12, 6, 7, 8];

/** The calendar months (1–12) of the first n study months. */
export function studyCalendar(n) {
  return STUDY_ORDER.slice(0, Math.min(12, Math.max(0, Math.round(n)))).sort((a, b) => a - b);
}

/** Months a student is outside the general housing allowance: the study period, including a summer between terms. */
function studentExcludedMonths(studyMonths) {
  const m = Math.min(12, Math.max(0, Math.round(studyMonths)));
  return m <= 5 ? m : Math.min(12, m + 3);
}

/** Housing allowance municipality group: 'aland', a named group, or 'other'. */
export function housingGroup(groups, municipality, aland) {
  if (aland) return 'aland';
  for (const [group, names] of Object.entries(groups)) if (names.includes(municipality)) return group;
  return 'other';
}

function bySize(table, persons, factor = 1) {
  const i = Math.min(persons, table.byPersons.length) - 1;
  return euros((table.byPersons[i] + table.perExtraPerson * Math.max(0, persons - table.byPersons.length)) * factor);
}

// ---------------------------------------------------------------------------------

/** Yleistuki for the unemployed months, €/yr. */
export function yleistuki(p, s) {
  const y = p.yleistuki;
  const months = Math.min(12, pos(s.unemployedMonths));
  if (!months) return { amount: 0, months: 0, monthly: 0 };
  if (s.age !== undefined && (s.age < y.ageFrom || s.age > y.ageTo)) {
    return { amount: 0, months, monthly: 0, note: 'age' };
  }
  const k = p.indexFactors.nationalPension;
  const daily = cents(y.dailyAmount * k);
  const c = s.children;
  const childDaily = c >= 3 ? y.childIncrease.threeOrMore : c === 2 ? y.childIncrease.two : c === 1 ? y.childIncrease.one : 0;
  const full = (daily + cents(childDaily * k)) * y.daysPerMonth;
  // Means test: income other than wages over the threshold, in whole euros a month (17 §).
  const other = Math.floor(pos(s.capitalIncome) / 12);
  const meansCut = y.meansTest.rate * pos(other - y.meansTest.threshold);
  // Adjustment: part of the wages earned while unemployed, above the protected amount.
  const wageMonth = pos(s.wageWhileUnemployed) / months;
  const adjustCut = y.adjustmentRate * pos(wageMonth - y.protectedEarnings);
  const monthly = cents(pos(full - meansCut - adjustCut));
  return { amount: cents(monthly * months), months, monthly, full: cents(full), meansCut: cents(meansCut), adjustCut: cents(adjustCut) };
}

/** Opintoraha, guardian's increase and asumislisä, €/yr. */
export function opintotuki(p, s, group) {
  const o = p.opintotuki;
  const studyMonths = Math.min(12, pos(s.studyMonths));
  if (!studyMonths) return { opintoraha: 0, guardian: 0, asumislisa: 0, months: 0, studyMonths: 0, cancelled: 0 };
  // Annual income limit: fewer support months give a higher limit (Kela, vuositulorajat).
  const income = pos(s.wage) + pos(s.capitalIncome);
  const l = o.incomeLimits;
  const room = 12 * l.perOtherMonth + l.tolerance - income;
  const allowed = Math.max(0, Math.min(studyMonths, Math.floor(room / (l.perOtherMonth - l.perSupportMonth))));
  const months = studyCalendar(studyMonths).slice(0, allowed);

  const k = p.indexFactors.nationalPension;
  const raha = cents(o.opintoraha * k) + o.opintorahaAddition;
  const guardianBase = s.children > 0 ? cents(o.guardianIncrease * k) : 0;
  let guardian = 0;
  for (const month of months) {
    guardian += guardianBase + (s.children > 1 && month >= o.guardianPerExtraChildFromMonth ? o.guardianPerExtraChild * (s.children - 1) : 0);
  }
  // Asumislisä: rent only, not for a student living with their child (they get the general allowance).
  const h = s.housing;
  let lisa = 0;
  if (o.asumislisa.enabled && s.children === 0 && (h.type === 'rent' || h.type === 'rightOfOccupancy')) {
    const cap = o.asumislisa.maxCosts[group] ?? o.asumislisa.maxCosts.other;
    lisa = cents(o.asumislisa.rate * Math.min(pos(h.rent), cap));
  }
  return {
    opintoraha: cents(raha * months.length),
    guardian: cents(guardian),
    asumislisa: cents(lisa * months.length),
    months: months.length,
    studyMonths,
    cancelled: studyMonths - months.length,
    monthlyOpintoraha: raha,
    monthlyAsumislisa: lisa,
  };
}

/** Accepted monthly housing costs before the maximum. */
function housingCosts(a, k, s, persons, maxCost) {
  const h = s.housing;
  const water = h.waterSeparate ? euros(a.water.perPerson * k) * persons : 0;
  const heat = a.heating[h.heatingRegion] ?? a.heating.base;
  const heating = h.heatingSeparate ? euros(heat.first * k) + euros(heat.perExtraPerson * k) * (persons - 1) : 0;
  if (h.type === 'rent' || h.type === 'rightOfOccupancy') return pos(h.rent) + water + heating;
  if (h.type === 'ownerShare') {
    const o = a.owners;
    const maintenance = pos(h.maintenance) + water + heating;
    const maintenanceCap = o.shareMaintenanceCapShare * maxCost;
    const financing = Math.min(
      o.interestShare * pos(h.loanInterest) + o.interestShare * pos(maintenance - maintenanceCap),
      o.financingCapShare * maxCost,
    );
    return Math.min(maintenance, maintenanceCap) + financing;
  }
  if (h.type === 'ownerHouse') {
    const o = a.owners;
    return bySize(o.houseMaintenance, persons, k) + o.interestShare * pos(h.loanInterest);
  }
  return 0;
}

/** Yleinen asumistuki, €/yr. income: monthly average income counted in the allowance. */
export function asumistuki(p, s, group, monthlyIncome, wageMonthly) {
  const a = p.asumistuki;
  const h = s.housing;
  const none = (reason) => ({ amount: 0, months: 0, monthly: 0, reason });
  if (h.type === 'none') return none('housing');
  if ((h.type === 'ownerShare' || h.type === 'ownerHouse') && !a.owners.eligible) return none('owner');

  const eligibleMonths = a.studentsEligible || s.studyMonths <= 0 || s.children > 0
    ? 12 : 12 - studentExcludedMonths(s.studyMonths);
  if (!eligibleMonths) return none('student');

  const k = p.indexFactors.nationalPension;
  const persons = 1 + s.children;
  const aland = group === 'aland';
  const rate = aland ? a.aland.rate : a.rate;
  const share = aland ? a.aland.ownShare : a.ownShare;
  const maxCost = aland
    ? bySize(a.aland.maxCosts, persons, p.indexFactors.housingCosts)
    : bySize(a.maxCosts[group] ?? a.maxCosts.other, persons, p.indexFactors.housingCosts);

  // Assets above the limit count as income: 20 % a year; at the cutoff no allowance at all.
  let assetIncome = 0;
  if (a.assetTest.enabled) {
    if (pos(s.assets) >= a.assetTest.cutoff) return none('assets');
    assetIncome = a.assetTest.rate * pos(s.assets - a.assetTest.thresholdOneAdult) / 12;
  }
  const income = Math.round(pos(monthlyIncome + assetIncome - Math.min(wageMonthly, a.earnedIncomeDeduction)));
  const fullSupportIncome = euros(share.base * k) + euros(share.perAdult * k) + euros(share.perChild * k) * s.children;
  let ownShare = share.rate * pos(income - fullSupportIncome);
  if (ownShare < share.minimum) ownShare = 0;
  const accepted = Math.min(housingCosts(a, k, s, persons, maxCost), maxCost);
  let monthly = cents(rate * pos(accepted - ownShare));
  if (monthly < a.minimumPayment) monthly = 0;
  return { amount: cents(monthly * eligibleMonths), months: eligibleMonths, monthly, accepted: cents(accepted), maxCost, ownShare: cents(ownShare), income };
}

/** Lapsilisä, €/yr. */
export function lapsilisa(p, s) {
  const l = p.lapsilisa;
  let monthly = 0;
  for (let i = 0; i < s.children; i++) monthly += l.byOrder[Math.min(i, l.byOrder.length - 1)];
  monthly += l.under3Supplement * Math.min(s.childrenUnder3, s.children);
  if (s.singleParent) monthly += l.singleParentSupplement * s.children;
  return { amount: cents(monthly * 12), monthly: cents(monthly) };
}

/**
 * Perustoimeentulotuki, €/yr. Last-resort benefit computed after primary benefits and taxes.
 * housingLimits: map of municipality -> { byPersons: [p1..p4], perExtraPerson } (VNA 765/2026).
 * primaryBenefits: return value of benefits(p, s).
 * tax: return value of incomeTax(taxParams, personWithBenefits).
 */
export function toimeentulotuki(p, s, housingLimits, primaryBenefits, tax) {
  const t = p.toimeentulotuki;
  const zero = (reason) => ({
    amount: 0, monthly: 0, basicAmount: 0, acceptedHousing: 0, housingCapped: false,
    maxHousing: 0, water: 0, expenses: 0, income: 0, earnedDeduction: 0, studentLoan: 0,
    assetsDeducted: 0, reason,
  });
  if (!t) return zero('disabled');
  if (s.aland) return zero('aland');
  const limit = housingLimits?.[s.municipality];
  if (!limit) return zero('noHousingLimits');

  const persons = 1 + s.children;
  const b = t.basicAmounts;

  // Adult basic amount + children ordered oldest-first (10–17 first, then under 10).
  const adultBasic = s.singleParent ? b.singleParent
    : (s.housing.type === 'none' && s.children === 0) ? b.adultWithParents
      : b.single;
  const olderCount = Math.min(s.children, Math.floor(pos(s.children10to17)));
  let childBasic = 0;
  for (let i = 0; i < s.children; i++) {
    const table = i < olderCount ? b.child10to17 : b.childUnder10;
    childBasic += table[Math.min(i, table.length - 1)];
  }
  const basicAmount = cents(adultBasic + childBasic);

  // Acceptable housing expenses: capped by municipal limit (VNA 765/2026), plus separate water up to 30 €/person.
  const h = s.housing;
  const maxHousing = bySize(limit, persons, 1);
  const a = p.asumistuki;
  const heat = a.heating[h.heatingRegion] ?? a.heating.base;
  const heating = h.heatingSeparate ? heat.first + heat.perExtraPerson * (persons - 1) : 0;
  let rawCapped = 0;
  if (h.type === 'rent' || h.type === 'rightOfOccupancy') rawCapped = pos(h.rent) + heating;
  else if (h.type === 'ownerShare') rawCapped = pos(h.maintenance) + pos(h.loanInterest) + heating;
  else if (h.type === 'ownerHouse') rawCapped = bySize(a.owners.houseMaintenance, persons, 1) + pos(h.loanInterest);
  const cappedHousing = Math.min(rawCapped, maxHousing);
  const water = h.type !== 'none' && h.waterSeparate ? t.waterMaxPerPerson * persons : 0;
  const acceptedHousing = cents(cappedHousing + water);
  const expenses = cents(basicAmount + acceptedHousing);

  // Net monthly income: net wages + capital + taxable benefits + non-taxable benefits + mandatory student loan.
  const grossWage = pos(s.wage);
  const grossCapital = pos(s.capitalIncome);
  const taxableBen = pos(primaryBenefits.taxable);
  const taxTotal = pos(tax.total);
  const netTaxableMonthly = pos(grossWage + grossCapital + taxableBen - taxTotal) / 12;

  // Earned income deduction (ansiotulovähennys, 11 §) applies only to net wages.
  let earnedDeduction = 0;
  if (grossWage > 0 && t.earnedIncomeDeduction > 0) {
    const lineAmt = (key) => tax.lines.find((l) => l.key === key)?.amount ?? 0;
    const capitalTax = lineAmt('capitalTax');
    const earnedTax = pos(taxTotal - capitalTax);
    const wageDirect = lineAmt('pension') + lineAmt('unemployment') + lineAmt('dailyAllowance');
    const sharedEarnedTax = pos(earnedTax - wageDirect);
    const wageShare = grossWage / (grossWage + taxableBen);
    const netWageMonthly = pos(grossWage - wageDirect - sharedEarnedTax * wageShare) / 12;
    earnedDeduction = cents(Math.min(t.earnedIncomeDeduction, netWageMonthly));
  }

  const d = primaryBenefits.detail;
  const nonTaxableAnnual = pos(d.asumistuki.amount) + pos(d.opintotuki.asumislisa)
    + (t.lapsilisaExempt ? 0 : pos(d.lapsilisa.amount));
  const studentLoanAnnual = t.studentLoanPerMonth * pos(d.opintotuki.months);
  const studentLoan = cents(studentLoanAnnual / 12);
  const incomeAnnual = pos(pos(grossWage + grossCapital + taxableBen - taxTotal) - earnedDeduction * 12 + nonTaxableAnnual + studentLoanAnnual);
  const income = cents(incomeAnnual / 12);

  const annualBeforeAssets = cents(pos(expenses * 12 - incomeAnnual));
  const assets = pos(s.assets);
  const assetsDeducted = cents(Math.min(annualBeforeAssets, assets));
  const amount = cents(pos(annualBeforeAssets - assets));
  const monthly = cents(amount / 12);

  return {
    amount,
    monthly,
    basicAmount,
    acceptedHousing,
    housingCapped: rawCapped > maxHousing,
    maxHousing,
    water: cents(water),
    expenses,
    income,
    earnedDeduction,
    studentLoan,
    assetsDeducted,
    reason: amount > 0 ? null : assetsDeducted > 0 ? 'assets' : 'income',
  };
}

/**
 * All modelled benefits for the year.
 * Returns { lines: [{ key, amount, taxable }], taxable, total, detail }.
 */
export function benefits(p, s) {
  const group = housingGroup(p.asumistuki.municipalityGroups, s.municipality, s.aland);
  const studentGroup = housingGroup(p.opintotuki.asumislisa.municipalityGroups, s.municipality, s.aland);
  const y = yleistuki(p, s);
  const o = opintotuki(p, s, studentGroup === 'aland' ? 'other' : studentGroup);
  // Income counted in the housing allowance: wages, capital income, yleistuki and opintoraha
  // (not the guardian's increase, asumislisä or lapsilisä), as a monthly average over the year.
  const monthlyIncome = (pos(s.wage) + pos(s.capitalIncome) + y.amount + o.opintoraha) / 12;
  const at = asumistuki(p, s, group, monthlyIncome, pos(s.wage) / 12);
  const ll = lapsilisa(p, s);
  const lines = [
    { key: 'yleistuki', amount: y.amount, taxable: true },
    { key: 'opintoraha', amount: cents(o.opintoraha + o.guardian), taxable: true },
    { key: 'asumislisa', amount: o.asumislisa, taxable: false },
    { key: 'asumistuki', amount: at.amount, taxable: false },
    { key: 'lapsilisa', amount: ll.amount, taxable: false },
  ];
  const taxable = cents(lines.filter((l) => l.taxable).reduce((t, l) => t + l.amount, 0));
  const total = cents(lines.reduce((t, l) => t + l.amount, 0));
  return { lines, taxable, total, detail: { group, yleistuki: y, opintotuki: o, asumistuki: at, lapsilisa: ll } };
}
