// Every plan file is well-formed: each measure cites known sources, and every parameter
// it changes exists in the baseline (so a typo cannot silently do nothing).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { CATEGORIES, MODULES, baselineParams, calculate } from '../engine/index.js';

const read = async (f) => JSON.parse(await readFile(new URL(f, import.meta.url), 'utf8'));
const files = {
  incomeTax: await read('../data/2027/income-tax.json'),
  consumption: await read('../data/2027/consumption.json'),
  benefits: await read('../data/2027/benefits.json'),
};
const spending = await read('../data/2027/spending.json');
const municipalities = await read('../data/2027/municipalities.json');
const toimeentulotukiHousing = await read('../data/2027/toimeentulotuki-housing.json');
const manifest = await read('../sources/manifest.json');
const sourceIds = new Set(manifest.sources.map((s) => s.id));
const planFiles = (await readdir(new URL('../plans/', import.meta.url))).filter((f) => f.endsWith('.json') && f !== 'index.json');
const plans = await Promise.all(planFiles.map((f) => read(`../plans/${f}`)));
const base = baselineParams(files);

const CONFIDENCE = ['exact', 'interpreted'];
// Maps whose keys are spending groups rather than fixed parameter names.
const GROUP_KEYED = { consumption: ['vatGroupRates', 'priceChanges'] };
// Housing allowance municipality groups: a plan may add a group (e.g. Helsinki on its own).
const municipalityNames = new Set(municipalities.municipalities.map((m) => m.name));
const HOUSING_GROUPS = {
  'asumistuki.maxCosts': (where, v) => {
    assert.ok(Array.isArray(v.byPersons) && v.byPersons.length === 4 && Number.isFinite(v.perExtraPerson), `${where}: needs byPersons[4] and perExtraPerson`);
  },
  'asumistuki.municipalityGroups': (where, v) => {
    assert.ok(Array.isArray(v), `${where}: must be a list`);
    for (const name of v) assert.ok(municipalityNames.has(name), `${where}: unknown municipality ${name}`);
  },
};

function checkPath(module, change, baseValue, where) {
  for (const [key, value] of Object.entries(change)) {
    const groupKeyed = where.length === 0 && GROUP_KEYED[module]?.includes(key);
    if (groupKeyed) {
      for (const g of Object.keys(value)) assert.ok(g in spending.groups, `${module}.${key}.${g}: unknown spending group`);
      continue;
    }
    const housing = module === 'benefits' && HOUSING_GROUPS[where.join('.')];
    if (housing) {
      housing(`${module}.${[...where, key].join('.')}`, value);
      continue;
    }
    assert.ok(baseValue && key in baseValue, `${module}.${[...where, key].join('.')}: not a baseline parameter`);
    const b = baseValue[key];
    if (value && typeof value === 'object' && !Array.isArray(value)) checkPath(module, value, b, [...where, key]);
    else if (Array.isArray(b)) assert.ok(Array.isArray(value), `${module}.${[...where, key].join('.')}: must be a list`);
  }
}

const checkSources = (list, where) => {
  assert.ok(Array.isArray(list) && list.length > 0, `${where}: no sources`);
  for (const s of list) {
    assert.ok(sourceIds.has(s.id), `${where}: unknown source ${s.id}`);
    assert.ok(s.locator && s.excerpt, `${where}: source needs locator and excerpt`);
  }
};

test('there is at least one plan', () => assert.ok(plans.length > 0));

test('plans/index.json lists exactly the plan files, by id', async () => {
  const index = await read('../plans/index.json');
  assert.deepEqual([...index].sort(), plans.map((p) => p.id).sort());
  for (const p of plans) assert.ok(planFiles.includes(`${p.id}.json`), `${p.id}: file name must match id`);
});

for (const plan of plans) {
  test(`plan ${plan.id} is well-formed`, () => {
    assert.ok(plan.party && plan.document?.title && sourceIds.has(plan.document.source));
    const ids = new Set();
    for (const m of plan.measures) {
      assert.ok(!ids.has(m.id), `duplicate measure ${m.id}`);
      ids.add(m.id);
      assert.ok(m.title, `${m.id}: title`);
      assert.ok(CATEGORIES.includes(m.category), `${m.id}: category ${m.category}`);
      assert.ok(CONFIDENCE.includes(m.confidence), `${m.id}: confidence ${m.confidence}`);
      if (m.confidence === 'interpreted') assert.ok(m.note, `${m.id}: interpreted measures explain the interpretation`);
      checkSources(m.sources, m.id);
      for (const [module, change] of Object.entries(m.changes)) {
        assert.ok(MODULES.includes(module), `${m.id}: module ${module}`);
        checkPath(module, change, base[module], []);
      }
    }
    for (const list of ['notCalculable', 'companyLevel', 'outOfScope']) {
      for (const item of plan[list] ?? []) {
        assert.ok(item.title, `${list}: title`);
        checkSources(item.sources, `${list}: ${item.title}`);
      }
    }
  });
}

const model = { files, spending, municipalities, toimeentulotukiHousing, plans };

test('calculate returns a result per plan with category totals that add up', () => {
  for (const input of [
    { wage: 42000, municipality: 'Tampere', church: 'lutheran', drives: true },
    { wage: 0, municipality: 'Helsinki', unemployedMonths: 12, children: 2, children10to17: 1, singleParent: true, housing: { type: 'rent', rent: 950 }, toimeentulotuki: true },
  ]) {
    const r = calculate(input, model);
    assert.equal(r.plans.length, plans.length);
    for (const p of r.plans) {
      const sum = Object.values(p.byCategory).reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(sum - p.total) < 0.05, `${p.id}: categories ${sum} vs total ${p.total}`);
      const measures = p.measures.reduce((a, m) => a + m.total, 0) + p.interaction;
      assert.ok(Math.abs(measures - p.total) < 0.05, `${p.id}: measures do not add up`);
    }
  }
});

test('a plan with no measures leaves everyone exactly where they are', () => {
  const r = calculate({ wage: 30000, municipality: 'Helsinki' }, { ...model, plans: [{ id: 'none', party: 'x', measures: [] }] });
  assert.equal(r.plans[0].total, 0);
});

test('unknown municipality is an error', () => {
  assert.throws(() => calculate({ wage: 1, municipality: 'Atlantis' }, model));
});
