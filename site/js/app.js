// Entry point for the main page. Everything here runs in the browser only;
// nothing the user types is sent anywhere. Data files are read from this same site.
import './sw-register.js';
import { BASELINE_YEAR, calculate } from '../engine/index.js';
import { values } from '../engine/params.js';
import { vatRate } from '../engine/consumption.js';
import { el, eur, eurPlain, pct, sourceList, paramInfo, formatValue, LABELS } from './ui.js';
import { renderShareImage } from './share.js';

const STORAGE_KEY = 'mjk-inputs';
const form = document.getElementById('form');
const result = document.getElementById('result');
const formError = document.getElementById('form-error');
const remember = document.getElementById('remember');
const forget = document.getElementById('forget');

const getJson = (path) => fetch(new URL(path, import.meta.url)).then((r) => {
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
});

const [incomeTaxFile, consumptionFile, benefitsFile, spending, municipalities, toimeentulotukiHousing, manifest, planIndex] = await Promise.all([
  getJson(`../data/${BASELINE_YEAR}/income-tax.json`),
  getJson(`../data/${BASELINE_YEAR}/consumption.json`),
  getJson(`../data/${BASELINE_YEAR}/benefits.json`),
  getJson(`../data/${BASELINE_YEAR}/spending.json`),
  getJson(`../data/${BASELINE_YEAR}/municipalities.json`),
  getJson(`../data/${BASELINE_YEAR}/toimeentulotuki-housing.json`),
  getJson('../sources/manifest.json'),
  getJson('../plans/index.json'),
]);
const plans = await Promise.all(planIndex.map((id) => getJson(`../plans/${id}.json`)));
const model = { files: { incomeTax: incomeTaxFile, consumption: consumptionFile, benefits: benefitsFile }, spending, municipalities, toimeentulotukiHousing, plans };
const sources = Object.fromEntries(manifest.sources.map((s) => [s.id, s]));
const ctx = { sources, files: model.files, municipalities, toimeentulotukiHousing };

// --- Form setup -------------------------------------------------------------

const muniInput = document.getElementById('municipality');
const muniList = document.getElementById('municipality-list');
const muniNames = [...municipalities.municipalities].map((m) => m.name).sort((a, b) => a.localeCompare(b, 'fi'));
const muniByLower = new Map(muniNames.map((n) => [n.toLowerCase(), n]));

let muniMatches = [];
let muniActive = -1;

function closeMuniList() {
  muniList.hidden = true;
  muniInput.setAttribute('aria-expanded', 'false');
  muniInput.removeAttribute('aria-activedescendant');
  muniActive = -1;
}

function selectMuni(name) {
  muniInput.value = name;
  closeMuniList();
  updatePlaceholders();
}

function renderMuniList(query) {
  const q = query.trim().toLowerCase();
  const starts = q ? muniNames.filter((n) => n.toLowerCase().startsWith(q)) : muniNames;
  const contains = q ? muniNames.filter((n) => !n.toLowerCase().startsWith(q) && n.toLowerCase().includes(q)) : [];
  muniMatches = [...starts, ...contains].slice(0, 40);
  muniActive = muniMatches.length === 1 ? 0 : -1;
  muniList.replaceChildren();
  if (!muniMatches.length) {
    muniList.append(el('li', { class: 'empty', role: 'option', 'aria-disabled': 'true' }, 'Ei osumia'));
  } else {
    muniMatches.forEach((name, i) => {
      const opt = el('li', {
        id: `muni-opt-${i}`,
        role: 'option',
        'aria-selected': i === muniActive ? 'true' : 'false',
      }, name);
      opt.addEventListener('mousedown', (e) => { e.preventDefault(); selectMuni(name); });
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
  const exact = muniByLower.get(muniInput.value.trim().toLowerCase());
  if (exact) muniInput.value = exact;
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
    selectMuni(muniMatches[muniActive]);
  } else if (e.key === 'Escape' && !muniList.hidden) {
    e.preventDefault();
    closeMuniList();
  }
});

const spendingFields = document.getElementById('spending-fields');
for (const [id, g] of Object.entries(spending.groups)) {
  const inputId = `spend-${id}`;
  spendingFields.append(
    el('label', { for: inputId }, g.label),
    el('input', { id: inputId, name: inputId, type: 'number', inputmode: 'numeric', min: '0', step: '1', 'data-group': id }),
  );
}

function readForm() {
  const data = new FormData(form);
  const num = (name) => {
    const v = data.get(name);
    return v === null || v === '' ? null : Number(v);
  };
  const rawMuni = (data.get('municipality') || '').trim();
  const input = {
    wage: num('wage') ?? 0,
    municipality: muniByLower.get(rawMuni.toLowerCase()) ?? rawMuni,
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
    studyMonths: num('studyMonths') ?? 0,
    housing: {
      type: data.get('housingType') || 'rent',
      rent: num('rent') ?? 0,
      maintenance: num('maintenance') ?? 0,
      loanInterest: num('loanInterest') ?? 0,
      waterSeparate: data.get('waterSeparate') === 'on',
      heatingSeparate: data.get('heatingSeparate') === 'on',
      heatingRegion: data.get('heatingRegion') || 'base',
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

function validate(input) {
  if (!(input.wage >= 0) || form.wage.value === '') return 'Syötä bruttotulosi työstä (voi olla 0).';
  if (!input.municipality) return 'Valitse kotikunta.';
  if (!muniByLower.has(input.municipality.toLowerCase())) return 'Valitse kotikunta luettelosta (esim. Helsinki).';
  if (input.birthYear && (input.birthYear < 1900 || input.birthYear > BASELINE_YEAR)) return 'Tarkista syntymävuosi.';
  for (const [name, label] of [['unemployedMonths', 'Työttömyyskuukausia'], ['studyMonths', 'Opiskelukuukausia']]) {
    const v = input[name];
    if (!(v >= 0 && v <= 12 && Number.isInteger(v))) return `${label} voi olla 0–12.`;
  }
  if (input.unemployedMonths + input.studyMonths > 12) return 'Työttömyys- ja opiskelukuukausia voi olla yhteensä enintään 12.';
  if (input.childrenUnder3 > input.children) return 'Alle 3-vuotiaita lapsia ei voi olla enemmän kuin lapsia.';
  if (input.childrenUnder3 + input.children10to17 > input.children) return 'Alle 3-vuotiaiden ja 10–17-vuotiaiden lasten yhteenlaskettu määrä ei voi ylittää lasten kokonaismäärää.';
  if (input.wageWhileUnemployed !== null && input.wageWhileUnemployed > input.wage) return 'Työttömyyskuukausina ansaittu palkka on osa bruttotuloistasi työstä, joten se ei voi olla niitä suurempi.';
  return null;
}

// Shows the defaults the calculation would use as placeholders, so a person sees
// what they are overriding.
// Shows only the fields that apply to the chosen situation.
function updateVisibility() {
  const type = form.housingType.value;
  for (const box of form.querySelectorAll('[data-show]')) box.hidden = !box.dataset.show.split(' ').includes(type);
  const unemployed = Number(form.unemployedMonths.value) > 0;
  form.querySelector('[data-show-unemployed]').hidden = !unemployed;
  form.querySelector('[data-show-heating]').hidden = !form.heatingSeparate.checked;
  const months = Number(form.unemployedMonths.value);
  const wage = Number(form.wage.value) || 0;
  form.wageWhileUnemployed.placeholder = String(months === 12 ? wage : 0);
}

function updatePlaceholders() {
  updateVisibility();
  const input = readForm();
  if (validate(input)) return;
  try {
    const { household } = calculate({ ...input, drives: true, spending: {} }, { ...model, plans: [] });
    for (const [id, v] of Object.entries(household.defaults)) {
      const field = document.getElementById(`spend-${id}`);
      field.placeholder = String(Math.round(v / 12));
    }
    document.getElementById('fuelLitres').placeholder = String(Math.round((household.fuel?.litres ?? 0) / 12));
  } catch { /* incomplete input: keep old placeholders */ }
}

// --- Saving inputs (opt-in) ---------------------------------------------------

function saveInputs() {
  if (!remember.checked) return;
  const saved = {};
  for (const f of form.elements) {
    if (!f.name) continue;
    if (f.type === 'checkbox') saved[f.name] = f.checked;
    else if (f.type === 'radio') { if (f.checked) saved[f.name] = f.value; }
    else saved[f.name] = f.value;
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  forget.hidden = false;
}

function restoreInputs() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch { saved = null; }
  if (!saved) return;
  for (const f of form.elements) {
    if (!f.name || !(f.name in saved)) continue;
    if (f.type === 'checkbox') f.checked = saved[f.name];
    else if (f.type === 'radio') f.checked = saved[f.name] === f.value;
    else f.value = saved[f.name];
  }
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
});
remember.addEventListener('change', () => { if (!remember.checked) forget.click(); });

// --- Results --------------------------------------------------------------------

const CATEGORY_LABELS = {
  incomeTax: 'Tuloverot ja maksut',
  benefits: 'Etuudet',
  vat: 'Arvonlisävero',
  fuelAndExcise: 'Polttoaineet ja valmisteverot',
  other: 'Muut',
};

const CONFIDENCE = {
  exact: { label: 'Tarkka', title: 'Luku on suoraan puolueen asiakirjasta.' },
  interpreted: { label: 'Tulkittu', title: 'Puolueen asiakirja jättää yksityiskohtia auki; tulkinta on selitetty.' },
};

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

function measureDetail(planFile, m) {
  const measure = planFile.measures.find((x) => x.id === m.id);
  const box = el('div', { class: 'detail' });
  if (measure.note) box.append(el('p', {}, measure.note));
  box.append(el('h5', {}, 'Lähteet'), sourceList(measure.sources, ctx));
  const params = changedParams(measure);
  if (params.length) {
    box.append(el('h5', {}, 'Muutetut parametrit'));
    for (const p of params) {
      box.append(
        el('p', { class: 'param-name' }, LABELS[p.key] ?? p.key),
        el('div', { class: 'param-compare' },
          el('div', {}, el('span', { class: 'muted' }, 'Vuoden 2027 laki'), formatValue(p.key, p.base, p.value)),
          el('div', {}, el('span', { class: 'muted' }, 'Malli'), formatValue(p.key, p.value))),
      );
    }
  }
  if (m.lines.length) {
    box.append(el('h5', {}, 'Vaikutus sinuun'));
    box.append(el('ul', { class: 'lines' }, ...m.lines.map((l) => el('li', {}, `${LABELS[l.key] ?? l.key}: ${eur(l.amount)}`))));
  }
  return box;
}

function toggleButton(label, makeDetail) {
  const button = el('button', { type: 'button', class: 'link', 'aria-expanded': 'false' }, label);
  let detail = null;
  button.addEventListener('click', () => {
    const open = button.getAttribute('aria-expanded') === 'true';
    if (open) { detail?.remove(); detail = null; } else { detail = makeDetail(); button.closest('li, tr, div').after(detail); }
    button.setAttribute('aria-expanded', String(!open));
  });
  return button;
}

function notCountedList(title, items) {
  if (!items.length) return null;
  return el('div', { class: 'not-counted-group' },
    el('h5', {}, title),
    el('ul', {}, ...items.map((item) => el('li', {},
      el('span', { class: 'nc-title' }, item.title),
      item.amount ? el('span', { class: 'muted' }, ` (${item.amount})`) : null,
      item.reason ? el('p', { class: 'muted small' }, item.reason) : null,
      el('details', { class: 'src' }, el('summary', {}, 'Lähde'), sourceList(item.sources, ctx)),
    ))));
}

function planCard(planResult) {
  const planFile = plans.find((p) => p.id === planResult.id);
  const card = el('article', { class: 'card plan' });
  card.append(
    el('h3', {}, planResult.party),
    el('p', { class: 'muted small' }, `${planResult.document.title} · `, sourceLink(planResult.document.source)),
    el('p', { class: `big ${planResult.total > 0.5 ? 'up' : planResult.total < -0.5 ? 'down' : ''}` }, `${eur(planResult.total)} vuodessa`),
  );

  const table = el('table', { class: 'categories' });
  for (const [cat, amount] of Object.entries(planResult.byCategory)) {
    if (cat === 'other' && !amount) continue;
    table.append(el('tr', {}, el('th', { scope: 'row' }, CATEGORY_LABELS[cat]), el('td', {}, eur(amount))));
  }
  card.append(table);

  const affecting = planResult.measures.filter((m) => Math.abs(m.total) >= 0.5);
  const list = el('ul', { class: 'measures' });
  for (const m of planResult.measures) {
    const conf = CONFIDENCE[m.confidence];
    list.append(el('li', { class: Math.abs(m.total) < 0.5 ? 'zero' : '' },
      el('div', { class: 'measure-row' },
        el('span', { class: 'measure-title' }, m.title, ' ', el('span', { class: `badge ${m.confidence}`, title: conf.title }, conf.label)),
        el('span', { class: 'measure-amount' }, eur(m.total))),
      toggleButton('Näytä lähde ja laskenta', () => measureDetail(planFile, m))));
  }
  if (Math.abs(planResult.interaction) >= 0.5) {
    list.append(el('li', {}, el('div', { class: 'measure-row' },
      el('span', { class: 'measure-title' }, 'Toimien yhteisvaikutus', el('p', { class: 'muted small' }, 'Toimet vaikuttavat toisiinsa (esim. verovähennys muuttuu veroprosentin mukana, ja korkeampi asumis- tai yleistuki vähentää toimeentulotukea). Tämä on kokonaisuuden ja yksittäisten toimien summan erotus.')),
      el('span', { class: 'measure-amount' }, eur(planResult.interaction)))));
  }
  card.append(el('details', { class: 'measures-box' },
    el('summary', {}, `Laskelman toimet (${affecting.length} vaikuttaa sinuun, yhteensä ${planResult.measures.length})`), list));

  const groups = [
    notCountedList('Ei laskettavissa: toimesta puuttuu taso tai veroaste', planResult.notCalculable),
    notCountedList('Yrityksiin kohdistuvat verot (eivät näy henkilön tuloksessa)', planResult.companyLevel),
    notCountedList('Laskurin ulkopuolella', planResult.outOfScope),
  ].filter(Boolean);
  const count = planResult.notCalculable.length + planResult.companyLevel.length + planResult.outOfScope.length;
  if (count) card.append(el('details', { class: 'not-counted' }, el('summary', {}, `Mallissa, mutta ei mukana luvussa (${count})`), ...groups));
  return card;
}

function sourceLink(id) {
  const s = sources[id];
  return s ? el('a', { href: s.url, rel: 'noopener noreferrer' }, 'Lähde') : '';
}

const money = (x) => `${new Intl.NumberFormat('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x)} €`;

const ASUMISTUKI_ZERO = {
  housing: 'Asumismuodollasi ei saa yleistä asumistukea.',
  owner: 'Vuoden 2027 laissa omistusasunnosta ei saa yleistä asumistukea.',
  student: 'Opiskelija, jolla on opintotukikuukausia, saa asumislisää eikä yleistä asumistukea, ei myöskään kesällä.',
  assets: 'Vähintään 50 000 euron varallisuudella ei saa yleistä asumistukea.',
};

// How each benefit line was calculated, in the person's own numbers.
function benefitExplanation(key, r) {
  const d = r.baseline.benefits.detail;
  const box = el('div', { class: 'detail' });
  const steps = [];
  if (key === 'yleistuki') {
    const y = d.yleistuki;
    steps.push(`Täysi yleistuki ${money(y.full)} kuukaudessa (päiväraha × 21,5 päivää${r.situation.children ? ', lapsikorotukset mukaan lukien' : ''}).`);
    if (y.meansCut) steps.push(`Pääomatulot ylittävät 311 €/kk: vähennys ${money(y.meansCut)} kuukaudessa.`);
    if (y.adjustCut) steps.push(`Työttömyysaikainen palkka: puolet siitä vähentää tukea, ${money(y.adjustCut)} kuukaudessa.`);
    steps.push(`Tuki ${money(y.monthly)} × ${y.months} kk = ${money(y.amount)}. Tuki on veronalaista tuloa.`);
    box.append(el('ul', { class: 'lines' }, ...steps.map((x) => el('li', {}, x))), paramInfo('yleistuki', r, ctx));
  } else if (key === 'opintoraha' || key === 'asumislisa') {
    const o = d.opintotuki;
    if (o.cancelled) steps.push(`Vuositulosi ylittävät ${o.studyMonths} tukikuukauden tulorajan, joten laskuri jättää ${o.cancelled} kuukautta nostamatta (Kela perisi ne muuten takaisin).`);
    if (key === 'opintoraha') {
      steps.push(`Opintoraha ${money(o.monthlyOpintoraha)} × ${o.months} kk${o.guardian ? ` ja huoltajakorotus yhteensä ${money(o.guardian)}` : ''}. Opintoraha on veronalaista tuloa.`);
    } else {
      steps.push(`Asumislisä on 80 % vuokrasta kunnan enimmäismäärään asti: ${money(o.monthlyAsumislisa)} × ${o.months} kk. Asumislisä on verotonta.`);
    }
    box.append(el('ul', { class: 'lines' }, ...steps.map((x) => el('li', {}, x))), paramInfo('opintotuki', r, ctx));
  } else if (key === 'asumistuki') {
    const a = d.asumistuki;
    steps.push(`Tuloina otetaan huomioon ${eurPlain(a.income)} kuukaudessa (palkka, pääomatulot ja veronalaiset etuudet vuoden keskiarvona${r.situation.assets > 10000 ? ', varallisuuden osuus mukaan lukien' : ''}).`);
    steps.push(`Hyväksyttävät asumismenot ${money(a.accepted)} kuukaudessa (kuntasi ja ruokakuntasi enimmäismäärä ${eurPlain(a.maxCost)}).`);
    steps.push(`Perusomavastuu ${money(a.ownShare)} kuukaudessa.`);
    steps.push(`Tuki ${money(a.monthly)} kuukaudessa × ${a.months} kk = ${money(a.amount)}. Asumistuki on verotonta.`);
    box.append(el('ul', { class: 'lines' }, ...steps.map((x) => el('li', {}, x))), paramInfo('asumistuki', r, ctx));
  } else if (key === 'lapsilisa') {
    box.append(el('p', {}, `Lapsilisä ${money(d.lapsilisa.monthly)} kuukaudessa × 12. Lapsilisä on verotonta.`), paramInfo('lapsilisa', r, ctx));
  } else if (key === 'toimeentulotuki') {
    const tt = d.toimeentulotuki;
    steps.push(`Perusosa ${money(tt.basicAmount)} kuukaudessa ja hyväksyttävät asumismenot ${money(tt.acceptedHousing)} kuukaudessa (${r.municipality.name}, kuntakohtainen raja ${eurPlain(tt.maxHousing)}/kk${tt.housingCapped ? ', rajattu kuntarajaan' : ''}${tt.water ? `, lisäksi vesimaksu ${money(tt.water)}/kk` : ''}) = menot yhteensä ${money(tt.expenses)} kuukaudessa.`);
    steps.push(`Huomioitavat nettotulot ${money(tt.income)} kuukaudessa (nettopalkka, pääomatulot ja ensisijaiset etuudet vuoden keskiarvona${tt.studentLoan ? `, lisäksi opintolaina ${money(tt.studentLoan)}/kk` : ''}${tt.earnedDeduction ? `, ansiotulovähennys −${money(tt.earnedDeduction)}/kk` : ''}).`);
    if (tt.assetsDeducted) steps.push(`Käytettävissä olevat talletukset ja sijoitukset vähentävät vuotuista tukea ${money(tt.assetsDeducted)}.`);
    steps.push(`Perustoimeentulotuki noin ${money(tt.monthly)} kuukaudessa = ${money(tt.amount)} vuodessa. Tuki on verotonta. Laskuri ei kysy erillisiä sähkö-, kotivakuutus- tai terveydenhuoltolaskuja.`);
    box.append(el('ul', { class: 'lines' }, ...steps.map((x) => el('li', {}, x))), paramInfo('toimeentulotuki', r, ctx));
  }
  return box;
}

function benefitsTable(r) {
  const ben = r.baseline.benefits;
  const lines = ben.lines.filter((l) => l.amount);
  const box = el('div', {});
  if (lines.length) {
    const table = el('table', { class: 'baseline-lines' });
    for (const line of lines) {
      const row = el('tr', {}, el('th', { scope: 'row' }, LABELS[line.key]), el('td', {}, eurPlain(line.amount)));
      row.append(el('td', {}, toggleButton('Laskenta ja lähde', () => el('tr', {}, el('td', { colspan: '3' }, benefitExplanation(line.key, r))))));
      table.append(row);
    }
    table.append(el('tr', { class: 'total' }, el('th', { scope: 'row' }, 'Yhteensä'), el('td', {}, eurPlain(ben.total)), el('td')));
    box.append(table);
  }
  const reason = ASUMISTUKI_ZERO[ben.detail.asumistuki.reason];
  if (reason && r.situation.housing.type !== 'none') box.append(el('p', { class: 'muted small' }, reason));
  if (ben.detail.toimeentulotuki?.reason === 'aland') {
    box.append(el('p', { class: 'muted small' }, 'Ahvenanmaalla on oma toimeentulotukilainsäädäntö, joten valtakunnallista perustoimeentulotukea ei lasketa.'));
  }
  box.append(el('p', { class: 'muted small' }, 'Laskuri olettaa, että asut yksin tai lastesi kanssa. Puolison, kämppisten tai vanhempien tuloja ei lasketa, joten jos asut heidän kanssaan, asumistuki, yleistuki ja toimeentulotuki voivat olla todellisuudessa pienempiä.'));
  return box;
}

function baselineSection(r) {
  const section = el('section', { class: 'card baseline' });
  const tax = r.baseline.incomeTax;
  section.append(
    el('h2', {}, `Vuoden ${r.year} lailla`),
    el('p', { class: 'lead' }, r.baseline.benefits.total
      ? `Kun etuudet lasketaan mukaan ja tuloverot ja maksut vähennetään, sinulle jää noin ${eurPlain(r.baseline.netIncome)} vuodessa.`
      : `Tuloverojen ja maksujen jälkeen sinulle jää noin ${eurPlain(r.baseline.netIncome)} vuodessa.`),
  );
  section.append(el('details', {}, el('summary', {}, r.baseline.benefits.total
    ? `Kelan etuudet: ${eurPlain(r.baseline.benefits.total)} vuodessa`
    : 'Kelan etuudet: ei laskettuja etuuksia'), benefitsTable(r)));
  const table = el('table', { class: 'baseline-lines' });
  for (const line of tax.lines) {
    if (!line.amount) continue;
    const row = el('tr', {}, el('th', { scope: 'row' }, LABELS[line.key] ?? line.key), el('td', {}, eurPlain(line.amount)));
    row.append(el('td', {}, toggleButton('Lähde', () => {
      const box = el('div', { class: 'detail' });
      for (const key of line.params) box.append(paramInfo(key, r, ctx));
      return el('tr', {}, el('td', { colspan: '3' }, box));
    })));
    table.append(row);
  }
  table.append(el('tr', { class: 'total' }, el('th', { scope: 'row' }, 'Yhteensä'), el('td', {}, eurPlain(tax.total)), el('td')));
  section.append(el('details', {}, el('summary', {}, 'Näin verot muodostuvat'), table,
    tax.detail.householdDeduction
      ? el('p', { class: 'muted small' }, `Kotitalousvähennys vähentää veroja enintään ${money(tax.detail.householdDeduction)} vuodessa (TVL 127 c §).`)
      : null,
    el('p', { class: 'muted small' }, `Kunnallisvero ${pct(r.municipality.municipalRate)} (${r.municipality.name})${r.person.churchRate ? `, kirkollisvero ${pct(r.person.churchRate)}` : ''}.`)));
  const vat = r.baseline.consumption.vat;
  section.append(el('p', {}, `Arvonlisäveroa maksat ostoksissasi arviolta ${eurPlain(vat)} vuodessa niissä tuoteryhmissä, joihin jokin puolue esittää muutoksia${r.household.fuel ? ' (polttoaine mukaan lukien)' : ''}.`));
  return section;
}

function shareCard(r) {
  const card = el('section', { class: 'card share-card' },
    el('h3', {}, 'Jaa tulos'),
    el('p', { class: 'muted small' }, 'Jaettava kuva näyttää vain euromääräiset muutokset puolueittain — ei koskaan syöttämiäsi tietoja.'),
  );
  const button = el('button', { type: 'button', class: 'secondary' }, 'Luo jaettava kuva');
  const box = el('div', { class: 'share-box', hidden: true });
  button.addEventListener('click', () => {
    const dataUrl = renderShareImage(r);
    const img = el('img', { src: dataUrl, alt: 'Jaettava tuloskuva: puolueiden mallien vaikutus euroina vuodessa', class: 'share-preview' });
    const download = el('a', { href: dataUrl, download: `mita-jaa-kateen-${r.year}.png`, class: 'button-link' }, 'Lataa kuva (PNG)');
    box.replaceChildren(img, el('div', { class: 'actions' }, download));
    box.hidden = false;
    button.hidden = true;
  });
  card.append(button, box);
  return card;
}

function exportCard(input, r) {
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

  const copyBtn = el('button', { type: 'button', class: 'secondary' }, 'Kopioi JSON');
  const status = el('span', { class: 'muted small', 'aria-live': 'polite' });
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(json);
      status.textContent = 'Kopioitu leikepöydälle.';
    } catch {
      status.textContent = 'Kopiointi epäonnistui — voit kopioida alla olevasta laatikosta.';
    }
  });

  const dlBtn = el('button', { type: 'button', class: 'secondary' }, 'Lataa JSON');
  dlBtn.addEventListener('click', () => {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: `mita-jaa-kateen-${r.year}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  return el('section', { class: 'card export-card' },
    el('details', {},
      el('summary', {}, 'Vie laskelma testausta varten (JSON)'),
      el('p', { class: 'muted small' }, 'Sisältää syöttämäsi tiedot sekä laskelman tulokset. Mitään ei lähetetä minnekään — tiedot pysyvät vain omalla laitteellasi.'),
      el('div', { class: 'actions' }, copyBtn, dlBtn, status),
      el('pre', { class: 'json-out' }, json),
    ));
}

function render(input, r) {
  const intro = el('section', { class: 'card' },
    el('h2', {}, 'Puolueiden mallit'),
    el('p', {}, `Luku kertoo, paljonko enemmän (+) tai vähemmän (−) sinulle jäisi käteen vuodessa kunkin puolueen vaihtoehtobudjetilla kuin vuoden ${r.year} lailla. Puolueet ovat aakkosjärjestyksessä.`),
    el('p', { class: 'muted small' }, 'Etuuksista mukana ovat yleistuki, yleinen asumistuki, opintoraha ja opintotuen asumislisä, lapsilisä sekä perustoimeentulotuki. Ansiosidonnainen työttömyysturva ja eläkkeet eivät ole mukana.'),
    el('p', { class: 'muted small' }, 'Malli on staattinen: verojen muutoksen oletetaan siirtyvän hintoihin täysimääräisesti, ja ostosten määrän oletetaan pysyvän ennallaan.'),
  );
  const government = el('article', { class: 'card plan' },
    el('h3', {}, 'Hallituspuolueet'),
    el('p', { class: 'big' }, `${eur(0)} vuodessa`),
    el('p', { class: 'muted small' }, `Hallituksen talousarvioesitys ${r.year} on laskelman vertailutaso, joten muutos siihen on nolla. Oppositiopuolueiden vaihtoehtobudjetit on laadittu samaa talousarviota vastaan.`));
  const cards = [...r.plans].sort((a, b) => a.party.localeCompare(b.party, 'fi')).map(planCard);
  result.replaceChildren(baselineSection(r), intro, ...cards, government, shareCard(r), exportCard(input, r));
  result.hidden = false;
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const input = readForm();
  const problem = validate(input);
  formError.hidden = !problem;
  formError.textContent = problem ?? '';
  if (problem) return;
  saveInputs();
  try {
    render(input, calculate(input, model));
    result.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    formError.hidden = false;
    formError.textContent = `Laskenta epäonnistui: ${error.message}`;
  }
});

form.addEventListener('input', updatePlaceholders);
form.addEventListener('change', updatePlaceholders);

restoreInputs();
updatePlaceholders();
