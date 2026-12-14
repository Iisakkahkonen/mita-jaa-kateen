// Consumption taxes for one household, one year: VAT and the excise changes plans make.
// Pure functions of (params, spending data, household).
//
// The model is static and assumes full pass-through: a tax change moves the consumer
// price by the full amount, and the household buys the same quantities as before.
// Spending is in today's prices, which already include 2027 baseline tax levels.
//
// params: plain values keyed as in data/<year>/consumption.json
// data:   data/<year>/spending.json (default spending, fuel figures)
// household: {
//   spending  { [groupId]: €/yr } for the groups in data.groups (missing = 0)
//   fuel      { type: 'petrol' | 'diesel' | 'electric', litres: litres/yr }
// }

const round2 = (x) => Math.round(x * 100) / 100;
const pos = (x) => Math.max(0, x);

/** The VAT rate of a spending group under the given parameters. */
export function vatRate(p, data, groupId) {
  const override = p.vatGroupRates?.[groupId];
  if (typeof override === 'number') return override;
  const cls = typeof override === 'string' ? override : data.groups[groupId]?.vatClass ?? 'general';
  return p.vatRates[cls];
}

/** VAT and fuel paid under the baseline, per group, for the result screen. */
export function consumptionBaseline(p, data, household) {
  const lines = Object.keys(data.groups).map((id) => {
    const spending = pos(household.spending?.[id] ?? 0);
    const rate = vatRate(p, data, id);
    return { key: id, spending: round2(spending), rate, vat: round2(spending * rate / (1 + rate)) };
  });
  const fuel = fuelBaseline(p, data, household.fuel);
  if (fuel) lines.push(fuel);
  return { lines, vat: round2(lines.reduce((s, l) => s + l.vat, 0)) };
}

function fuelBaseline(p, data, fuel) {
  if (!fuel || !(fuel.litres > 0) || !(fuel.type in data.fuel.pumpPrice)) return null;
  const price = data.fuel.pumpPrice[fuel.type];
  const rate = p.vatRates.general;
  const spending = fuel.litres * price;
  return { key: 'fuel', spending: round2(spending), rate, vat: round2(spending * rate / (1 + rate)), litres: fuel.litres, price };
}

/**
 * Change in what the household pays per year when moving from `base` to `plan` params.
 * Returns lines { key, category: 'vat' | 'fuelAndExcise', amount, params } with
 * amount > 0 meaning the household pays more.
 */
export function consumptionChange(base, plan, data, household) {
  const lines = [];
  for (const id of Object.keys(data.groups)) {
    const spending = pos(household.spending?.[id] ?? 0);
    if (!spending) continue;
    const r0 = vatRate(base, data, id);
    const r1 = vatRate(plan, data, id);
    const vatFactor = (1 + r1) / (1 + r0);
    const excise0 = base.priceChanges?.[id] ?? 0;
    const excise1 = plan.priceChanges?.[id] ?? 0;
    const exciseFactor = (1 + excise1) / (1 + excise0);
    const vat = spending * (vatFactor - 1);
    const excise = spending * vatFactor * (exciseFactor - 1);
    if (vat) lines.push({ key: id, category: 'vat', amount: round2(vat), params: ['vatRates', 'vatGroupRates'], spending: round2(spending), from: r0, to: r1 });
    if (excise) lines.push({ key: id, category: 'fuelAndExcise', amount: round2(excise), params: ['priceChanges'], spending: round2(spending) });
  }

  const fuel = household.fuel;
  if (fuel && fuel.litres > 0 && fuel.type in data.fuel.pumpPrice) {
    const t = fuel.type;
    const price0 = data.fuel.pumpPrice[t];
    const r0 = base.vatRates.general;
    const r1 = plan.vatRates.general;
    const dExcise = (plan.fuelExcise?.[t] ?? 0) - (base.fuelExcise?.[t] ?? 0);
    const dPump = (plan.fuelPumpPrice?.[t] ?? 0) - (base.fuelPumpPrice?.[t] ?? 0);
    const vat = fuel.litres * price0 * ((1 + r1) / (1 + r0) - 1);
    if (vat) lines.push({ key: 'fuel', category: 'vat', amount: round2(vat), params: ['vatRates'], litres: fuel.litres, from: r0, to: r1 });
    if (dExcise) lines.push({ key: 'fuelExcise', category: 'fuelAndExcise', amount: round2(fuel.litres * dExcise * (1 + r1)), params: ['fuelExcise'], litres: fuel.litres, perLitre: round2(dExcise * (1 + r1) * 1000) / 1000 });
    if (dPump) lines.push({ key: 'fuelPumpPrice', category: 'fuelAndExcise', amount: round2(fuel.litres * dPump * (1 + r1) / (1 + r0)), params: ['fuelPumpPrice'], litres: fuel.litres });
  }
  return lines;
}

/**
 * Default yearly spending for a household, from the survey by income quintile.
 * disposableIncome: the household's yearly net income (€), consumptionUnits: OECD
 * modified scale (1 for the first adult, 0.5 per other adult, 0.3 per child under 14).
 * Spending per consumption unit is interpolated linearly between the quintiles' mean
 * incomes and held flat beyond the lowest and highest.
 */
export function defaultSpending(data, disposableIncome, consumptionUnits) {
  const points = data.quintiles.disposableIncomePerConsumptionUnit;
  const x = disposableIncome / consumptionUnits;
  let i = 0;
  while (i < points.length - 2 && x > points[i + 1]) i += 1;
  const t = Math.min(1, Math.max(0, (x - points[i]) / (points[i + 1] - points[i])));
  const out = {};
  for (const [id, g] of Object.entries(data.groups)) {
    const v = g.perConsumptionUnit;
    out[id] = Math.round((v[i] + t * (v[i + 1] - v[i])) * consumptionUnits);
  }
  return out;
}

/** Default litres per year for a household that drives a petrol or diesel car. */
export function defaultFuelLitres(data, consumptionUnits) {
  return Math.round(data.fuel.litresPerConsumptionUnitInCarHousehold * consumptionUnits);
}
