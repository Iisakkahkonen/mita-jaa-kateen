import { readFileSync } from 'node:fs';
import { calculate } from '../../engine/index.js';
const R = (p) => JSON.parse(readFileSync(new URL('../../' + p, import.meta.url), 'utf8'));
const files = { incomeTax: R('data/2027/income-tax.json'), consumption: R('data/2027/consumption.json'), benefits: R('data/2027/benefits.json') };
const plans = R('plans/index.json').map((id) => R(`plans/${id}.json`));
const model = { files, spending: R('data/2027/spending.json'), municipalities: R('data/2027/municipalities.json'), toimeentulotukiHousing: R('data/2027/toimeentulotuki-housing.json'), plans };
const H = (o) => ({ type: 'rent', rent: 0, waterSeparate: false, heatingSeparate: false, heatingRegion: 'base', ...o });
const personas = {
  'työtön Helsinki 750 vuokra': { wage: 0, municipality: 'Helsinki', unemployedMonths: 12, toimeentulotuki: true, housing: H({ rent: 750 }) },
  'työtön yksinhuoltaja 2 lasta (10-17v) Helsinki 1000 vuokra': { wage: 0, municipality: 'Helsinki', unemployedMonths: 12, toimeentulotuki: true, children: 2, children10to17: 2, singleParent: true, housing: H({ rent: 1000 }) },
  'työtön osa-aikainen Tampere, 6000 palkka': { wage: 6000, municipality: 'Tampere', unemployedMonths: 12, toimeentulotuki: true, housing: H({ rent: 600 }) },
  'opiskelija Turku 9kk, 5000 palkka': { wage: 5000, municipality: 'Turku', study: 'allYear', housing: H({ rent: 450 }) },
  'yksinhuoltaja 2 lasta Pori 28000': { wage: 28000, municipality: 'Pori', children: 2, childrenUnder3: 1, singleParent: true, housing: H({ rent: 800, waterSeparate: true }) },
  'omistaja 45000 Espoo': { wage: 45000, municipality: 'Espoo', housing: H({ type: 'ownerShare', maintenance: 300, loanInterest: 250 }) },
};
for (const [name, input] of Object.entries(personas)) {
  const r = calculate({ church: 'none', ...input }, model);
  console.log(`\n## ${name}: benefits ${JSON.stringify(Object.fromEntries(r.baseline.benefits.lines.map((l) => [l.key, l.amount])))} net ${r.baseline.netIncome}`);
  for (const p of r.plans) console.log(`  ${p.party.padEnd(18)} ${String(p.total).padStart(9)}  ben ${p.byCategory.benefits}  tax ${p.byCategory.incomeTax}  int ${p.interaction} | ${p.measures.filter((m) => m.category === 'benefits' && m.total).map((m) => `${m.id}:${m.total}`).join(' ')}`);
}
