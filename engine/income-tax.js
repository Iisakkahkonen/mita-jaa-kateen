// Earned and capital income tax for one person, one year. Pure function of
// (params, person). Mirrors the order of Vero's withholding decision for 2027
// (sources/vero-ennakonpidatys-2027): income -> deductions -> taxable income ->
// taxes -> credits.
//
// params: plain values (see engine/params.js), keyed as in data/<year>/income-tax.json
// person: {
//   wage             gross wage €/yr, including taxable value of fringe benefits
//                    other than an employer bicycle benefit
//   bikeBenefit      value of an employer bicycle benefit €/yr (taxable unless tax-free)
//   birthYear        year of birth; omitted = an adult of working age (all contributions,
//                    no age-based raises)
//   unionFee         trade union membership fees €/yr (deductible only if the rules say so)
//   unemploymentFundFee  unemployment fund (kassa) fees €/yr
//   longTermUnemployedStartingWork  started a job in the tax year after at least 12 months
//                    of unemployment (only some plans give a credit for this)
//   taxableBenefits  taxable social benefits €/yr (e.g. yleistuki, opintoraha)
//   pension          gross pension income €/yr (earnings-related, national and guarantee pensions)
//   capitalIncome    net capital income €/yr
//   municipalRate    fraction, e.g. 0.053
//   churchRate       fraction, 0 if not a member
//   aland            true for Åland residents
//   commuteKm        km per year between home and work by own car (0 = none)
//   children         minor children the person is a guardian of
//   soleGuardianChildren  of those, children whose only guardian the person is
//   householdWork    labour share (€/yr, incl. VAT) of ordinary household/renovation work bought from a company
//   householdCareWork labour share (€/yr, incl. VAT) of care/nursing work bought from a company
// }
//
// Returns { lines, total } where each line is { key, amount, params } and amount
// is the € the person pays (credits are negative). Lines sum to total.

const round2 = (x) => Math.round(x * 100) / 100;
const pos = (x) => Math.max(0, x);

export function scaleTax(scale, income, rateReduction = 0) {
  if (income <= 0) return 0;
  let bracket = scale[0];
  for (const b of scale) if (income >= b.from) bracket = b;
  if (!rateReduction) return bracket.taxAtFrom + (income - bracket.from) * bracket.rate;
  // Åland: every rate is lowered, so rebuild the cumulative amounts.
  let tax = 0;
  for (let i = 0; i < scale.length; i += 1) {
    const lo = scale[i].from;
    const hi = i + 1 < scale.length ? scale[i + 1].from : Infinity;
    if (income <= lo) break;
    tax += (Math.min(income, hi) - lo) * pos(scale[i].rate - rateReduction);
  }
  return tax;
}

function basicDeduction({ max, phaseOutRate }, income) {
  if (income <= 0) return 0;
  return Math.min(income, pos(max - phaseOutRate * pos(income - max)));
}

// Age reached during the tax year, or null when unknown.
function ageInYear(p, person) {
  return person.birthYear ? p.ageLimits.taxYear - person.birthYear : null;
}

function within(age, { fromAge = -Infinity, toAge = Infinity }) {
  return age === null || (age >= fromAge && age <= (toAge ?? Infinity));
}

function pensionAge(limits, age, birthYear) {
  if (age === null) return true;
  const rule = limits.untilAgeByBirthYear.find((r) => r.bornUpTo === null || birthYear <= r.bornUpTo);
  return age >= limits.fromAge && age <= rule.age;
}

// Work income deduction phase-out: sum of rate × (net earned income within [from, to)).
function phaseOutAmount(segments, netEarned) {
  return segments.reduce((sum, { from, to, rate }) => sum + rate * pos(Math.min(netEarned, to ?? Infinity) - from), 0);
}

// Pension income deduction (eläketulovähennys): at most the pension and at most max, reduced by
// rate × net earned income above max, and by upperRate instead above upperFrom.
export function pensionIncomeDeduction(d, pension, netEarned) {
  if (!d || pension <= 0) return 0;
  const full = Math.min(pension, d.max);
  const upperFrom = d.upperFrom ?? Infinity;
  const cut = d.rate * pos(Math.min(netEarned, upperFrom) - d.max) + (d.upperRate ?? d.rate) * pos(netEarned - upperFrom);
  return Math.min(netEarned, pos(full - cut));
}

export function incomeTax(p, person) {
  const bike = pos(person.bikeBenefit ?? 0);
  const bikeTaxable = pos(bike - (p.bikeBenefitTaxFree?.max ?? 0));
  const wage = pos(person.wage ?? 0) + bikeTaxable;
  const age = ageInYear(p, person);
  const ageBeforeYear = age === null ? null : age - 1;
  const limits = p.ageLimits;
  const benefits = pos(person.taxableBenefits ?? 0);
  const pensionIncome = pos(person.pension ?? 0);
  const capital = pos(person.capitalIncome ?? 0);
  const municipalRate = person.municipalRate ?? 0;
  const churchRate = person.churchRate ?? 0;
  const aland = Boolean(person.aland);

  // 1. Net earned income (puhdas ansiotulo)
  const incomeAcquisition = Math.min(wage, p.incomeAcquisitionDeduction);
  const commuting = Math.min(
    p.commutingDeduction.max,
    pos((person.commuteKm ?? 0) * p.commutingDeduction.perKmOwnCar - p.commutingDeduction.selfShare),
  );
  // Unemployment fund fees, and union fees where deductible, come off in full on top of
  // the flat income acquisition deduction.
  const fundFees = p.unemploymentFundFeeDeduction.deductible ? pos(person.unemploymentFundFee ?? 0) : 0;
  const unionFees = p.unionFeeDeduction.deductible ? pos(person.unionFee ?? 0) * p.unionFeeDeduction.multiplier : 0;
  const netEarned = pos(wage + benefits + pensionIncome - incomeAcquisition - commuting - fundFees - unionFees);

  // 2. Employee contributions, deducted from net earned income
  const pension = pensionAge(limits.pension, age, person.birthYear) ? wage * p.employeePensionRate : 0;
  const unemployment = within(age, limits.unemployment) ? wage * p.employeeUnemploymentRate : 0;
  const dailyAllowance = within(age, limits.dailyAllowance) && wage >= p.dailyAllowanceContribution.threshold
    ? wage * p.dailyAllowanceContribution.rate : 0;

  // 3. Taxable incomes. The pension income deduction comes off net earned income before the
  //    basic deduction, in both state and municipal taxation (Vero's pension decision 4.2 and 5.2);
  //    Åland's municipal taxation has its own (4.3.1). The basic deduction is made in both
  //    (decision kohta 4.3.4 and 5.2); Åland's municipal taxation has its own (4.4.2).
  const afterContributions = pos(netEarned - pension - unemployment - dailyAllowance);
  const pensionDeduction = Math.min(afterContributions, pensionIncomeDeduction(p.pensionIncomeDeduction, pensionIncome, netEarned));
  const municipalPensionDeduction = aland
    ? Math.min(afterContributions, pensionIncomeDeduction(p.alandPensionIncomeDeduction, pensionIncome, netEarned))
    : pensionDeduction;
  const afterPensionState = pos(afterContributions - pensionDeduction);
  const afterPensionMunicipal = pos(afterContributions - municipalPensionDeduction);
  const basic = basicDeduction(p.basicDeduction, afterPensionState);
  const stateTaxable = pos(afterPensionState - basic);
  const municipalBasic = aland
    ? basicDeduction(p.alandBasicDeduction, afterPensionMunicipal)
    : basicDeduction(p.basicDeduction, afterPensionMunicipal);
  const municipalTaxable = pos(afterPensionMunicipal - municipalBasic);

  // 4. Taxes before credits
  const stateTax = scaleTax(p.stateScale, stateTaxable, aland ? p.alandStateRateReduction : 0);
  const municipalTax = municipalTaxable * municipalRate;
  const churchTax = municipalTaxable * churchRate;
  const medicalCare = municipalTaxable * p.medicalCareContribution.rate
    + pos(municipalTaxable - wage) * p.medicalCareContribution.surchargeRate;
  // Pension income surtax (eläketulon lisävero): a separate state tax, not reduced by credits.
  const st = p.pensionSurtax;
  const pensionSurtax = st ? st.rate * pos(pensionIncome - pensionIncomeDeduction(p.pensionIncomeDeduction, pensionIncome, netEarned) - st.threshold) : 0;

  // 5. Work income deduction: a credit, first against state tax, the rest
  //    against municipal tax, medical care contribution and church tax in proportion.
  const w = p.workIncomeDeduction;
  const children = pos(person.children ?? 0);
  const sole = Math.min(children, pos(person.soleGuardianChildren ?? 0));
  const ageRaise = ageBeforeYear === null ? 0 : w.ageRaises
    .filter((r) => ageBeforeYear >= r.fromAge && (r.toAge === null || ageBeforeYear < r.toAge))
    .reduce((sum, r) => sum + r.amount, 0);
  const unemployedRaise = person.longTermUnemployedStartingWork ? w.longTermUnemployedRaise : 0;
  const cap = w.max + w.perChild * (children + sole) + ageRaise + unemployedRaise;
  const phaseOut = phaseOutAmount(w.phaseOut, netEarned);
  const workCredit = pos(Math.min(wage * w.rate, cap) - phaseOut);

  const fromState = Math.min(workCredit, stateTax);
  const rest = workCredit - fromState;
  const others = municipalTax + medicalCare + churchTax;
  const share = others > 0 ? Math.min(1, rest / others) : 0;

  // 6. Yle tax (or Åland media fee) and capital income tax
  const yleBase = netEarned + capital;
  const yleAge = within(age, limits.yleTax);
  const yle = !yleAge ? 0 : aland
    ? (yleBase > p.alandMediaFee.threshold ? p.alandMediaFee.amount : 0)
    : Math.min(p.yleTax.max, pos(yleBase - p.yleTax.threshold) * p.yleTax.rate);
  const c = p.capitalIncomeTax;
  const capitalTax = c.method === 'earnedScale'
    // Taxed with the state earned income scale plus municipal tax, apart from earned income.
    ? scaleTax(p.stateScale, capital, aland ? p.alandStateRateReduction : 0) + capital * municipalRate
    : Math.min(capital, c.threshold) * c.rate + pos(capital - c.threshold) * c.upperRate;

  // 7. Household deduction (kotitalousvähennys, TVL 127 a–c §): credit after work income deduction,
  //    first against state income tax (earned and capital in proportion), overflow against local taxes.
  const hh = p.householdDeduction;
  const hhRaw = hh
    ? pos(person.householdWork ?? 0) * hh.rate + pos(person.householdCareWork ?? 0) * hh.careRate
    : 0;
  const hhCredit = hh ? Math.min(hh.max, pos(hhRaw - hh.selfShare)) : 0;

  let stateEarnedAfter = stateTax - fromState;
  let capitalTaxAfter = capitalTax;
  let muniAfter = municipalTax * (1 - share);
  let churchAfter = churchTax * (1 - share);
  let medAfter = medicalCare * (1 - share);

  if (hhCredit > 0) {
    const statePool = stateEarnedAfter + capitalTaxAfter;
    const hhFromState = Math.min(hhCredit, statePool);
    if (statePool > 0) {
      const fromEarned = hhFromState * (stateEarnedAfter / statePool);
      stateEarnedAfter -= fromEarned;
      capitalTaxAfter -= (hhFromState - fromEarned);
    }
    const hhRest = hhCredit - hhFromState;
    const localPool = muniAfter + medAfter + churchAfter;
    if (hhRest > 0 && localPool > 0) {
      const hhLocalShare = Math.min(1, hhRest / localPool);
      muniAfter *= (1 - hhLocalShare);
      medAfter *= (1 - hhLocalShare);
      churchAfter *= (1 - hhLocalShare);
    }
  }
  const hhParam = hhCredit > 0 ? ['householdDeduction'] : [];
  const pensionParam = pensionIncome > 0 ? ['pensionIncomeDeduction'] : [];
  const municipalPensionParam = pensionIncome > 0 ? [aland ? 'alandPensionIncomeDeduction' : 'pensionIncomeDeduction'] : [];

  const lines = [
    { key: 'stateTax', amount: stateEarnedAfter, params: ['stateScale', 'workIncomeDeduction', 'basicDeduction', ...pensionParam, 'commutingDeduction', 'unionFeeDeduction', 'unemploymentFundFeeDeduction', 'bikeBenefitTaxFree', ...(aland ? ['alandStateRateReduction'] : []), ...hhParam] },
    { key: 'pensionSurtax', amount: pensionSurtax, params: ['pensionSurtax', 'pensionIncomeDeduction'] },
    { key: 'municipalTax', amount: muniAfter, params: ['basicDeduction', ...municipalPensionParam, 'workIncomeDeduction', 'municipalRate', ...hhParam] },
    { key: 'churchTax', amount: churchAfter, params: ['basicDeduction', ...municipalPensionParam, 'churchRate', ...hhParam] },
    { key: 'medicalCare', amount: medAfter, params: ['medicalCareContribution', ...hhParam] },
    { key: 'dailyAllowance', amount: dailyAllowance, params: ['dailyAllowanceContribution', 'ageLimits'] },
    { key: 'pension', amount: pension, params: ['employeePensionRate', 'ageLimits'] },
    { key: 'unemployment', amount: unemployment, params: ['employeeUnemploymentRate', 'ageLimits'] },
    { key: aland ? 'alandMediaFee' : 'yleTax', amount: yle, params: [aland ? 'alandMediaFee' : 'yleTax', 'ageLimits'] },
    { key: 'capitalTax', amount: capitalTaxAfter, params: ['capitalIncomeTax', ...(c.method === 'earnedScale' ? ['stateScale', 'municipalRate'] : []), ...hhParam] },
  ].map((l) => ({ ...l, amount: round2(l.amount) }));

  return {
    lines,
    total: round2(lines.reduce((s, l) => s + l.amount, 0)),
    detail: {
      netEarned: round2(netEarned),
      stateTaxable: round2(stateTaxable),
      municipalTaxable: round2(municipalTaxable),
      basicDeduction: round2(basic),
      pensionIncomeDeduction: round2(pensionDeduction),
      municipalPensionIncomeDeduction: round2(municipalPensionDeduction),
      workIncomeDeduction: round2(workCredit),
      householdDeduction: round2(hhCredit),
      commutingDeduction: round2(commuting),
      feeDeductions: round2(fundFees + unionFees),
      taxableBikeBenefit: round2(bikeTaxable),
    },
  };
}
