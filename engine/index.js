// Calculation engine. Pure functions, no I/O: runs the same in the browser and in tests.
// Every plan is a set of changes to one baseline; the result is the change in the
// person's net euros per year, by category. See docs/spec.md.
import { incomeTax } from './income-tax.js';
import { consumptionBaseline, consumptionChange, defaultSpending, defaultFuelLitres } from './consumption.js';
import { values, merge } from './params.js';

export const BASELINE_YEAR = 2027;

export const CATEGORIES = ['incomeTax', 'benefits', 'vat', 'fuelAndExcise', 'other'];

// Modules whose parameters a plan can change, and the parameter file each starts from.
export const MODULES = ['incomeTax', 'consumption'];

const round2 = (x) => Math.round(x * 100) / 100;
const pos = (x) => Math.max(0, Number(x) || 0);

/**
 * Baseline parameter values for every module.
 * files: { incomeTax: <data/2027/income-tax.json>, consumption: <data/2027/consumption.json> }
 */
export function baselineParams(files) {
  return Object.fromEntries(MODULES.map((m) => [m, values(files[m])]));
}

/** Parameters with the given measures applied on top of the baseline, in order. */
export function applyMeasures(base, measures) {
  let params = base;
  for (const measure of measures) {
    for (const [module, change] of Object.entries(measure.changes ?? {})) {
      if (!MODULES.includes(module)) throw new Error(`measure ${measure.id}: unknown module ${module}`);
      params = { ...params, [module]: merge(params[module], change) };
    }
  }
  return params;
}

/**
 * Turns form input into the engine's person and household.
 * input: {
 *   wage, bikeBenefit, capitalIncome, birthYear, municipality (name), church ('none' |
 *   'lutheran' | 'orthodox'), children, singleParent, commuteKm, unionFee,
 *   unemploymentFundFee, longTermUnemployedStartingWork,
 *   drives, fuelType ('petrol' | 'diesel' | 'hybrid' | 'electric'), fuelLitres,
 *   spending: { [groupId]: €/yr } overrides of the defaults
 * }
 */
export function resolveInput(input, model) {
  const muni = model.municipalities.municipalities.find((m) => m.name === input.municipality);
  if (!muni) throw new Error(`Tuntematon kunta: ${input.municipality}`);
  const church = input.church ?? 'none';
  const churchRate = church === 'lutheran' ? muni.lutheranRate : church === 'orthodox' ? muni.orthodoxRate : 0;
  const children = Math.floor(pos(input.children));
  const person = {
    wage: pos(input.wage),
    bikeBenefit: pos(input.bikeBenefit),
    capitalIncome: pos(input.capitalIncome),
    birthYear: input.birthYear ? Number(input.birthYear) : undefined,
    municipalRate: muni.municipalRate,
    churchRate,
    aland: Boolean(muni.aland),
    commuteKm: pos(input.commuteKm),
    unionFee: pos(input.unionFee),
    unemploymentFundFee: pos(input.unemploymentFundFee),
    longTermUnemployedStartingWork: Boolean(input.longTermUnemployedStartingWork),
    children,
    soleGuardianChildren: input.singleParent ? children : 0,
    taxableBenefits: 0,
  };
  // OECD modified scale for one adult and children. Children 14 and over count 0.5 in
  // the scale; the calculator asks only for the number of children and uses 0.3.
  const consumptionUnits = 1 + 0.3 * children;
  return { person, muni, consumptionUnits };
}

function householdFor(input, model, baseTax, resolved) {
  const { person, consumptionUnits } = resolved;
  const disposable = person.wage + person.capitalIncome - baseTax.total;
  const defaults = defaultSpending(model.spending, disposable, consumptionUnits);
  const spending = { ...defaults };
  const overridden = [];
  for (const [id, v] of Object.entries(input.spending ?? {})) {
    if (id in spending && v !== '' && v != null && Number.isFinite(Number(v))) {
      spending[id] = pos(v);
      overridden.push(id);
    }
  }
  let fuel = null;
  if (input.drives) {
    const type = input.fuelType ?? 'petrol';
    const engineType = type === 'hybrid' ? 'petrol' : type;
    const litres = type === 'electric' ? 0
      : input.fuelLitres !== '' && input.fuelLitres != null && Number.isFinite(Number(input.fuelLitres)) ? pos(input.fuelLitres)
        : defaultFuelLitres(model.spending, consumptionUnits);
    fuel = { type: engineType, chosenType: type, litres };
  }
  return { spending, defaults, overridden, fuel, disposableIncome: round2(disposable), consumptionUnits };
}

function effects(base, params, model, person, household, baseTax) {
  const tax = incomeTax(params.incomeTax, person);
  const taxLines = tax.lines.map((l) => {
    const b = baseTax.lines.find((x) => x.key === l.key)?.amount ?? 0;
    return { key: l.key, category: 'incomeTax', amount: round2(b - l.amount), params: l.params };
  }).filter((l) => Math.abs(l.amount) >= 0.005);
  const consLines = consumptionChange(base.consumption, params.consumption, model.spending, household)
    .map((l) => ({ ...l, amount: -l.amount }));
  const lines = [...taxLines, ...consLines];
  const byCategory = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
  for (const l of lines) byCategory[l.category] = round2(byCategory[l.category] + l.amount);
  return { lines, byCategory, total: round2(lines.reduce((s, l) => s + l.amount, 0)), tax };
}

/**
 * Calculate a person's yearly net euros under the baseline and each plan.
 * model: {
 *   files: { incomeTax, consumption }  parameter files (data/2027/*.json)
 *   spending, municipalities           data files
 *   plans: [plan files]                 plans/*.json
 * }
 * Every euro in a plan's result is "more (+) or less (−) left in your pocket per year
 * than under 2027 law".
 */
export function calculate(input, model) {
  const base = baselineParams(model.files);
  const resolved = resolveInput(input, model);
  const { person } = resolved;
  const baseTax = incomeTax(base.incomeTax, person);
  const household = householdFor(input, model, baseTax, resolved);
  const baseConsumption = consumptionBaseline(base.consumption, model.spending, household);

  const plans = model.plans.map((plan) => {
    const measures = plan.measures ?? [];
    const all = effects(base, applyMeasures(base, measures), model, person, household, baseTax);
    const perMeasure = measures.map((m) => {
      const e = effects(base, applyMeasures(base, [m]), model, person, household, baseTax);
      return { id: m.id, title: m.title, category: m.category, confidence: m.confidence, total: e.total, byCategory: e.byCategory, lines: e.lines };
    });
    const separate = round2(perMeasure.reduce((s, m) => s + m.total, 0));
    return {
      id: plan.id,
      party: plan.party,
      document: plan.document,
      total: all.total,
      byCategory: all.byCategory,
      lines: all.lines,
      measures: perMeasure,
      // Measures can interact (e.g. a deduction is worth more at a higher tax rate).
      interaction: round2(all.total - separate),
      notCalculable: plan.notCalculable ?? [],
      companyLevel: plan.companyLevel ?? [],
      outOfScope: plan.outOfScope ?? [],
    };
  });

  return {
    year: BASELINE_YEAR,
    person,
    municipality: resolved.muni,
    household,
    baseline: {
      incomeTax: baseTax,
      consumption: baseConsumption,
      netIncome: round2(person.wage + person.capitalIncome - baseTax.total),
    },
    plans,
  };
}
