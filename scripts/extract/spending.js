// Builds data/2027/spending.json: default yearly spending per consumption unit for the
// product groups whose taxes some plan changes, by income quintile, at current prices.
//
// Sources (see sources/manifest.json):
//   statfin-kulutus-tuloviidennes-2022  spending per consumption unit, 2022, by quintile
//   statfin-kulutus-taustatiedot-2022   disposable income and consumption units by quintile
//   statfin-khi-2022-2026               consumer price index by product group
//   statfin-polttonesteet-2022-2026     average pump prices
//   statfin-autot-2022                  share of households with a car
//
// Usage: node scripts/extract/spending.js
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from '../layout.js';
import { readJsonStat } from './jsonstat.js';
import { sourceIndex } from './util.js';

const QUINTILES = ['1', '2', '3', '4', '5'];
const SURVEY = 'statfin-kulutus-tuloviidennes-2022';
const BACKGROUND = 'statfin-kulutus-taustatiedot-2022';
const CPI = 'statfin-khi-2022-2026';
const FUEL = 'statfin-polttonesteet-2022-2026';
const CARS = 'statfin-autot-2022';

const BASE_MONTHS = Array.from({ length: 12 }, (_, i) => `2022M${String(i + 1).padStart(2, '0')}`);
const LATEST_MONTHS = ['2025M11', '2025M12', ...Array.from({ length: 10 }, (_, i) => `2026M${String(i + 1).padStart(2, '0')}`)];
const FUEL_MONTHS = ['2025M12', ...Array.from({ length: 11 }, (_, i) => `2026M${String(i + 1).padStart(2, '0')}`)];

// Product groups. Each lists the COICOP 2018 codes it sums and, optionally, codes to take out.
// vatClass is the 2027 VAT rate class the group falls under (data/2027/vat.json).
const GROUPS = [
  { id: 'food', label: 'Ruoka ja alkoholittomat juomat', vatClass: 'reduced', codes: ['011', '012'] },
  { id: 'restaurants', label: 'Ravintolat, kahvilat ja ruokalat', vatClass: 'reduced', codes: ['111'] },
  { id: 'accommodation', label: 'Majoitus', vatClass: 'reduced', codes: ['112'] },
  { id: 'medicines', label: 'Lääkkeet', vatClass: 'reduced', codes: ['0611'] },
  { id: 'cultureSport', label: 'Kulttuuri-, liikunta- ja virkistyspalvelut', vatClass: 'reduced', codes: ['0946', '0961', '0962', '0969'] },
  { id: 'books', label: 'Kirjat', vatClass: 'reduced', codes: ['0971'] },
  { id: 'publicTransport', label: 'Joukkoliikenne (juna, raitiovaunu, metro, bussi)', vatClass: 'reduced', codes: ['0731', '07321'] },
  { id: 'taxi', label: 'Taksi', vatClass: 'reduced', codes: ['07322'] },
  { id: 'otherPassengerTransport', label: 'Kotimaan lennot ja laivat', vatClass: 'reduced', codes: ['07331', '0734'] },
  { id: 'repairs', label: 'Vaatteiden ja kenkien korjaus', vatClass: 'general', codes: ['03142', '0322'] },
  { id: 'beer', label: 'Olut', vatClass: 'general', codes: ['0213'] },
  // Not a separate item in the survey (part of COICOP 13.1.2), so no default: the user enters it.
  { id: 'hygieneProducts', label: 'Kuukautissuojat, inkontinenssisuojat ja lasten vaipat', vatClass: 'reduced', codes: [], noDefault: true },
  {
    id: 'otherGeneral',
    label: 'Muut yleisen verokannan ostokset',
    vatClass: 'general',
    // Everything taxed at the general rate that is not a group of its own above.
    codes: ['02', '03', '043', '044', '045', '05', '0612', '071', '072', '074', '08', '091', '092', '093', '0941', '0942', '0943', '0944', '0945', '0963', '095', '0973', '0974', '131', '132', '139'],
    minus: ['0213', '03142', '0322', '05621', '0722'],
  },
];

const survey = await readJsonStat(SURVEY);
const background = await readJsonStat(BACKGROUND);
const cpi = await readJsonStat(CPI);
const fuel = await readJsonStat(FUEL);
const cars = await readJsonStat(CARS);
const index = await sourceIndex();

const COICOP = 'coicop_46_20231201';
const QDIM = 'tuloviidennes_2_20140501';
const PER_CU = 'kulu_kt_hk_2_1';

const spend = (code, q) => survey.get({ [COICOP]: code, [QDIM]: q, contentscode: PER_CU });
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

// Price change from 2022 to the latest 12 months for a COICOP code, using the most specific
// index available (walking up the code hierarchy).
const cpiCodes = new Set(cpi.codes(COICOP));
function priceFactor(code) {
  for (let c = code; c.length >= 2; c = c.slice(0, -1)) {
    if (!cpiCodes.has(c)) continue;
    const base = BASE_MONTHS.map((m) => cpi.get({ timeperiod_m: m, [COICOP]: c }));
    const latest = LATEST_MONTHS.map((m) => cpi.get({ timeperiod_m: m, [COICOP]: c }));
    if (base.some((v) => v == null) || latest.some((v) => v == null)) continue;
    return { code: c, factor: mean(latest) / mean(base) };
  }
  return { code: 'SSS', factor: totalFactor };
}
const totalFactor = mean(LATEST_MONTHS.map((m) => cpi.get({ timeperiod_m: m, [COICOP]: 'SSS' })))
  / mean(BASE_MONTHS.map((m) => cpi.get({ timeperiod_m: m, [COICOP]: 'SSS' })));

// Survey cells with too small a sample are empty. Such a cell is estimated from the
// all-households value, scaled by the quintile's total spending; the estimate is flagged.
const totals = Object.fromEntries(['SS', ...QUINTILES].map((q) => [q, spend('0', q)]));
function quintileValues(code) {
  const all = spend(code, 'SS');
  if (all == null) return { values: QUINTILES.map(() => 0), estimated: QUINTILES, empty: true };
  const estimated = [];
  const values = QUINTILES.map((q) => {
    const v = spend(code, q);
    if (v != null) return v;
    estimated.push(q);
    return all * (totals[q] / totals.SS);
  });
  return { values, estimated };
}

const round = (x) => Math.round(x);
const groups = {};
for (const group of GROUPS) {
  const perCu = QUINTILES.map(() => 0);
  const components = [];
  const add = (code, sign) => {
    const { values, estimated, empty } = quintileValues(code);
    const { code: cpiCode, factor } = priceFactor(code);
    values.forEach((v, i) => { perCu[i] += sign * v * factor; });
    components.push({ code, sign, cpiCode, priceFactor: Number(factor.toFixed(4)), ...(estimated.length ? { estimatedQuintiles: estimated } : {}), ...(empty ? { empty: true } : {}) });
  };
  group.codes.forEach((c) => add(c, 1));
  (group.minus ?? []).forEach((c) => add(c, -1));
  groups[group.id] = {
    label: group.label,
    vatClass: group.vatClass,
    perConsumptionUnit: perCu.map(round),
    coicop: components,
    ...(group.noDefault ? { noDefault: true, note: 'Kulutustutkimus ei erittele näitä tuotteita, joten oletus on 0 €. Syötä oma summasi.' } : {}),
  };
}

// Quintile reference points: mean disposable income per consumption unit, at current prices.
const income = QUINTILES.map((q) => {
  const hh = background.get({ [QDIM]: q, contentscode: 'Kaytetmk_1_mean' });
  const cu = background.get({ [QDIM]: q, contentscode: 'oecdmod_mean' });
  return round((hh / cu) * totalFactor);
});

// Fuel: litres per consumption unit in households that have a car, and current pump prices.
const carShare = 1 - cars.get({ contentscode: 'autolkm_1' }) / 100;
const pump = (code) => mean(FUEL_MONTHS.map((m) => fuel.get({ timeperiod_m: m, coicop_13_20160512: code })));
const petrolPrice = pump('0700200');
const dieselPrice = pump('0700100');
const fuelSpend = QUINTILES.map((q) => (spend('07221', q) + spend('07222', q)));
const fuelSpendAll = spend('07221', 'SS') + spend('07222', 'SS');
const petrolPrice2022 = mean(BASE_MONTHS.map((m) => fuel.get({ timeperiod_m: m, coicop_13_20160512: '0700200' })));
const dieselPrice2022 = mean(BASE_MONTHS.map((m) => fuel.get({ timeperiod_m: m, coicop_13_20160512: '0700100' })));
// 2022 spending split by fuel, turned into litres at 2022 prices.
const litresAll = spend('07222', 'SS') / petrolPrice2022 + spend('07221', 'SS') / dieselPrice2022;

const out = {
  description: 'Oletuskulutus kulutusyksikköä kohden vuodessa tuloviidenneksittäin, nykyhinnoin. Lähteenä Tilastokeskuksen kulutustutkimus 2022, hinnat korotettu kuluttajahintaindeksillä.',
  generated_by: 'scripts/extract/spending.js',
  priceLevel: `${LATEST_MONTHS[0]}–${LATEST_MONTHS.at(-1)}`,
  surveyYear: 2022,
  sources: Object.fromEntries([SURVEY, BACKGROUND, CPI, FUEL, CARS].map((id) => [id, { fetched_at: index[id]?.fetched_at, sha256: index[id]?.sha256 }])),
  quintiles: {
    disposableIncomePerConsumptionUnit: income,
    note: 'Kotitalouden käytettävissä olevat tulot jaettuna OECD:n muunnetuilla kulutusyksiköillä, viidenneksen keskiarvo, korotettu nykyhintoihin kokonaisindeksillä.',
    source: { id: BACKGROUND, locator: 'Kaytetmk_1_mean / oecdmod_mean, vuosi 2022' },
  },
  priceFactorTotal: Number(totalFactor.toFixed(4)),
  groups,
  fuel: {
    carShare: Number(carShare.toFixed(3)),
    litresPerConsumptionUnitInCarHousehold: round(litresAll / carShare),
    litresByQuintileAllHouseholds: QUINTILES.map((q, i) => round(spend('07222', q) / petrolPrice2022 + spend('07221', q) / dieselPrice2022)),
    pumpPrice: { petrol: Number(petrolPrice.toFixed(3)), diesel: Number(dieselPrice.toFixed(3)), months: `${FUEL_MONTHS[0]}–${FUEL_MONTHS.at(-1)}` },
    note: 'Polttoainemenot (diesel ja bensiini) muutettu litroiksi vuoden 2022 keskihinnoilla ja jaettu autollisten kotitalouksien osuudella. Oletus koskee kotitaloutta, jolla on auto.',
    source: [
      { id: SURVEY, locator: 'COICOP 07.2.2.1 Diesel ja 07.2.2.2 Bensiini, kulutusyksikköä kohden' },
      { id: FUEL, locator: 'Diesel ja Bensiini 95 E10, keskihinta' },
      { id: CARS, locator: '100 % − osuus kotitalouksista, joilla ei ole yhtään autoa' },
    ],
    check: { fuelSpendAll, fuelSpendByQuintile: fuelSpend },
  },
};
delete out.fuel.check;

const file = path.join(ROOT, 'data/2027/spending.json');
await writeFile(file, `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote ${path.relative(ROOT, file)}`);
console.log('income per CU by quintile', income, 'price factor', totalFactor.toFixed(4));
for (const [id, g] of Object.entries(groups)) console.log(id.padEnd(24), g.perConsumptionUnit.join('\t'));
console.log('fuel', out.fuel);
