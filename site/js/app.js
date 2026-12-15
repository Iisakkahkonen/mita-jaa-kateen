// Entry point for the main page. Everything here runs in the browser only;
// nothing the user types is sent anywhere. Data files are read from this same site.
// The language only changes what is shown; the calculation is the same in every language.
import './sw-register.js';
import { BASELINE_YEAR, calculate } from '../engine/index.js';
import { values } from '../engine/params.js';
import { vatRate } from '../engine/consumption.js';
import { PAGES, lang, setLang, t, richParts, langDir } from './i18n.js';
import { el, eur, eurPlain, money, decimal, pct, sourceList, paramInfo, formatValue, label, inLang, richNodes } from './ui.js';
import {
  loadTranslations, planText, partyName, paramNote, spendingLabel,
  initMunicipalities, muniDisplay, muniLookup, muniSearch,
} from './content.js';
import { renderShareImage } from './share.js';

const STORAGE_KEY = 'mjk-inputs';
const form = document.getElementById('form');
const result = document.getElementById('result');
const statusLine = document.getElementById('status');
const formError = document.getElementById('form-error');
const remember = document.getElementById('remember');
const forget = document.getElementById('forget');

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const getJson = (path) => fetch(new URL(path, import.meta.url)).then((r) => {
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
});

let loaded;
try {
  loaded = await Promise.all([
    getJson(`../data/${BASELINE_YEAR}/income-tax.json`),
    getJson(`../data/${BASELINE_YEAR}/consumption.json`),
    getJson(`../data/${BASELINE_YEAR}/benefits.json`),
    getJson(`../data/${BASELINE_YEAR}/spending.json`),
    getJson(`../data/${BASELINE_YEAR}/municipalities.json`),
    getJson(`../data/${BASELINE_YEAR}/toimeentulotuki-housing.json`),
    getJson('../sources/manifest.json'),
    getJson('../plans/index.json'),
    loadTranslations(getJson, BASELINE_YEAR),
  ]);
} catch (error) {
  formError.hidden = false;
  formError.textContent = t('err.load');
  throw error;
}
const [incomeTaxFile, consumptionFile, benefitsFile, spending, municipalities, toimeentulotukiHousing, manifest, planIndex] = loaded;
const plans = await Promise.all(planIndex.map((id) => getJson(`../plans/${id}.json`)));
const model = { files: { incomeTax: incomeTaxFile, consumption: consumptionFile, benefits: benefitsFile }, spending, municipalities, toimeentulotukiHousing, plans };
const sources = Object.fromEntries(manifest.sources.map((s) => [s.id, s]));
const ctx = { sources, files: model.files, municipalities, toimeentulotukiHousing, paramNote, muniName: muniDisplay };
initMunicipalities(municipalities.municipalities);

// --- Static text and language switching --------------------------------------------
// The Swedish and English pages are generated from the Finnish one (scripts/i18n-pages.js),
// so they load already translated. Switching language here re-applies the same texts in
// place, so nothing typed is lost, and updates the address to the other language's page.

const siteRoot = new URL('../', import.meta.url);
const pageUrl = (path) => new URL(path, siteRoot).href;

function applyStaticText() {
  const l = lang();
  document.documentElement.lang = l;
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
  for (const node of document.querySelectorAll('[data-i18n-rich]')) {
    node.replaceChildren(...richNodes(richParts(t(node.dataset.i18nRich)), (href) => (href.startsWith('page:') ? pageUrl(PAGES[href.slice(5)][l]) : href)));
  }
  for (const node of document.querySelectorAll('[data-i18n-attr]')) {
    for (const pair of node.dataset.i18nAttr.split(';')) {
      const [attr, key] = pair.split(':');
      node.setAttribute(attr, t(key));
    }
  }
  for (const node of document.querySelectorAll('a[data-page]')) node.href = pageUrl(PAGES[node.dataset.page][l]);
  for (const node of document.querySelectorAll('a[data-lang-link]')) {
    if (node.dataset.langLink === l) node.setAttribute('aria-current', 'true');
    else node.removeAttribute('aria-current');
  }
  for (const node of document.querySelectorAll('[data-lang-link]')) node.href = pageUrl(langDir(node.dataset.langLink));
  for (const [id, g] of Object.entries(spending.groups)) {
    const labelNode = document.querySelector(`label[for="spend-${id}"]`);
    if (labelNode) labelNode.textContent = spendingLabel(id, g.label);
  }
}

function switchLanguage(next) {
  if (next === lang()) return;
  const fiMuni = muniLookup(muniInput.value);
  setLang(next);
  applyStaticText();
  if (fiMuni) muniInput.value = muniDisplay(fiMuni);
  if (formError.textContent && !formError.hidden) runValidation();
  if (!result.hidden && lastRun) render(lastRun.input, lastRun.result, { focus: false });
  history.replaceState(null, '', pageUrl(langDir(next)) + location.hash);
  statusLine.textContent = t('lang.switched');
}

for (const link of document.querySelectorAll('.lang-switch a[data-lang-link]')) {
  link.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    switchLanguage(link.dataset.langLink);
    link.focus();
  });
}

// --- Municipality combobox --------------------------------------------------------------

const muniInput = document.getElementById('municipality');
const muniList = document.getElementById('municipality-list');

let muniMatches = [];
let muniActive = -1;

function closeMuniList() {
  muniList.hidden = true;
  muniInput.setAttribute('aria-expanded', 'false');
  muniInput.removeAttribute('aria-activedescendant');
  muniActive = -1;
}

function selectMuni(fiName) {
  muniInput.value = muniDisplay(fiName);
  closeMuniList();
  clearFieldError(muniInput);
  updatePlaceholders();
}

function renderMuniList(query) {
  muniMatches = muniSearch(query);
  muniActive = muniMatches.length === 1 ? 0 : -1;
  muniList.replaceChildren();
  if (!muniMatches.length) {
    muniList.append(el('li', { class: 'empty', role: 'option', 'aria-disabled': 'true', 'aria-selected': 'false' }, t('municipality.noMatches')));
  } else {
    muniMatches.forEach((m, i) => {
      const opt = el('li', { id: `muni-opt-${i}`, role: 'option', 'aria-selected': i === muniActive ? 'true' : 'false' },
        m.shown,
        m.viaAlias && m.alias ? el('span', { class: 'alias' }, ` (${m.alias})`) : null);
      opt.addEventListener('mousedown', (e) => { e.preventDefault(); selectMuni(m.fi); });
      muniList.append(opt);
    });
  }
  muniList.hidden = false;
  muniInput.setAttribute('aria-expanded', 'true');
  if (muniActive >= 0) muniInput.setAttribute('aria-activedescendant', `muni-opt-${muniActive}`);
  else muniInput.removeAttribute('aria-activedescendant');
}

function highlightMuni(idx) {
  if (!muniMatches.length) return;
  muniActive = (idx + muniMatches.length) % muniMatches.length;
  for (let i = 0; i < muniList.children.length; i++) {
    muniList.children[i].setAttribute('aria-selected', i === muniActive ? 'true' : 'false');
  }
  const activeEl = muniList.children[muniActive];
  activeEl?.scrollIntoView({ block: 'nearest' });
  muniInput.setAttribute('aria-activedescendant', activeEl.id);
}

muniInput.addEventListener('focus', () => renderMuniList(muniInput.value));
muniInput.addEventListener('input', () => renderMuniList(muniInput.value));
muniInput.addEventListener('blur', () => {
  const exact = muniLookup(muniInput.value);
  if (exact) muniInput.value = muniDisplay(exact);
  closeMuniList();
});
muniInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (muniList.hidden) renderMuniList(muniInput.value);
    highlightMuni(muniActive + 1);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (muniList.hidden) renderMuniList(muniInput.value);
    highlightMuni(muniActive <= 0 ? muniMatches.length - 1 : muniActive - 1);
  } else if (e.key === 'Enter' && !muniList.hidden && muniActive >= 0) {
    e.preventDefault();
    selectMuni(muniMatches[muniActive].fi);
  } else if (e.key === 'Escape' && !muniList.hidden) {
    e.preventDefault();
    closeMuniList();
  }
});

const spendingFields = document.getElementById('spending-fields');
for (const [id, g] of Object.entries(spending.groups)) {
  const inputId = `spend-${id}`;
  spendingFields.append(el('div', { class: 'field' },
    el('label', { for: inputId }, spendingLabel(id, g.label)),
    el('input', { id: inputId, name: inputId, type: 'number', inputmode: 'numeric', min: '0', step: '1', 'data-group': id })));
}

// --- Reading and checking the form -------------------------------------------------------

function readForm() {
  const data = new FormData(form);
  const num = (name) => {
    const v = data.get(name);
    return v === null || v === '' ? null : Number(v);
  };
  const rawMuni = (data.get('municipality') || '').trim();
  const input = {
    wage: num('wage') ?? 0,
    pension: (num('pension') ?? 0) * 12,
    partialPension: data.get('partialPension') === 'on',
    municipality: muniLookup(rawMuni) ?? rawMuni,
    church: data.get('church') || 'none',
    drives: data.get('drives') === 'yes',
    birthYear: num('birthYear') || undefined,
    children: num('children') ?? 0,
    singleParent: data.get('singleParent') === 'on',
    commuteKm: num('commuteKm') ?? 0,
    unionFee: num('unionFee') ?? 0,
    unemploymentFundFee: num('unemploymentFundFee') ?? 0,
    bikeBenefit: num('bikeBenefit') ?? 0,
    capitalIncome: num('capitalIncome') ?? 0,
    householdWork: num('householdWork') ?? 0,
    householdCareWork: num('householdCareWork') ?? 0,
    longTermUnemployedStartingWork: data.get('longTermUnemployedStartingWork') === 'on',
    childrenUnder3: num('childrenUnder3') ?? 0,
    children10to17: num('children10to17') ?? 0,
    unemployedMonths: num('unemployedMonths') ?? 0,
    wageWhileUnemployed: num('wageWhileUnemployed'),
    study: data.get('study') || 'none',
    aidMonths: num('aidMonths'),
    noDegree: data.get('noDegree') === 'on',
    toimeentulotuki: data.get('toimeentulotuki') === 'on',
    workCondition: data.get('workCondition') === 'on',
    parentsIncome: num('parentsIncome'),
    parentsChildren: num('parentsChildren') ?? 0,
    housing: {
      type: data.get('housingType') || 'rent',
      rent: num('rent') ?? 0,
      maintenance: num('maintenance') ?? 0,
      loanInterest: num('loanInterest') ?? 0,
      waterSeparate: data.get('waterSeparate') === 'on',
      heatingSeparate: data.get('heatingSeparate') === 'on',
      heatingRegion: data.get('heatingRegion') || 'base',
      area: num('area') ?? 0,
      builtBefore1974: data.get('builtBefore1974') === 'on',
    },
    assets: num('assets') ?? 0,
    fuelType: data.get('fuelType') || 'petrol',
    fuelLitres: num('fuelLitres') === null ? null : num('fuelLitres') * 12,
    spending: {},
  };
  for (const id of Object.keys(spending.groups)) {
    const v = num(`spend-${id}`);
    if (v !== null) input.spending[id] = v * 12;
  }
  return input;
}

// Months outside full-time study, when unemployment benefit is possible (työttömyysturvalaki 2 luku 10 §).
const FREE_MONTHS = { none: 12, allYear: 0, untilSpring: 7, fromAutumn: 8 };
// Study-aid months a student would normally use in the year.
const AID_MONTHS = { allYear: 9, untilSpring: 5, fromAutumn: 4 };
const freeMonths = (study) => FREE_MONTHS[study] ?? 12;

/** The first problem with the input, as { field, key, params }, or null. */
function validate(input) {
  if (!(input.wage >= 0) || form.wage.value === '') return { field: 'wage', key: 'err.wage' };
  if (!(input.pension >= 0)) return { field: 'pension', key: 'err.pension' };
  if (!(input.housing.area >= 0)) return { field: 'area', key: 'err.area' };
  if (!input.municipality) return { field: 'municipality', key: 'err.municipality' };
  if (!muniLookup(input.municipality)) return { field: 'municipality', key: 'err.municipalityList' };
  if (input.birthYear && (input.birthYear < 1900 || input.birthYear > BASELINE_YEAR)) return { field: 'birthYear', key: 'err.birthYear' };
  const free = freeMonths(input.study);
  const u = input.unemployedMonths;
  if (!(u >= 0 && u <= 12 && Number.isInteger(u))) return { field: 'unemployedMonths', key: 'err.unemployedMonths' };
  if (u > free) return { field: 'unemployedMonths', key: 'err.unemployedStudy', params: { max: free } };
  if (input.aidMonths !== null && !(input.aidMonths >= 0 && input.aidMonths <= 12 && Number.isInteger(input.aidMonths))) return { field: 'aidMonths', key: 'err.aidMonths' };
  if (input.parentsIncome !== null && !(input.parentsIncome >= 0)) return { field: 'parentsIncome', key: 'err.parentsIncome' };
  if (!(input.parentsChildren >= 0 && Number.isInteger(input.parentsChildren))) return { field: 'parentsChildren', key: 'err.parentsChildren' };
  if (input.childrenUnder3 > input.children) return { field: 'childrenUnder3', key: 'err.under3' };
  if (input.childrenUnder3 + input.children10to17 > input.children) return { field: 'children10to17', key: 'err.childAges' };
  if (input.wageWhileUnemployed !== null && input.wageWhileUnemployed > input.wage) return { field: 'wageWhileUnemployed', key: 'err.wageWhileUnemployed' };
  return null;
}

function clearFieldError(field) {
  if (field.getAttribute('aria-invalid') !== 'true') return;
  field.removeAttribute('aria-invalid');
  const ids = (field.getAttribute('aria-describedby') || '').split(' ').filter((id) => id && id !== 'form-error');
  if (ids.length) field.setAttribute('aria-describedby', ids.join(' '));
  else field.removeAttribute('aria-describedby');
}

/** Shows the first problem, if any, next to the submit button and on the field. Returns it. */
function runValidation({ focus = false } = {}) {
  for (const f of form.querySelectorAll('[aria-invalid="true"]')) clearFieldError(f);
  const problem = validate(readForm());
  formError.hidden = !problem;
  formError.textContent = problem ? t(problem.key, problem.params) : '';
  if (problem) {
    const field = form.elements[problem.field];
    // A field inside the closed "Tarkenna" section must be visible before it can take focus.
    if (field.closest('details') && !field.closest('details').open) field.closest('details').open = true;
    field.setAttribute('aria-invalid', 'true');
    const ids = (field.getAttribute('aria-describedby') || '').split(' ').filter(Boolean);
    if (!ids.includes('form-error')) field.setAttribute('aria-describedby', [...ids, 'form-error'].join(' '));
    if (focus) field.focus();
  }
  return problem;
}

// Shows only the fields that apply to the chosen situation.
function updateVisibility() {
  const type = form.housingType.value;
  for (const box of form.querySelectorAll('[data-show]')) box.hidden = !box.dataset.show.split(' ').includes(type);
  const months = Number(form.unemployedMonths.value);
  const study = form.study.value;
  form.querySelector('[data-show-unemployed]').hidden = !(months > 0);
  form.querySelector('[data-show-study]').hidden = study === 'none';
  form.aidMonths.placeholder = String(AID_MONTHS[study] ?? '');
  form.unemployedMonths.max = String(freeMonths(study));
  // The waiting period only matters when a spell starts during the year, for someone without a degree.
  const spellStarts = months > 0 && months < 12;
  const noDegreeShown = spellStarts && study !== 'untilSpring' && study !== 'allYear';
  form.querySelector('[data-show-no-degree]').hidden = !noDegreeShown;
  const parentsUnemployed = type === 'parents' && months > 0;
  form.querySelector('[data-show-work-condition]').hidden = !((noDegreeShown && form.noDegree.checked) || parentsUnemployed);
  form.querySelector('[data-show-parents-children]').hidden = !(parentsUnemployed && !form.workCondition.checked);
  form.querySelector('[data-show-heating]').hidden = !form.heatingSeparate.checked;
  // Pensioners' housing allowance counts heating by floor area, for a full pension without children.
  const pension = Number(form.pension.value) > 0;
  form.querySelector('[data-show-pension]').hidden = !pension;
  const pensioner = pension && !form.partialPension.checked && !(Number(form.children.value) > 0);
  const heats = form.heatingSeparate.checked || type === 'ownerHouse';
  form.querySelector('[data-show-pensioner-heating]').hidden = !(pensioner && heats && !['none', 'parents'].includes(type));
  const wage = Number(form.wage.value) || 0;
  form.wageWhileUnemployed.placeholder = String(months === 12 ? wage : 0);
}

// Shows the defaults the calculation would use as placeholders, so a person sees
// what they are overriding.
function updatePlaceholders() {
  updateVisibility();
  const input = readForm();
  if (validate(input)) return;
  try {
    const { household } = calculate({ ...input, drives: true, spending: {} }, { ...model, plans: [] });
    for (const [id, v] of Object.entries(household.defaults)) {
      document.getElementById(`spend-${id}`).placeholder = String(Math.round(v / 12));
    }
    document.getElementById('fuelLitres').placeholder = String(Math.round((household.fuel?.litres ?? 0) / 12));
  } catch { /* incomplete input: keep old placeholders */ }
}

// --- Saving inputs (opt-in) ---------------------------------------------------------------

function saveInputs() {
  if (!remember.checked) return;
  const saved = {};
  for (const f of form.elements) {
    if (!f.name) continue;
    if (f.type === 'checkbox') saved[f.name] = f.checked;
    else if (f.type === 'radio') { if (f.checked) saved[f.name] = f.value; }
    else saved[f.name] = f.value;
  }
  // Always store the Finnish municipality name, so saved data works in every language.
  if (saved.municipality) saved.municipality = muniLookup(saved.municipality) ?? saved.municipality;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  forget.hidden = false;
}

function restoreInputs() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch { saved = null; }
  if (!saved) return;
  // Inputs saved before the study question: a number of study months.
  if (!('study' in saved) && Number(saved.studyMonths) > 0) saved.study = Number(saved.studyMonths) <= 5 ? 'untilSpring' : 'allYear';
  if (saved.housingType === 'none' && !('study' in saved)) saved.housingType = 'parents';
  for (const f of form.elements) {
    if (!f.name || !(f.name in saved)) continue;
    if (f.type === 'checkbox') f.checked = saved[f.name];
    else if (f.type === 'radio') f.checked = saved[f.name] === f.value;
    else f.value = saved[f.name];
  }
  const fiMuni = muniLookup(muniInput.value);
  if (fiMuni) muniInput.value = muniDisplay(fiMuni);
  remember.checked = true;
  forget.hidden = false;
}

forget.addEventListener('click', () => {
  localStorage.removeItem(STORAGE_KEY);
  remember.checked = false;
  forget.hidden = true;
  form.reset();
  updatePlaceholders();
  result.hidden = true;
  result.replaceChildren();
  lastRun = null;
  statusLine.textContent = t('forgotten');
  remember.focus();
});
// Unticking "remember" deletes the saved copy but keeps what is on the screen.
remember.addEventListener('change', () => {
  if (remember.checked || forget.hidden) return;
  localStorage.removeItem(STORAGE_KEY);
  forget.hidden = true;
  statusLine.textContent = t('forgotten');
});

// --- Results ------------------------------------------------------------------------------

function changedParams(measure) {
  const out = [];
  for (const [module, change] of Object.entries(measure.changes ?? {})) {
    for (const [key, value] of Object.entries(change)) {
      const baseParams = values(model.files[module]);
      // Groups without their own rate use their class rate; show that rate as the baseline.
      const base = key === 'vatGroupRates'
        ? Object.fromEntries(Object.keys(value).map((g) => [g, vatRate(baseParams, spending, g)]))
        : baseParams[key];
      out.push({ module, key, value, base });
    }
  }
  return out;
}

/** A piece of translated text, marked with its language if it fell back to Finnish. */
const text = (tag, attrs, tr) => inLang(tr.lang, el(tag, attrs, tr.text));

function measureDetail(planFile, m, year) {
  const measure = planFile.measures.find((x) => x.id === m.id);
  const tr = planText(planFile).measure(m.id);
  const box = el('div', { class: 'detail' });
  if (tr.note) box.append(text('p', {}, tr.note));
  box.append(el('h4', {}, t('detail.sources')), sourceList(measure.sources, ctx));
  const params = changedParams(measure);
  if (params.length) {
    box.append(el('h4', {}, t('detail.params')));
    for (const p of params) {
      box.append(
        el('p', { class: 'param-name' }, label(p.key)),
        el('div', { class: 'param-compare' },
          el('div', {}, el('span', { class: 'compare-label' }, t('detail.law', { year })), formatValue(p.key, p.base, p.value)),
          el('div', {}, el('span', { class: 'compare-label' }, t('detail.model')), formatValue(p.key, p.value))),
      );
    }
  }
  if (m.lines.length) {
    box.append(el('h4', {}, t('detail.impact')));
    box.append(el('ul', { class: 'lines' }, ...m.lines.map((l) => el('li', {}, `${label(l.key)}: ${eur(l.amount)}`))));
  }
  return box;
}

let detailSeq = 0;
/**
 * A button that shows or hides a detail box right after itself (or after its table
 * row). The box is built when first opened. `name` says what the details are about, for
 * screen readers.
 */
function toggleButton(buttonLabel, name, makeDetail, wrap = (d) => d) {
  const id = `detail-${++detailSeq}`;
  const button = el('button', { type: 'button', class: 'link toggle', 'aria-expanded': 'false', 'aria-controls': id, 'aria-label': t('toggle.for', { label: buttonLabel, item: name }) }, buttonLabel);
  let detail = null;
  button.addEventListener('click', () => {
    const open = button.getAttribute('aria-expanded') === 'true';
    if (open) {
      detail?.remove();
      detail = null;
    } else {
      const inner = makeDetail();
      inner.id = id;
      detail = wrap(inner);
      // Table rows get their detail as the next row; elsewhere it follows the button.
      const row = button.closest('tr');
      if (row) row.after(detail);
      else button.after(detail);
    }
    button.setAttribute('aria-expanded', String(!open));
  });
  return button;
}

function notCountedList(planFile, kind, title) {
  const items = planFile[kind] ?? [];
  if (!items.length) return null;
  const tr = planText(planFile);
  return el('div', { class: 'not-counted-group' },
    el('h4', {}, title),
    el('ul', {}, ...items.map((item, i) => {
      const it = tr.item(kind, i);
      return el('li', {},
        text('span', { class: 'nc-title' }, it.title),
        it.amount ? el('span', { class: 'muted' }, ' (', text('span', {}, it.amount), ')') : null,
        it.reason ? text('p', { class: 'muted small' }, it.reason) : null,
        el('details', { class: 'src' }, el('summary', {}, t('source.summary')), sourceList(item.sources, ctx)));
    })));
}

const CATEGORIES = ['incomeTax', 'benefits', 'vat', 'fuelAndExcise', 'other'];
const signClass = (x) => (x > 0.5 ? 'up' : x < -0.5 ? 'down' : 'zero');

function planCard(planResult, year) {
  const planFile = plans.find((p) => p.id === planResult.id);
  const tr = planText(planFile);
  const headingId = `plan-${planResult.id}-title`;
  const card = el('article', { class: 'card plan', id: `plan-${planResult.id}`, 'aria-labelledby': headingId, tabindex: '-1' });
  const docSource = sources[planResult.document.source];
  card.append(
    text('h3', { id: headingId }, tr.party),
    el('p', { class: 'plan-doc muted small' }, `${t('plan.document')}: `,
      docSource ? inLang(tr.document.lang, el('a', { href: docSource.url, rel: 'noopener noreferrer' }, tr.document.text)) : text('span', {}, tr.document)),
    el('p', { class: `big ${signClass(planResult.total)}` }, t('perYear', { amount: eur(planResult.total) })),
  );

  const table = el('table', { class: 'categories' },
    el('caption', { class: 'visually-hidden' }, `${tr.party.text}: ${t('summary.change')}`),
    el('tbody', {}, ...CATEGORIES
      .filter((cat) => !(cat === 'other' && !planResult.byCategory[cat]))
      .map((cat) => el('tr', {}, el('th', { scope: 'row' }, t(`cat.${cat}`)), el('td', {}, eur(planResult.byCategory[cat] ?? 0))))));
  card.append(table);

  const affecting = planResult.measures.filter((m) => Math.abs(m.total) >= 0.5);
  const list = el('ul', { class: 'measures' });
  for (const m of planResult.measures) {
    const mt = tr.measure(m.id);
    list.append(el('li', { class: Math.abs(m.total) < 0.5 ? 'zero' : '' },
      el('div', { class: 'measure-row' },
        el('span', { class: 'measure-title' }, text('span', {}, mt.title), ' ',
          el('span', { class: `badge ${m.confidence}`, title: t(`conf.${m.confidence}.title`) }, t(`conf.${m.confidence}`))),
        el('span', { class: 'measure-amount' }, eur(m.total))),
      toggleButton(t('toggle.measure'), mt.title.text, () => measureDetail(planFile, m, year))));
  }
  if (Math.abs(planResult.interaction) >= 0.5) {
    list.append(el('li', {}, el('div', { class: 'measure-row' },
      el('span', { class: 'measure-title' }, t('plan.interaction'), el('p', { class: 'muted small' }, t('plan.interactionText'))),
      el('span', { class: 'measure-amount' }, eur(planResult.interaction)))));
  }
  card.append(el('details', { class: 'measures-box' },
    el('summary', {}, t('plan.measures', { affecting: affecting.length, total: planResult.measures.length })), list));

  const groups = [
    notCountedList(planFile, 'notCalculable', t('plan.notCalculable')),
    notCountedList(planFile, 'companyLevel', t('plan.companyLevel')),
    notCountedList(planFile, 'outOfScope', t('plan.outOfScope')),
  ].filter(Boolean);
  const count = planResult.notCalculable.length + planResult.companyLevel.length + planResult.outOfScope.length;
  if (count) card.append(el('details', { class: 'not-counted' }, el('summary', {}, t('plan.notCounted', { count })), ...groups));
  return card;
}

const ASUMISTUKI_ZERO = ['housing', 'owner', 'student', 'assets'];

// How each benefit line was calculated, in the person's own numbers.
function benefitExplanation(key, r) {
  const d = r.baseline.benefits.detail;
  const box = el('div', { class: 'detail' });
  const steps = [];
  const extra = [];
  if (key === 'yleistuki') {
    const y = d.yleistuki;
    steps.push(t('yt.full', { amount: money(y.full), children: r.situation.children > 0 }));
    if (y.meansCut) steps.push(t('yt.means', { amount: money(y.meansCut) }));
    if (y.parentCut) steps.push(t('yt.parents', { amount: money(y.parentCut), partial: y.partial }));
    if (y.adjustCut) steps.push(t('yt.adjust', { amount: money(y.adjustCut) }));
    if (y.unpaidDays) steps.push(t('yt.unpaid', { days: y.unpaidDays, waiting: y.waiting }));
    steps.push(t('yt.total', { monthly: money(y.monthly), months: decimal(y.paidMonths), amount: money(y.amount) }));
    extra.push('yleistukiEligibility');
    if (y.blockedMonths || (r.situation.study ?? 'none') !== 'none') extra.push('studentUnemployment');
  } else if (key === 'opintoraha' || key === 'asumislisa') {
    const o = d.opintotuki;
    if (o.cancelled) steps.push(t('ot.cancelled', { months: o.studyMonths, cancelled: o.cancelled }));
    if (key === 'opintoraha') steps.push(t('ot.opintoraha', { monthly: money(o.monthlyOpintoraha), months: o.months, guardian: o.guardian ? money(o.guardian) : null }));
    if (key === 'opintoraha' && o.withParents) { steps.push(t('ot.withParents')); extra.push('opintorahaWithParents'); }
    else steps.push(t('ot.asumislisa', { monthly: money(o.monthlyAsumislisa), months: o.months }));
  } else if (key === 'asumistuki') {
    const a = d.asumistuki;
    steps.push(t('at.income', { amount: eurPlain(a.income), assets: r.situation.assets > 10000 }));
    steps.push(t('at.accepted', { amount: money(a.accepted), max: eurPlain(a.maxCost) }));
    steps.push(t('at.ownShare', { amount: money(a.ownShare) }));
    steps.push(t('at.total', { monthly: money(a.monthly), months: a.months, amount: money(a.amount) }));
    if (a.months < 12) { steps.push(t('at.studentMonths', { months: 12 - a.months })); extra.push('studentHousing'); }
  } else if (key === 'pensionerHousing') {
    const e = d.pensionerHousing;
    steps.push(t('eat.costs', { costs: money(e.costs), heating: e.heating ? money(e.heating) : null, area: e.area, water: e.water ? money(e.water) : null, max: money(e.maxCost), accepted: money(e.accepted) }));
    steps.push(t('eat.income', { income: eurPlain(e.income), assets: e.assetIncome > 0, wage: r.person.wage > 0 }));
    steps.push(t('eat.ownShare', { base: money(e.baseOwnShare), extra: money(e.extraOwnShare), limit: eurPlain(e.limit) }));
    steps.push(t('eat.total', { monthly: money(e.monthly), amount: money(e.amount) }));
    extra.push('pensionerHousingCosts', 'pensionerHousingAssets', 'pensionerHousingEligibility');
  } else if (key === 'lapsilisa') {
    steps.push(t('ll.total', { monthly: money(d.lapsilisa.monthly) }));
  } else if (key === 'toimeentulotuki') {
    const tt = d.toimeentulotuki;
    steps.push(t('tt.expenses', {
      basic: money(tt.basicAmount), housing: money(tt.acceptedHousing), name: muniDisplay(r.municipality.name),
      max: eurPlain(tt.maxHousing), capped: tt.housingCapped, water: tt.water ? money(tt.water) : null, expenses: money(tt.expenses),
    }));
    steps.push(t('tt.income', { income: money(tt.income), loan: tt.studentLoan ? money(tt.studentLoanPerMonth ?? tt.studentLoan) : null, deduction: tt.earnedDeduction ? money(tt.earnedDeduction) : null }));
    if (tt.assetsDeducted) steps.push(t('tt.assets', { amount: money(tt.assetsDeducted) }));
    steps.push(t('tt.total', { monthly: money(tt.monthly), amount: money(tt.amount), months: tt.supportMonths ?? 12 }));
    if (tt.studentNoAidMonths) { steps.push(t('tt.studentNoAid', { months: tt.studentNoAidMonths })); extra.push('toimeentulotukiStudents'); }
    extra.unshift('toimeentulotukiMonthly');
  }
  const paramKey = { opintoraha: 'opintotuki', asumislisa: 'opintotuki' }[key] ?? key;
  box.append(steps.length > 1 ? el('ul', { class: 'lines' }, ...steps.map((x) => el('li', {}, x))) : el('p', {}, steps[0]), paramInfo(paramKey, r, ctx), ...extra.map((k) => paramInfo(k, r, ctx)));
  return box;
}

const detailRow = (inner) => el('tr', { class: 'detail-row' }, el('td', { colspan: '3' }, inner));

function linesTable(caption, lines, total, makeToggle) {
  return el('div', { class: 'table-scroll' }, el('table', { class: 'baseline-lines' },
    el('caption', { class: 'visually-hidden' }, caption),
    el('thead', { class: 'visually-hidden' }, el('tr', {},
      el('th', { scope: 'col' }, t('base.item')), el('th', { scope: 'col' }, t('base.amount')), el('th', { scope: 'col' }, t('base.more')))),
    el('tbody', {},
      ...lines.map((line) => el('tr', {},
        el('th', { scope: 'row' }, label(line.key)),
        el('td', {}, eurPlain(line.amount)),
        el('td', { class: 'toggle-cell' }, makeToggle(line)))),
      el('tr', { class: 'total' }, el('th', { scope: 'row' }, t('base.total')), el('td', {}, eurPlain(total)), el('td')))));
}

function benefitsBox(r) {
  const ben = r.baseline.benefits;
  const lines = ben.lines.filter((l) => l.amount);
  const box = el('div', {});
  if (lines.length) {
    box.append(linesTable(t('base.benefits', { amount: eurPlain(ben.total) }), lines, ben.total,
      (line) => toggleButton(t('toggle.benefit'), label(line.key), () => benefitExplanation(line.key, r), detailRow)));
  }
  const tto = ben.detail.toimeentulotuki;
  if (tto && !tto.counted && tto.estimate > 0) box.append(el('p', { class: 'muted small' }, t('toimeentulotuki.notCounted', { amount: eurPlain(tto.estimate) })));
  const yt = ben.detail.yleistuki;
  if (yt.blockedMonths) box.append(el('p', { class: 'muted small' }, t('yleistukiZero.student', { months: yt.blockedMonths })));
  if (yt.belowMinimum) box.append(el('p', { class: 'muted small' }, t('yleistukiZero.minimum')));
  if (yt.note === 'pension') box.append(el('p', { class: 'muted small' }, t('yleistukiZero.pension')));
  if (ben.detail.opintotuki?.pensionBlocked) box.append(el('p', { class: 'muted small' }, t('opintotukiZero.pension')));
  const eat = ben.detail.pensionerHousing;
  const housed = !['none', 'parents'].includes(r.situation.housing.type);
  if (housed && eat?.reason === 'income') box.append(el('p', { class: 'muted small' }, t('pensionerHousingZero.income')));
  if (housed && eat?.reason === 'children') box.append(el('p', { class: 'muted small' }, t('pensionerHousingZero.children')));
  const reason = ben.detail.asumistuki.reason;
  if (ASUMISTUKI_ZERO.includes(reason) && !['none', 'parents'].includes(r.situation.housing.type)) box.append(el('p', { class: 'muted small' }, t(`asumistukiZero.${reason}`)));
  if (ben.detail.toimeentulotuki?.reason === 'aland') box.append(el('p', { class: 'muted small' }, t('base.aland')));
  box.append(el('p', { class: 'muted small' }, t('base.household')));
  return box;
}

function baselineSection(r) {
  const section = el('section', { class: 'card baseline', 'aria-labelledby': 'baseline-title' });
  const tax = r.baseline.incomeTax;
  const amount = eurPlain(r.baseline.netIncome);
  section.append(
    el('h2', { id: 'baseline-title', tabindex: '-1' }, t('base.title', { year: r.year })),
    el('p', { class: 'lead' }, r.baseline.benefits.total ? t('base.leadWithBenefits', { amount }) : t('base.lead', { amount })),
  );
  section.append(el('details', {}, el('summary', {}, r.baseline.benefits.total
    ? t('base.benefits', { amount: eurPlain(r.baseline.benefits.total) })
    : t('base.noBenefits')), benefitsBox(r)));
  const taxLines = tax.lines.filter((l) => l.amount);
  section.append(el('details', {}, el('summary', {}, t('base.taxes', { amount: eurPlain(tax.total) })),
    linesTable(t('base.taxes', { amount: eurPlain(tax.total) }), taxLines, tax.total, (line) => toggleButton(t('toggle.tax'), label(line.key), () => {
      const box = el('div', { class: 'detail' });
      for (const key of line.params) box.append(paramInfo(key, r, ctx));
      return box;
    }, detailRow)),
    tax.detail.pensionIncomeDeduction ? el('p', { class: 'muted small' }, t('base.pensionDeduction', {
      amount: money(tax.detail.pensionIncomeDeduction),
      municipal: tax.detail.municipalPensionIncomeDeduction !== tax.detail.pensionIncomeDeduction ? money(tax.detail.municipalPensionIncomeDeduction) : null,
    })) : null,
    tax.detail.householdDeduction ? el('p', { class: 'muted small' }, t('base.householdDeduction', { amount: money(tax.detail.householdDeduction) })) : null,
    el('p', { class: 'muted small' }, t('base.rates', {
      rate: pct(r.municipality.municipalRate), name: muniDisplay(r.municipality.name), church: r.person.churchRate ? pct(r.person.churchRate) : null,
    }))));
  section.append(el('p', {}, t('base.vat', { amount: eurPlain(r.baseline.consumption.vat), fuel: Boolean(r.household.fuel) })));
  return section;
}

/** Plans in alphabetical order of their name in the current language. */
function sortedPlans(r) {
  const collator = new Intl.Collator(lang());
  return [...r.plans].sort((a, b) => collator.compare(
    partyName(plans.find((p) => p.id === a.id)),
    partyName(plans.find((p) => p.id === b.id))));
}

function summarySection(r, ordered) {
  const rows = ordered.map((p) => {
    const name = partyName(plans.find((x) => x.id === p.id));
    return el('tr', {},
      el('th', { scope: 'row' }, el('a', { href: `#plan-${p.id}`, class: 'jump' }, name)),
      el('td', { class: signClass(p.total) }, eur(p.total)));
  });
  rows.push(el('tr', { class: 'gov' }, el('th', { scope: 'row' }, el('a', { href: '#plan-government', class: 'jump' }, t('gov.summaryName'))), el('td', {}, eur(0))));
  const section = el('section', { class: 'card summary', 'aria-labelledby': 'summary-title' },
    el('h2', { id: 'summary-title' }, t('summary.title')),
    el('div', { class: 'table-scroll' }, el('table', { class: 'summary-table' },
      el('caption', {}, t('summary.caption', { year: r.year })),
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, t('summary.party')), el('th', { scope: 'col' }, t('summary.change')))),
      el('tbody', {}, ...rows))),
    el('p', { class: 'muted small' }, t('plans.legend')));
  // In-page links move focus to the card, so keyboard and screen reader users land there too.
  for (const a of section.querySelectorAll('a.jump')) {
    a.addEventListener('click', (event) => {
      const target = document.getElementById(a.getAttribute('href').slice(1));
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
      target.focus({ preventScroll: true });
    });
  }
  return section;
}

function shareCard(r, ordered) {
  const rows = [
    ...ordered.map((p) => ({ name: partyName(plans.find((x) => x.id === p.id)), amount: eur(p.total) })),
    { name: t('gov.summaryName'), amount: eur(0) },
  ];
  const card = el('section', { class: 'card share-card', 'aria-labelledby': 'share-title' },
    el('h2', { id: 'share-title' }, t('share.title')),
    el('p', { class: 'muted small' }, t('share.text')),
  );
  const button = el('button', { type: 'button', class: 'secondary' }, t('share.button'));
  const box = el('div', { class: 'share-box', hidden: true });
  button.addEventListener('click', () => {
    const dataUrl = renderShareImage({ year: r.year, rows });
    const img = el('img', { src: dataUrl, alt: t('share.alt', { rows: rows.map((x) => `${x.name} ${x.amount}`).join(', ') }), class: 'share-preview' });
    const download = el('a', { href: dataUrl, download: `mita-jaa-kateen-${r.year}-${lang()}.png`, class: 'button-link' }, t('share.download'));
    box.replaceChildren(img, el('div', { class: 'actions' }, download));
    box.hidden = false;
    button.hidden = true;
    download.focus();
  });
  card.append(button, box);
  return card;
}

function exportCard(input, r, ordered) {
  // The export always uses Finnish names, so files from any language compare directly.
  const payload = {
    year: r.year,
    input,
    baseline: {
      netIncome: r.baseline.netIncome,
      benefitsTotal: r.baseline.benefits.total,
      benefits: Object.fromEntries(r.baseline.benefits.lines.map((l) => [l.key, l.amount])),
      taxTotal: r.baseline.incomeTax.total,
      tax: Object.fromEntries(r.baseline.incomeTax.lines.map((l) => [l.key, l.amount])),
      vatBaseline: r.baseline.consumption.vat,
    },
    plans: [...r.plans]
      .sort((a, b) => a.party.localeCompare(b.party, 'fi'))
      .map((p) => ({
        id: p.id,
        party: p.party,
        total: p.total,
        byCategory: p.byCategory,
        interaction: p.interaction,
        measures: p.measures
          .filter((m) => Math.abs(m.total) >= 0.01)
          .map((m) => ({ id: m.id, title: m.title, total: m.total })),
      })),
  };
  const json = JSON.stringify(payload, null, 2);

  const copyBtn = el('button', { type: 'button', class: 'secondary' }, t('export.copy'));
  const status = el('span', { class: 'muted small', role: 'status' });
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(json);
      status.textContent = t('export.copied');
    } catch {
      status.textContent = t('export.copyFailed');
    }
  });

  const dlBtn = el('button', { type: 'button', class: 'secondary' }, t('export.download'));
  dlBtn.addEventListener('click', () => {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: `mita-jaa-kateen-${r.year}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  return el('section', { class: 'card export-card' },
    el('details', {},
      el('summary', {}, t('export.summary')),
      el('p', { class: 'muted small' }, t('export.text')),
      el('div', { class: 'actions' }, copyBtn, dlBtn, status),
      inLang('fi', el('pre', { class: 'json-out', tabindex: '0', 'aria-label': t('export.label') }, json)),
    ));
}

let lastRun = null;

function render(input, r, { focus = true } = {}) {
  lastRun = { input, result: r };
  const ordered = sortedPlans(r);
  const intro = el('section', { class: 'plans-intro', 'aria-labelledby': 'plans-title' },
    el('h2', { id: 'plans-title' }, t('plans.title')),
    el('p', {}, t('plans.explain', { year: r.year })),
    el('p', { class: 'muted small' }, t('plans.benefitsScope')),
    el('p', { class: 'muted small' }, t('plans.static')),
  );
  const government = el('article', { class: 'card plan', id: 'plan-government', 'aria-labelledby': 'plan-government-title', tabindex: '-1' },
    el('h3', { id: 'plan-government-title' }, t('gov.title')),
    el('p', { class: 'big zero' }, t('perYear', { amount: eur(0) })),
    el('p', { class: 'muted small' }, t('gov.text', { year: r.year })));
  const cards = ordered.map((p) => planCard(p, r.year));
  result.replaceChildren(
    baselineSection(r),
    summarySection(r, ordered),
    intro, ...cards, government,
    shareCard(r, ordered),
    exportCard(input, r, ordered));
  result.hidden = false;
  if (focus) {
    statusLine.textContent = t('status.done', { count: ordered.length });
    const heading = document.getElementById('baseline-title');
    heading.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    heading.focus({ preventScroll: true });
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (runValidation({ focus: true })) return;
  const input = readForm();
  saveInputs();
  try {
    render(input, calculate(input, model));
  } catch (error) {
    formError.hidden = false;
    formError.textContent = t('err.calc', { message: error.message });
  }
});

form.addEventListener('input', (event) => {
  if (event.target.getAttribute?.('aria-invalid') === 'true') clearFieldError(event.target);
  updatePlaceholders();
});
form.addEventListener('change', updatePlaceholders);

restoreInputs();
updatePlaceholders();
