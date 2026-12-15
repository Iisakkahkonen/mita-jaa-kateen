// Calculation engine. Pure functions, no I/O: runs the same in the browser and in tests.
// Every plan is a set of changes to one baseline; the result is the change in the
// person's net euros per year, by category. See docs/spec.md.
import { incomeTax } from './income-tax.js';
import { consumptionBaseline, consumptionChange, defaultSpending, defaultFuelLitres } from './consumption.js';
import { benefits, toimeentulotuki } from './benefits.js';
import { values, merge } from './params.js';

export const BASELINE_YEAR = 2027;

export const CATEGORIES = ['incomeTax', 'benefits', 'vat', 'fuelAndExcise', 'other'];

// Modules whose parameters a plan can change, and the parameter file each starts from.
export const MODULES = ['incomeTax', 'consumption', 'benefits'];

const round2 = (x) => Math.round(x * 100) / 100;
const pos = (x) => Math.max(0, Number(x) || 0);

/**
 * Baseline parameter values for every module.
 * files: { incomeTax, consumption, benefits }: data/2027/income-tax.json, consumption.json, benefits.json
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
 *   wage, bikeBenefit, capitalIncome, pension (€/yr), partialPension, birthYear, municipality (name), church ('none' |
 *   'lutheran' | 'orthodox'), children, singleParent, commuteKm, unionFee,
 *   unemploymentFundFee, longTermUnemployedStartingWork,
 *   drives, fuelType ('petrol' | 'diesel' | 'hybrid' | 'electric'), fuelLitres,
 *   spending: { [groupId]: €/yr } overrides of the defaults,
 *   childrenUnder3, children10to17, unemployedMonths, wageWhileUnemployed (part of wage), studyMonths,
 *   housing: { type, rent, waterSeparate, heatingSeparate, heatingRegion, maintenance,
 *              loanInterest (€/month), area (m²), builtBefore1974 }, assets (€)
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
    pension: pos(input.pension),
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
    householdWork: pos(input.householdWork),
    householdCareWork: pos(input.householdCareWork),
    taxableBenefits: 0,
  };
  // Fringe benefits count as wages in Kela's income tests at their taxable value.
  const wage = person.wage + person.bikeBenefit;
  const months = (x) => Math.min(12, Math.max(0, Math.round(Number(x) || 0)));
  const h = input.housing ?? {};
  const unemployedMonths = months(input.unemployedMonths);
  const given = input.wageWhileUnemployed;
  // Default: all wages if unemployed the whole year, otherwise none earned during unemployment.
  const wageWhileUnemployed = given === null || given === undefined || given === ''
    ? (unemployedMonths === 12 ? wage : 0)
    : Math.min(wage, pos(given));
  const childrenUnder3 = Math.min(children, Math.floor(pos(input.childrenUnder3)));
  const children10to17 = Math.min(children - childrenUnder3, Math.floor(pos(input.children10to17)));
  const situation = {
    wage,
    capitalIncome: person.capitalIncome,
    pension: person.pension,
    partialPension: person.pension > 0 && Boolean(input.partialPension),
    age: person.birthYear ? BASELINE_YEAR - person.birthYear : undefined,
    children,
    childrenUnder3,
    children10to17,
    singleParent: Boolean(input.singleParent) && children > 0,
    unemployedMonths,
    wageWhileUnemployed,
    ...studyInput(input),
    noDegree: Boolean(input.noDegree),
    toimeentulotuki: input.toimeentulotuki === true,
    workCondition: Boolean(input.workCondition),
    parentsIncome: input.parentsIncome === null || input.parentsIncome === undefined || input.parentsIncome === '' ? null : pos(input.parentsIncome),
    parentsChildren: Math.floor(pos(input.parentsChildren)),
    housing: {
      type: ['rent', 'rightOfOccupancy', 'ownerShare', 'ownerHouse', 'parents', 'none'].includes(h.type) ? h.type : 'none',
      rent: pos(h.rent),
      waterSeparate: Boolean(h.waterSeparate),
      heatingSeparate: Boolean(h.heatingSeparate),
      heatingRegion: ['base', 'east', 'north'].includes(h.heatingRegion) ? h.heatingRegion : 'base',
      maintenance: pos(h.maintenance),
      loanInterest: pos(h.loanInterest),
      area: pos(h.area),
      builtBefore1974: Boolean(h.builtBefore1974),
    },
    assets: pos(input.assets),
    municipality: muni.name,
    aland: Boolean(muni.aland),
  };
  // OECD modified scale for one adult and children. Children 14 and over count 0.5 in
  // the scale; the calculator asks only for the number of children and uses 0.3.
  const consumptionUnits = 1 + 0.3 * children;
  return { person, muni, consumptionUnits, situation };
}

const STUDY_PATTERNS = ['none', 'allYear', 'untilSpring', 'fromAutumn'];

// The study pattern; an input with only a number of study months keeps that meaning.
function studyInput(input) {
  if (STUDY_PATTERNS.includes(input.study)) {
    const aid = input.aidMonths;
    const aidMonths = aid === null || aid === undefined || aid === '' ? null : Math.min(12, Math.max(0, Math.round(Number(aid) || 0)));
    return { study: input.study, aidMonths };
  }
  return { studyMonths: Math.min(12, Math.max(0, Math.round(Number(input.studyMonths) || 0))) };
}

// Primary benefits first (gross income only), then tax, then last-resort toimeentulotuki (net income).
function evaluate(params, resolved, model) {
  const primary = benefits(params.benefits, resolved.situation);
  const tax = incomeTax(params.incomeTax, { ...resolved.person, taxableBenefits: primary.taxable });
  const estimate = toimeentulotuki(params.benefits, resolved.situation, model.toimeentulotukiHousing?.limits, primary, tax);
  // Toimeentulotuki is the last resort: savings and every other benefit, the student loan
  // included, come first, and it must be applied for month by month. It is counted only for
  // someone who says they get it (or will apply); otherwise the estimate is kept for a note.
  const counted = Boolean(resolved.situation.toimeentulotuki);
  const tt = { ...estimate, counted, estimate: estimate.amount, amount: counted ? estimate.amount : 0 };
  const ben = {
    lines: [...primary.lines, { key: 'toimeentulotuki', amount: tt.amount, taxable: false }],
    taxable: primary.taxable,
    total: round2(primary.total + tt.amount),
    detail: { ...primary.detail, toimeentulotuki: tt },
  };
  return { ben, tax };
}

function householdFor(input, model, baseline, resolved) {
  const { person, consumptionUnits } = resolved;
  const disposable = person.wage + person.pension + person.capitalIncome + baseline.ben.total - baseline.tax.total;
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

function effects(base, params, model, resolved, household, baseline) {
  const { ben, tax } = evaluate(params, resolved, model);
  const taxLines = tax.lines.map((l) => {
    const b = baseline.tax.lines.find((x) => x.key === l.key)?.amount ?? 0;
    return { key: l.key, category: 'incomeTax', amount: round2(b - l.amount), params: l.params };
  }).filter((l) => Math.abs(l.amount) >= 0.005);
  const benefitLines = ben.lines.map((l) => {
    const b = baseline.ben.lines.find((x) => x.key === l.key)?.amount ?? 0;
    return { key: l.key, category: 'benefits', amount: round2(l.amount - b) };
  }).filter((l) => Math.abs(l.amount) >= 0.005);
  const consLines = consumptionChange(base.consumption, params.consumption, model.spending, household)
    .map((l) => ({ ...l, amount: -l.amount }));
  const lines = [...benefitLines, ...taxLines, ...consLines];
  const byCategory = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
  for (const l of lines) byCategory[l.category] = round2(byCategory[l.category] + l.amount);
  return { lines, byCategory, total: round2(lines.reduce((s, l) => s + l.amount, 0)), tax, ben };
}

/**
 * Calculate a person's yearly net euros under the baseline and each plan.
 * model: {
 *   files: { incomeTax, consumption, benefits }  parameter files (data/2027/*.json)
 *   spending, municipalities, toimeentulotukiHousing   data files
 *   plans: [plan files]                 plans/*.json
 * }
 * Every euro in a plan's result is "more (+) or less (−) left in your pocket per year
 * than under 2027 law".
 */
export function calculate(input, model) {
  const base = baselineParams(model.files);
  const resolved = resolveInput(input, model);
  const { person } = resolved;
  const baseline = evaluate(base, resolved, model);
  const household = householdFor(input, model, baseline, resolved);
  const baseConsumption = consumptionBaseline(base.consumption, model.spending, household);

  const plans = model.plans.map((plan) => {
    const measures = plan.measures ?? [];
    const all = effects(base, applyMeasures(base, measures), model, resolved, household, baseline);
    const perMeasure = measures.map((m) => {
      const e = effects(base, applyMeasures(base, [m]), model, resolved, household, baseline);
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
    situation: resolved.situation,
    baseline: {
      incomeTax: baseline.tax,
      benefits: baseline.ben,
      consumption: baseConsumption,
      netIncome: round2(person.wage + person.pension + person.capitalIncome + baseline.ben.total - baseline.tax.total),
    },
    plans,
  };
}
