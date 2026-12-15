// Kela benefits for one adult (with children) over a calendar year: yleistuki,
// yleinen asumistuki, eläkkeensaajan asumistuki, opintoraha with asumislisä, lapsilisä,
// and perustoimeentulotuki.
// Pure functions. Parameter shapes: data/2027/benefits.json.
//
// situation (from engine/index.js resolveInput):
//   wage                 gross wage €/yr (all months)
//   pension              gross pensions €/yr (old-age or full disability pension, incl. Kela's)
//   partialPension       the pension is only a partial disability pension or a partial early
//                        old-age pension (no pensioners' housing allowance; no bar on other benefits)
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
//              maintenance, loanInterest,   (€/month; rent is your own share)
//              area, builtBefore1974 }      (m² and building age, for the pensioners' allowance)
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

/** A 12-month calendar (index 0 = January) with amount in the given months (1–12). */
function calendarOf(months, amountFor) {
  const cal = Array(12).fill(0);
  for (const m of months) cal[m - 1] = amountFor(m);
  return cal;
}

/**
 * The calendar months of unemployment. They fall outside studies: right after graduating
 * in spring, or right before starting in the autumn; otherwise at the end of the year.
 */
export function unemploymentCalendar(plan, n) {
  const free = range(1, 12).filter((m) => !plan.studentMonths.includes(m));
  const k = Math.min(n, free.length);
  return plan.pattern === 'untilSpring' ? free.slice(0, k) : free.slice(free.length - k);
}

/** A pension that bars unemployment benefit and study aid and gives the pensioners' housing allowance. */
export function fullPension(s) {
  return pos(s.pension) > 0 && !s.partialPension;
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
  const zero = (note) => ({ amount: 0, months, monthly: 0, paidMonths: 0, unpaidDays: 0, blockedMonths, note, calendar: Array(12).fill(0), unemployedCalendar: unemploymentCalendar(plan, months) });
  if (!months) return zero(blockedMonths ? 'student' : undefined);
  if (p.pensionUnemployment?.blocked && fullPension(s)) return zero('pension');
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
  // Month by month: the unpaid days fall in the first months of the spell.
  const unemployedCalendar = unemploymentCalendar(plan, months);
  let unpaidLeft = unpaidDays;
  const calendar = calendarOf(unemployedCalendar, () => {
    const unpaid = Math.min(unpaidLeft, y.daysPerMonth);
    unpaidLeft -= unpaid;
    return monthly * (1 - unpaid / y.daysPerMonth);
  });
  return {
    calendar,
    unemployedCalendar,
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
  const aidMonths = p.pensionStudy?.blocked && fullPension(s) ? 0 : plan.aidCalendar.length;
  if (!aidMonths) {
    const empty = Array(12).fill(0);
    const pensionBlocked = plan.aidCalendar.length > 0;
    return { opintoraha: 0, guardian: 0, asumislisa: 0, months: 0, studyMonths: 0, cancelled: 0, pattern: plan.pattern, aidCalendar: [], calendar: empty, asumislisaCalendar: empty, pensionBlocked };
  }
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
  const guardianFor = (month) => guardianBase + (s.children > 1 && month >= o.guardianPerExtraChildFromMonth ? o.guardianPerExtraChild * (s.children - 1) : 0);
  let guardian = 0;
  for (const month of months) guardian += guardianFor(month);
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
    aidCalendar: months,
    calendar: calendarOf(months, (m) => raha + guardianFor(m)),
    asumislisaCalendar: calendarOf(months, () => lisa),
    pattern: plan.pattern,
  };
}

/**
 * Months a student is outside the general housing allowance: while entitled to asumislisä
 * (a renter without children who still has study-aid months), including the summer
 * between terms and months whose aid is cancelled for income (laki yleisestä asumistuesta 8 §).
 */
export function studentExcludedMonths(p, s) {
  if (p.asumistuki.studentsEligible || !p.studentHousing.asumislisaExcludesAsumistuki) return [];
  const h = s.housing;
  const entitled = p.opintotuki.asumislisa.enabled && s.children === 0 && (h.type === 'rent' || h.type === 'rightOfOccupancy');
  if (!entitled) return [];
  const plan = studyPlan(s, p.studentUnemployment.autumnTermFromMonth);
  if (!plan.aidCalendar.length) return [];
  const last = Math.max(...plan.aidCalendar);
  return plan.studentMonths.filter((m) => m <= last);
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
  const none = (reason) => ({ amount: 0, months: 0, monthly: 0, reason, calendar: Array(12).fill(0) });
  if (h.type === 'none' || h.type === 'parents') return none('housing');
  if (pensionerHousingEligible(p, s)) return none('pensioner');
  if ((h.type === 'ownerShare' || h.type === 'ownerHouse') && !a.owners.eligible) return none('owner');

  const excluded = studentExcludedMonths(p, s);
  const eligible = range(1, 12).filter((m) => !excluded.includes(m));
  const eligibleMonths = eligible.length;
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
  return { amount: cents(monthly * eligibleMonths), months: eligibleMonths, monthly, calendar: calendarOf(eligible, () => monthly), accepted: cents(accepted), maxCost, ownShare: cents(ownShare), income };
}

/**
 * Whether the household gets the pensioners' housing allowance instead of the general one:
 * a pensioner living alone. A household with children gets the general allowance.
 */
export function pensionerHousingEligible(p, s) {
  if (!p.pensionerHousing || !fullPension(s)) return false;
  if (p.pensionerHousingEligibility?.onlyPensionersHousehold && s.children > 0) return false;
  return true;
}

/** Pensioners' housing allowance municipality group for the maximum housing costs. */
function pensionerGroup(c, municipality) {
  for (const [group, names] of Object.entries(c.groups)) if (names.includes(municipality)) return group;
  return 'other';
}

function heatingGroup(c, municipality) {
  for (const [group, names] of Object.entries(c.heatingGroups)) if (names.includes(municipality)) return group;
  return 'g3';
}

/**
 * Eläkkeensaajan asumistuki, €/yr (laki 571/2007). 85 % of accepted housing costs (up to the
 * municipality's maximum) less the basic own share and 43,5 % of yearly income above the limit.
 */
export function pensionerHousing(p, s) {
  const none = (reason) => ({ amount: 0, monthly: 0, months: 0, reason, calendar: Array(12).fill(0) });
  const e = p.pensionerHousing;
  if (!e) return none('disabled');
  if (!pos(s.pension)) return none('noPension');
  if (s.partialPension) return none('partialPension');
  if (!pensionerHousingEligible(p, s)) return none('children');
  const h = s.housing;
  if (h.type === 'none' || h.type === 'parents') return none('housing');

  const k = p.indexFactors.nationalPension;
  const c = p.pensionerHousingCosts;
  const old = Boolean(h.builtBefore1974);
  const age = old ? 'before1974' : 'from1974';
  const area = Math.min(pos(h.area) || c.reasonableArea, c.reasonableArea);
  const heatRate = c.heating[heatingGroup(c, s.municipality)][age];
  const house = h.type === 'ownerHouse';
  const heating = h.heatingSeparate || house ? cents(area * cents(heatRate * k)) : 0;
  const water = h.waterSeparate || house ? cents(c.water * k) : 0;
  let costs = 0;
  if (h.type === 'rent' || h.type === 'rightOfOccupancy') costs = pos(h.rent) + water + heating;
  else if (h.type === 'ownerShare') costs = pos(h.maintenance) + pos(h.loanInterest) + water + heating;
  else if (house) costs = heating + water + cents(c.houseMaintenance[age] * k) + pos(h.loanInterest);
  const group = pensionerGroup(c, s.municipality);
  const maxCost = euros(c.maxCosts[group] * k);
  const accepted = Math.min(cents(costs) * 12, maxCost);

  // Yearly gross income: pensions, wages (less any earned income deduction), capital income
  // above the small-interest limit, and a share of assets above the limit.
  const as = p.pensionerHousingAssets;
  const wageDeduction = Math.min(pos(s.wage) / 12, pos(p.pensionerHousingEarnedIncome?.deduction)) * 12;
  const capital = pos(s.capitalIncome) > e.capitalIncomeFrom ? pos(s.capitalIncome) : 0;
  const netAssets = pos(pos(s.assets) - as.depositAllowance);
  const assetIncome = as.rate * pos(netAssets - (as.indexed ? euros(as.threshold * k) : as.threshold));
  const income = euros(pos(s.pension) + pos(s.wage) - wageDeduction + capital + assetIncome);

  const baseMonthly = cents(e.baseOwnShare * k / 12);
  const limit = euros(e.incomeLimit * k);
  const extraMonthly = cents(e.extraOwnShareRate * pos(income - limit) / 12);
  let monthly = cents(e.rate * pos(accepted / 12 - baseMonthly - extraMonthly));
  if (monthly < cents(e.minimumPayment * k)) monthly = 0;
  return {
    amount: cents(monthly * 12), monthly, months: monthly > 0 ? 12 : 0,
    calendar: Array(12).fill(monthly),
    costs: cents(costs), accepted: cents(accepted / 12), maxCost: cents(maxCost / 12), group,
    heating, water, area: heating ? area : 0,
    income, assetIncome: euros(assetIncome), limit, baseOwnShare: baseMonthly, extraOwnShare: extraMonthly,
    reason: monthly > 0 ? null : 'income',
  };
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

  // Income month by month (Kela grants toimeentulotuki for one month at a time and counts the
  // income of that month): net wages + capital + taxable benefits + non-taxable benefits + student loan.
  const grossWage = pos(s.wage);
  const grossCapital = pos(s.capitalIncome);
  const taxableBen = pos(primaryBenefits.taxable);
  const taxTotal = pos(tax.total);
  const grossPension = pos(s.pension);
  const grossTaxable = grossWage + grossCapital + taxableBen + grossPension;
  // Taxes are shared over the months in proportion to taxable income.
  const netShare = grossTaxable > 0 ? pos(grossTaxable - taxTotal) / grossTaxable : 0;

  // Earned income deduction (ansiotulovähennys, 11 §) applies only to net wages.
  let netWageAnnual = 0;
  if (grossWage > 0) {
    const lineAmt = (key) => tax.lines.find((l) => l.key === key)?.amount ?? 0;
    const capitalTax = lineAmt('capitalTax');
    const earnedTax = pos(taxTotal - capitalTax);
    const wageDirect = lineAmt('pension') + lineAmt('unemployment') + lineAmt('dailyAllowance');
    const sharedEarnedTax = pos(earnedTax - wageDirect);
    const wageShare = grossWage / (grossWage + taxableBen + grossPension);
    netWageAnnual = pos(grossWage - wageDirect - sharedEarnedTax * wageShare);
  }

  // Wages: those earned while unemployed fall in the unemployed months, the rest evenly in the others.
  const d = primaryBenefits.detail;
  const unemployed = d.yleistuki.unemployedCalendar ?? [];
  const wageWhileUnemployed = Math.min(grossWage, pos(s.wageWhileUnemployed));
  const wageFor = (m) => (unemployed.includes(m)
    ? (unemployed.length ? wageWhileUnemployed / unemployed.length : 0)
    : (12 - unemployed.length ? (grossWage - wageWhileUnemployed) / (12 - unemployed.length) : 0));
  const zeros = Array(12).fill(0);
  const ytCal = d.yleistuki.calendar ?? zeros;
  const otCal = d.opintotuki.calendar ?? zeros;
  const lisaCal = d.opintotuki.asumislisaCalendar ?? zeros;
  const atCal = d.asumistuki.calendar ?? zeros;
  const eatCal = d.pensionerHousing?.calendar ?? zeros;
  const aidMonths = d.opintotuki.aidCalendar ?? [];
  const lapsilisaMonthly = t.lapsilisaExempt ? 0 : pos(d.lapsilisa.amount) / 12;

  const months = [];
  for (let m = 1; m <= 12; m++) {
    const wage = wageFor(m);
    const taxableMonth = wage + grossCapital / 12 + grossPension / 12 + ytCal[m - 1] + otCal[m - 1];
    const netWage = grossWage > 0 ? netWageAnnual * (wage / grossWage) : 0;
    const deduction = t.earnedIncomeDeduction > 0 ? Math.min(t.earnedIncomeDeduction, netWage) : 0;
    const loan = aidMonths.includes(m) ? t.studentLoanPerMonth : 0;
    const income = pos(taxableMonth * netShare - deduction + atCal[m - 1] + eatCal[m - 1] + lisaCal[m - 1] + lapsilisaMonthly + loan);
    months.push({ income, deduction, loan, support: pos(expenses - income) });
  }
  // Months of study without study aid: the summer between terms, or aid months used up.
  const studentMonths = studyPlan(s, p.studentUnemployment.autumnTermFromMonth).studentMonths;
  const studentNoAid = studentMonths.filter((m) => !aidMonths.includes(m));
  if (p.toimeentulotukiStudents && !p.toimeentulotukiStudents.summerSupport) {
    for (const m of studentNoAid) months[m - 1].support = 0;
  }
  // A yearly pool, if the monthly rule is switched off: income and expenses as yearly averages.
  if (p.toimeentulotukiMonthly && !p.toimeentulotukiMonthly.monthly) {
    const avg = months.reduce((acc, x) => acc + x.income, 0) / 12;
    for (const x of months) x.support = pos(expenses - avg);
  }
  const sum = (key) => months.reduce((acc, x) => acc + x[key], 0);
  const earnedDeduction = cents(sum('deduction') / 12);
  const studentLoan = cents(sum('loan') / 12);
  const income = cents(sum('income') / 12);

  const annualBeforeAssets = cents(sum('support'));
  const assets = pos(s.assets);
  const assetsDeducted = cents(Math.min(annualBeforeAssets, assets));
  const amount = cents(pos(annualBeforeAssets - assets));
  const monthly = cents(amount / 12);
  const supportMonths = months.filter((x) => x.support > 0.005).length;
  const studentNoAidMonths = studentNoAid.filter((m) => months[m - 1].support > 0.005).length;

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
    supportMonths,
    studentNoAidMonths,
    studentLoanPerMonth: studentLoan ? t.studentLoanPerMonth : 0,
    calendar: months.map((x) => cents(x.support)),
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
  // Pensions count in full (a pensioner with children gets the general allowance).
  const monthlyIncome = (pos(s.wage) + pos(s.pension) + pos(s.capitalIncome) + y.amount + o.opintoraha) / 12;
  const at = asumistuki(p, s, group, monthlyIncome, pos(s.wage) / 12);
  const eat = pensionerHousing(p, s);
  const ll = lapsilisa(p, s);
  const lines = [
    { key: 'yleistuki', amount: y.amount, taxable: true },
    { key: 'opintoraha', amount: cents(o.opintoraha + o.guardian), taxable: true },
    { key: 'asumislisa', amount: o.asumislisa, taxable: false },
    { key: 'asumistuki', amount: at.amount, taxable: false },
    { key: 'pensionerHousing', amount: eat.amount, taxable: false },
    { key: 'lapsilisa', amount: ll.amount, taxable: false },
  ];
  const taxable = cents(lines.filter((l) => l.taxable).reduce((t, l) => t + l.amount, 0));
  const total = cents(lines.reduce((t, l) => t + l.amount, 0));
  return { lines, taxable, total, detail: { group, yleistuki: y, opintotuki: o, asumistuki: at, pensionerHousing: eat, lapsilisa: ll } };
}
