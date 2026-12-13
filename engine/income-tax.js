// Earned and capital income tax for one person, one year. Pure function of
// (params, person). Mirrors the order of Vero's withholding decision for 2027
// (sources/vero-ennakonpidatys-2027): income -> deductions -> taxable income ->
// taxes -> credits.
//
// params: plain values (see engine/params.js), keyed as in data/<year>/income-tax.json
// person: {
//   wage             gross wage €/yr, including taxable value of fringe benefits
//   taxableBenefits  taxable social benefits €/yr (e.g. yleistuki, opintoraha)
//   capitalIncome    net capital income €/yr
//   municipalRate    fraction, e.g. 0.053
//   churchRate       fraction, 0 if not a member
//   aland            true for Åland residents
//   commuteKm        km per year between home and work by own car (0 = none)
//   children         minor children the person is a guardian of
//   soleGuardianChildren  of those, children whose only guardian the person is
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

export function incomeTax(p, person) {
  const wage = pos(person.wage ?? 0);
  const benefits = pos(person.taxableBenefits ?? 0);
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
  const netEarned = pos(wage + benefits - incomeAcquisition - commuting);

  // 2. Employee contributions, deducted from net earned income
  const pension = wage * p.employeePensionRate;
  const unemployment = wage * p.employeeUnemploymentRate;
  const dailyAllowance = wage >= p.dailyAllowanceContribution.threshold ? wage * p.dailyAllowanceContribution.rate : 0;

  // 3. Taxable incomes. The basic deduction is made in both state and municipal
  //    taxation (decision kohta 4.3.4 and 5.2); Åland's municipal taxation has its own (4.4.2).
  const afterContributions = pos(netEarned - pension - unemployment - dailyAllowance);
  const basic = basicDeduction(p.basicDeduction, afterContributions);
  const stateTaxable = pos(afterContributions - basic);
  const municipalBasic = aland ? basicDeduction(p.alandBasicDeduction, afterContributions) : basic;
  const municipalTaxable = pos(afterContributions - municipalBasic);

  // 4. Taxes before credits
  const stateTax = scaleTax(p.stateScale, stateTaxable, aland ? p.alandStateRateReduction : 0);
  const municipalTax = municipalTaxable * municipalRate;
  const churchTax = municipalTaxable * churchRate;
  const medicalCare = municipalTaxable * p.medicalCareContribution.rate
    + pos(municipalTaxable - wage) * p.medicalCareContribution.surchargeRate;

  // 5. Work income deduction: a credit, first against state tax, the rest
  //    against municipal tax, medical care contribution and church tax in proportion.
  const w = p.workIncomeDeduction;
  const children = pos(person.children ?? 0);
  const sole = Math.min(children, pos(person.soleGuardianChildren ?? 0));
  const cap = w.max + w.perChild * (children + sole);
  const phaseOut = w.phaseOutRate * pos(Math.min(netEarned, w.phaseOutEnd) - w.phaseOutStart);
  const workCredit = pos(Math.min(wage * w.rate, cap) - phaseOut);

  const fromState = Math.min(workCredit, stateTax);
  const rest = workCredit - fromState;
  const others = municipalTax + medicalCare + churchTax;
  const share = others > 0 ? Math.min(1, rest / others) : 0;

  // 6. Yle tax (or Åland media fee) and capital income tax
  const yleBase = netEarned + capital;
  const yle = aland
    ? (yleBase > p.alandMediaFee.threshold ? p.alandMediaFee.amount : 0)
    : Math.min(p.yleTax.max, pos(yleBase - p.yleTax.threshold) * p.yleTax.rate);
  const c = p.capitalIncomeTax;
  const capitalTax = Math.min(capital, c.threshold) * c.rate + pos(capital - c.threshold) * c.upperRate;

  const lines = [
    { key: 'stateTax', amount: stateTax - fromState, params: ['stateScale', 'workIncomeDeduction', ...(aland ? ['alandStateRateReduction'] : [])] },
    { key: 'municipalTax', amount: municipalTax * (1 - share), params: ['basicDeduction', 'workIncomeDeduction', 'municipalRate'] },
    { key: 'churchTax', amount: churchTax * (1 - share), params: ['basicDeduction', 'churchRate'] },
    { key: 'medicalCare', amount: medicalCare * (1 - share), params: ['medicalCareContribution'] },
    { key: 'dailyAllowance', amount: dailyAllowance, params: ['dailyAllowanceContribution'] },
    { key: 'pension', amount: pension, params: ['employeePensionRate'] },
    { key: 'unemployment', amount: unemployment, params: ['employeeUnemploymentRate'] },
    { key: aland ? 'alandMediaFee' : 'yleTax', amount: yle, params: [aland ? 'alandMediaFee' : 'yleTax'] },
    { key: 'capitalTax', amount: capitalTax, params: ['capitalIncomeTax'] },
  ].map((l) => ({ ...l, amount: round2(l.amount) }));

  return {
    lines,
    total: round2(lines.reduce((s, l) => s + l.amount, 0)),
    detail: {
      netEarned: round2(netEarned),
      stateTaxable: round2(stateTaxable),
      municipalTaxable: round2(municipalTaxable),
      basicDeduction: round2(basic),
      workIncomeDeduction: round2(workCredit),
      commutingDeduction: round2(commuting),
    },
  };
}
