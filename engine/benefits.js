// Kela benefits for one adult (with children) over a calendar year: yleistuki,
// yleinen asumistuki, opintoraha with asumislisä, lapsilisä, and perustoimeentulotuki.
// Pure functions. Parameter shapes: data/2027/benefits.json.
//
// situation (from engine/index.js resolveInput):
//   wage                 gross wage €/yr (all months)
//   capitalIncome        €/yr
//   age                  age reached during the year, or undefined
//   children, childrenUnder3, children10to17, singleParent
//   study                'none' | 'allYear' | 'untilSpring' | 'fromAutumn' (higher-education studies)
//   aidMonths            opintotuki months available in the year (null = all term months; 0 = used up)
//   unemployedMonths     months as an unemployed job seeker outside studies (0–12)
//   wageWhileUnemployed  wages earned during those months, €
//   noDegree             no vocational or higher-education degree (yleistuki waiting period)
//   workCondition        the work condition of the unemployment security act is met
//   parentsIncome        parents' combined gross income €/yr, or null if not given
//   parentsChildren      parents' other minor children living in the same household
//   housing: { type: 'rent' | 'rightOfOccupancy' | 'ownerShare' | 'ownerHouse' | 'parents' | 'none',
//              rent, waterSeparate, heatingSeparate, heatingRegion ('base' | 'east' | 'north'),
//              maintenance, loanInterest }   (€/month; rent is your own share)
//   assets               deposits and investments counted in the housing allowance and toimeentulotuki, €
//   municipality         name;  aland  boolean
//   studyMonths          older input: n months of study (≤ 5 = graduating in spring, more = all year)

const pos = (x) => Math.max(0, Number(x) || 0);
const cents = (x) => Math.round(x * 100) / 100;
const euros = (x) => Math.round(x);
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

// Study-aid months are used in this order: spring term, autumn term, then summer.
const STUDY_ORDER = [1, 2, 3, 4, 5, 9, 10, 11, 12, 6, 7, 8];

/** The calendar months (1–12) of the first n study months of a year of study. */
export function studyCalendar(n) {
  return STUDY_ORDER.slice(0, Math.min(12, Math.max(0, Math.round(n)))).sort((a, b) => a - b);
}

/**
 * The year's study pattern: the months the person is a full-time student, the months
 * they can draw opintotuki in, and in which order.
 */
export function studyPlan(s, autumnFrom = 9) {
  let pattern = s.study;
  let aid = s.aidMonths;
  if (!pattern) {
    // Older input: a plain number of study months.
    const n = Math.min(12, Math.round(pos(s.studyMonths)));
    pattern = n === 0 ? 'none' : n <= 5 ? 'untilSpring' : 'allYear';
    aid = n;
  }
  const plans = {
    none: { student: [], terms: [] },
    allYear: { student: range(1, 12), terms: STUDY_ORDER },
    untilSpring: { student: range(1, 5), terms: range(1, 5) },
    fromAutumn: { student: range(autumnFrom, 12), terms: range(autumnFrom, 12) },
  };
  const plan = plans[pattern] ?? plans.none;
  const standard = pattern === 'allYear' ? 9 : plan.terms.length;
  const available = aid === null || aid === undefined || aid === '' ? standard : Math.round(pos(aid));
  const aidCalendar = plan.terms.slice(0, Math.min(available, plan.terms.length)).sort((a, b) => a - b);
  return { pattern: plans[pattern] ? pattern : 'none', studentMonths: plan.student, aidCalendar };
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

/**
 * Yleistuki for the unemployed months, €/yr. A full-time student has no right to it,
 * also not in the summer between terms (työttömyysturvalaki 2 luku 10 §).
 */
export function yleistuki(p, s) {
  const y = p.yleistuki;
  const e = p.yleistukiEligibility;
  const plan = studyPlan(s, p.studentUnemployment.autumnTermFromMonth);
  const available = p.studentUnemployment.blocked ? 12 - plan.studentMonths.length : 12;
  const asked = Math.min(12, Math.round(pos(s.unemployedMonths)));
  const months = Math.min(asked, available);
  const blockedMonths = asked - months;
  const zero = (note) => ({ amount: 0, months, monthly: 0, paidMonths: 0, unpaidDays: 0, blockedMonths, note });
  if (!months) return zero(blockedMonths ? 'student' : undefined);
  if (s.age !== undefined && (s.age < y.ageFrom || s.age > y.ageTo)) return zero('age');

  const k = p.indexFactors.nationalPension;
  const daily = cents(y.dailyAmount * k);
  const c = s.children;
  const childDaily = c >= 3 ? y.childIncrease.threeOrMore : c === 2 ? y.childIncrease.two : c === 1 ? y.childIncrease.one : 0;
  const full = (daily + cents(childDaily * k)) * y.daysPerMonth;
  // Means test: income other than wages over the threshold, in whole euros a month (17 §).
  const other = Math.floor(pos(s.capitalIncome) / 12);
  const meansCut = y.meansTest.rate * pos(other - y.meansTest.threshold);
  const base = pos(full - meansCut);
  // Living with parents without the work condition: 35 %, unless the parents' income is low (18 §).
  let parentCut = 0;
  let partial = false;
  if (s.housing?.type === 'parents' && !s.workCondition) {
    const pr = e.parents;
    const limit = pr.incomeLimit + pr.perChild * Math.floor(pos(s.parentsChildren));
    const given = s.parentsIncome !== null && s.parentsIncome !== undefined && s.parentsIncome !== '';
    const parentsMonthly = given ? Math.floor(pos(s.parentsIncome) / 12) : Infinity;
    const floor = pr.floorShare * base;
    const reduced = Math.max(floor, base - pr.rate * pos(parentsMonthly - limit));
    parentCut = base - reduced;
    partial = reduced === floor && parentCut > 0;
  }
  // Adjustment: part of the wages earned while unemployed, above the protected amount.
  const wageMonth = pos(s.wageWhileUnemployed) / months;
  const adjustCut = y.adjustmentRate * pos(wageMonth - y.protectedEarnings);
  let monthly = cents(pos(base - parentCut - adjustCut));
  // A monthly payment under half the daily basic amount is not paid (24 §).
  const belowMinimum = monthly > 0 && monthly < e.minimumPaymentShareOfDaily * daily;
  if (belowMinimum) monthly = 0;

  // Unpaid days at the start of a spell beginning in the year: 7 deductible days (14 §),
  // and without a degree or the work condition a 21-week waiting period first (12 §).
  // Unemployed all year: the spell is taken to continue from the year before.
  const continues = months === 12;
  const waiting = !continues && Boolean(s.noDegree) && !s.workCondition && plan.pattern !== 'untilSpring';
  const unpaidDays = continues ? 0 : e.deductibleDays + (waiting ? e.waitingWeeks * e.daysPerWeek : 0);
  const paidMonths = Math.max(0, months - unpaidDays / y.daysPerMonth);
  return {
    amount: cents(monthly * paidMonths),
    months,
    paidMonths: Math.round(paidMonths * 100) / 100,
    unpaidDays: Math.min(unpaidDays, Math.round(months * y.daysPerMonth)),
    waiting,
    blockedMonths,
    monthly,
    full: cents(full),
    meansCut: cents(meansCut),
    parentCut: cents(parentCut),
    partial,
    adjustCut: cents(adjustCut),
    belowMinimum,
  };
}

/** Monthly opintoraha of a student living with their parents (opintotukilaki 11 §), before indexing. */
function opintorahaWithParents(w, age, parentsIncome) {
  const young = age !== undefined && age < 20;
  const base = young ? w.under20 : w.from20;
  const raise = young ? w.raiseUnder20 : w.raiseFrom20;
  if (parentsIncome === null || parentsIncome === undefined || parentsIncome === '') return base;
  const inc = pos(parentsIncome);
  if (inc > w.parentIncomeCutoff) return base;
  const steps = Math.floor(pos(inc - w.parentIncomeLimit) / w.parentIncomeStep);
  return base + cents(raise * Math.max(0, 1 - w.stepCut * steps));
}

/** Opintoraha, guardian's increase and asumislisä, €/yr. */
export function opintotuki(p, s, group) {
  const o = p.opintotuki;
  const plan = studyPlan(s, p.studentUnemployment.autumnTermFromMonth);
  const aidMonths = plan.aidCalendar.length;
  if (!aidMonths) return { opintoraha: 0, guardian: 0, asumislisa: 0, months: 0, studyMonths: 0, cancelled: 0, pattern: plan.pattern };
  // Annual income limit: fewer support months give a higher limit (Kela, vuositulorajat).
  const income = pos(s.wage) + pos(s.capitalIncome);
  const l = o.incomeLimits;
  const room = 12 * l.perOtherMonth + l.tolerance - income;
  const allowed = Math.max(0, Math.min(aidMonths, Math.floor(room / (l.perOtherMonth - l.perSupportMonth))));
  const months = plan.aidCalendar.slice(0, allowed);

  const k = p.indexFactors.nationalPension;
  const h = s.housing;
  const withParents = h.type === 'parents' && s.children === 0;
  const perMonth = withParents ? opintorahaWithParents(p.opintorahaWithParents, s.age, s.parentsIncome) : o.opintoraha;
  const raha = cents(perMonth * k) + o.opintorahaAddition;
  const guardianBase = s.children > 0 ? cents(o.guardianIncrease * k) : 0;
  let guardian = 0;
  for (const month of months) {
    guardian += guardianBase + (s.children > 1 && month >= o.guardianPerExtraChildFromMonth ? o.guardianPerExtraChild * (s.children - 1) : 0);
  }
  // Asumislisä: rent only; not for a student living with their parent or their child (14 §).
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
    studyMonths: aidMonths,
    cancelled: aidMonths - months.length,
    monthlyOpintoraha: raha,
    monthlyAsumislisa: lisa,
    withParents,
    pattern: plan.pattern,
  };
}

/**
 * Months a student is outside the general housing allowance: while entitled to asumislisä
 * (a renter without children who still has study-aid months), including the summer
 * between terms and months whose aid is cancelled for income (laki yleisestä asumistuesta 8 §).
 */
export function studentExcludedMonths(p, s) {
  if (p.asumistuki.studentsEligible || !p.studentHousing.asumislisaExcludesAsumistuki) return 0;
  const h = s.housing;
  const entitled = p.opintotuki.asumislisa.enabled && s.children === 0 && (h.type === 'rent' || h.type === 'rightOfOccupancy');
  if (!entitled) return 0;
  const plan = studyPlan(s, p.studentUnemployment.autumnTermFromMonth);
  if (!plan.aidCalendar.length) return 0;
  const last = Math.max(...plan.aidCalendar);
  return plan.studentMonths.filter((m) => m <= last).length;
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
  if (h.type === 'none' || h.type === 'parents') return none('housing');
  if ((h.type === 'ownerShare' || h.type === 'ownerHouse') && !a.owners.eligible) return none('owner');

  const eligibleMonths = 12 - studentExcludedMonths(p, s);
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
    : (s.housing.type === 'parents' && s.children === 0) ? b.adultWithParents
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
  const water = h.type !== 'none' && h.type !== 'parents' && h.waterSeparate ? t.waterMaxPerPerson * persons : 0;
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
