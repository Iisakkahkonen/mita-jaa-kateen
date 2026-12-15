// Small DOM and formatting helpers. Text always goes in as text nodes, never as HTML.
import { lang, locale, t, tmap } from './i18n.js';

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === '') continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

const formatters = new Map();
function nf(key, options) {
  const id = `${locale()}|${key}`;
  if (!formatters.has(id)) formatters.set(id, new Intl.NumberFormat(locale(), options));
  return formatters.get(id);
}
// Intl uses a hyphen-minus in some locales; show a true minus sign everywhere.
const minus = (s) => s.replace(/-/g, '−');

/** Signed whole euros: "+1 234 €", "−56 €", "0 €" (English: "+€1,234"). */
export function eur(x) {
  const r = Math.round(x);
  return minus(nf('eur-signed', { style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 0, signDisplay: 'exceptZero' })
    .format(r === 0 ? 0 : r));
}

/** Unsigned whole euros: "1 234 €". */
export function eurPlain(x) {
  return minus(nf('eur', { style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(Math.round(x)));
}

/** A number with up to two decimals: "6,67". */
export function decimal(x) {
  return minus(nf('dec2', { maximumFractionDigits: 2 }).format(x));
}

/** Euros with cents: "1 234,56 €". */
export function money(x) {
  return minus(nf('eur2', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x));
}

export function pct(fraction) {
  // Finnish and Swedish put a space before the per cent sign; English does not.
  return `${minus(nf('pct', { maximumFractionDigits: 2 }).format(fraction * 100))}${lang() === 'en' ? '' : '\u00a0'}%`;
}

/** A plain number in the current language's format. */
export function num(x) {
  return minus(nf('num', { maximumFractionDigits: 3 }).format(x));
}

/** Name of a result line or parameter, as shown to people. */
export const label = (key) => tmap('labels', key) ?? key;

/** Marks a node's language when it differs from the page language (e.g. Finnish quotes). */
export function inLang(docLang, node) {
  if (docLang && docLang !== lang()) node.setAttribute('lang', docLang);
  return node;
}

/** A list of cited sources: title, publisher, where in the document, and the quoted wording. */
export function sourceList(list, ctx) {
  return el('ul', { class: 'sources' }, ...list.map((s) => {
    const meta = ctx.sources[s.id];
    // Source documents are in Finnish unless the manifest says otherwise.
    const docLang = meta?.lang ?? 'fi';
    return el('li', {},
      meta ? inLang(docLang, el('a', { href: meta.url, rel: 'noopener noreferrer' }, meta.title)) : s.id,
      meta?.publisher ? el('span', { class: 'muted' }, ' · ', inLang(docLang, el('span', {}, meta.publisher))) : null,
      s.locator ? inLang(docLang, el('div', { class: 'muted small' }, s.locator)) : null,
      s.excerpt ? el('figure', { class: 'quote' },
        inLang(docLang, el('blockquote', {}, s.excerpt)),
        docLang !== lang() ? el('figcaption', { class: 'muted small' }, t('source.original')) : null) : null);
  }));
}

/** Explains one baseline parameter: its value, unit, source and notes. */
export function paramInfo(key, result, ctx) {
  const box = el('div', { class: 'param' }, el('h4', {}, label(key)));
  if (key === 'municipalRate' || key === 'churchRate') {
    const value = key === 'municipalRate' ? result.municipality.municipalRate : result.person.churchRate;
    box.append(el('p', {}, `${ctx.muniName(result.municipality.name)}: ${pct(value)}`), sourceList([{ ...ctx.municipalities.source, excerpt: '' }], ctx));
    return box;
  }
  const entry = ctx.files.incomeTax.params[key] ?? ctx.files.consumption.params[key] ?? ctx.files.benefits.params[key];
  if (!entry) return box;
  box.append(formatValue(key, entry.value));
  const srcs = [entry.source];
  if (key === 'toimeentulotuki' && ctx.toimeentulotukiHousing?.source) {
    srcs.push({ ...ctx.toimeentulotukiHousing.source, excerpt: '' });
  }
  box.append(sourceList(srcs, ctx));
  const note = ctx.paramNote(key, entry.note);
  if (note) box.append(el('p', { class: 'small' }, note));
  return box;
}

const PERCENT_FIELDS = new Set(['rate', 'careRate', 'upperRate', 'general', 'reduced', 'surchargeRate', 'phaseOutRate', 'adjustmentRate', 'interestShare', 'shareMaintenanceCapShare', 'financingCapShare', 'extraOwnShareRate', 'floorShare', 'minimumPaymentShareOfDaily', 'stepCut']);
const PERCENT_PARAMS = new Set(['employeePensionRate', 'employeeUnemploymentRate', 'vatGroupRates', 'priceChanges', 'alandStateRateReduction']);

function formatScalar(v, asPercent) {
  if (v === null) return '—';
  if (typeof v === 'boolean') return v ? t('value.yes') : t('value.no');
  if (typeof v === 'string') return tmap('methods', v) ?? v;
  if (asPercent) return pct(v);
  if (typeof v === 'number' && !Number.isInteger(v) && Math.abs(v * 100 - Math.round(v * 100)) < 1e-9) {
    return minus(nf('dec2', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v));
  }
  return num(v);
}

const isPlain = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/**
 * Readable rendering of a parameter value. `shape`, an object such as a plan's change,
 * limits the rendering to the fields it has, at every level.
 */
export function formatValue(param, value, shape) {
  if (param === 'stateScale' && Array.isArray(value)) {
    return el('div', { class: 'table-scroll' }, el('table', { class: 'scale' },
      el('caption', { class: 'visually-hidden' }, t('scale.caption')),
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col' }, t('scale.from')),
        el('th', { scope: 'col' }, t('scale.taxAtFrom')),
        el('th', { scope: 'col' }, t('scale.rate')))),
      el('tbody', {}, ...value.map((b) => el('tr', {}, el('td', {}, num(b.from)), el('td', {}, num(b.taxAtFrom)), el('td', {}, pct(b.rate)))))));
  }
  if (param === 'phaseOut' && value && !Array.isArray(value)) {
    return el('span', {}, `${num(value.from)}–${value.to === null ? '' : `${num(value.to)} `}€: ${pct(value.rate)}`);
  }
  if (param === 'ageRaises' && value && !Array.isArray(value)) {
    const ages = value.toAge === null
      ? t('ageRaises.over', { from: value.fromAge })
      : t('ageRaises.range', { from: value.fromAge, to: value.toAge - 1 });
    return el('span', {}, `${ages}: +${num(value.amount)} €`);
  }
  if (param === 'untilAgeByBirthYear' && value && !Array.isArray(value)) {
    const born = value.bornUpTo === null ? t('untilAge.later') : t('untilAge.bornUpTo', { year: value.bornUpTo });
    return el('span', {}, t('untilAge.until', { born, age: value.age }));
  }
  const percentParam = PERCENT_PARAMS.has(param);
  if (value === null || typeof value !== 'object') return el('span', {}, formatScalar(value, percentParam));
  if (Array.isArray(value)) {
    if (!value.length) return el('span', {}, t('value.none'));
    if (value.every((v) => typeof v !== 'object')) return el('span', {}, value.map((v) => formatScalar(v, percentParam)).join('; '));
    return el('ul', { class: 'values' }, ...value.map((item) => el('li', {}, formatValue(param, item))));
  }
  const keys = Object.keys(value).filter((k) => !isPlain(shape) || k in shape);
  if (!keys.length) return el('span', {}, t('value.noExceptions'));
  return el('ul', { class: 'values' }, ...keys.map((k) => {
    const v = value[k];
    const name = tmap('fieldLabelsIn', param)?.[k] ?? tmap('fieldLabels', k) ?? tmap('labels', k) ?? k;
    if (v && typeof v === 'object') return el('li', {}, `${name}: `, formatValue(k, v, isPlain(shape) ? shape[k] : undefined));
    if (k === 'taxYear') return el('li', {}, `${name}: ${v}`);
    return el('li', {}, `${name}: ${formatScalar(v, percentParam || PERCENT_FIELDS.has(k))}`);
  }));
}

// --- Static page text -------------------------------------------------------------

/** Builds DOM nodes from translated text with [link](target) markup. */
export function richNodes(parts, resolve) {
  return parts.map((p) => (typeof p === 'string' ? p : el('a', { href: resolve(p.href) }, p.text)));
}
