// Translated texts for plans and baseline data (titles, notes, reasons, labels).
// Finnish is the source of truth inside plans/*.json and data/2027/*.json. Translations live
// in plans/i18n/<lang>.json and data/<year>/i18n/<lang>.json; each entry records a hash of
// the Finnish text it translates (`src`), and tests/i18n.test.js fails if one goes stale.
// Verbatim source quotes are never translated.
import { lang } from './i18n.js';

let planTr = { fi: {} };
let dataTr = { fi: {} };
let muniIndex = null;

/** Loads the translation files for every language (they are small, and this keeps offline use complete). */
export async function loadTranslations(getJson, year) {
  const [planSv, planEn, dataSv, dataEn] = await Promise.all([
    getJson('../plans/i18n/sv.json'),
    getJson('../plans/i18n/en.json'),
    getJson(`../data/${year}/i18n/sv.json`),
    getJson(`../data/${year}/i18n/en.json`),
  ]);
  planTr = { fi: {}, sv: planSv, en: planEn };
  dataTr = { fi: {}, sv: dataSv, en: dataEn };
}

/** Texts of one plan in the current language. `lang` on each text says which language it is in. */
export function planText(plan) {
  const l = lang();
  const tr = planTr[l]?.[plan.id];
  const pick = (value, fallback) => (value ? { text: value, lang: l } : { text: fallback, lang: 'fi' });
  return {
    party: pick(tr?.party, plan.party),
    document: pick(tr?.document, plan.document.title),
    measure(id) {
      const fiMeasure = plan.measures.find((m) => m.id === id);
      const m = tr?.measures?.[id];
      return {
        title: pick(m?.title, fiMeasure.title),
        note: fiMeasure.note ? pick(m?.note, fiMeasure.note) : null,
      };
    },
    item(kind, index) {
      const fiItem = plan[kind][index];
      const it = tr?.[kind]?.[index];
      return {
        title: pick(it?.title, fiItem.title),
        amount: fiItem.amount ? pick(it?.amount, fiItem.amount) : null,
        reason: fiItem.reason ? pick(it?.reason, fiItem.reason) : null,
      };
    },
  };
}

/** Party name in the current language, as plain text (for sorting and the share image). */
export const partyName = (plan) => planText(plan).party.text;

/** A baseline parameter's note in the current language, or the Finnish note. */
export function paramNote(key, fiNote) {
  if (!fiNote) return null;
  return dataTr[lang()]?.params?.[key]?.note ?? fiNote;
}

/** A spending group's label in the current language. */
export function spendingLabel(id, fiLabel) {
  return dataTr[lang()]?.spending?.[id]?.label ?? fiLabel;
}

// --- Municipality names ---------------------------------------------------------------
// The calculation always uses the Finnish name. Swedish pages show Swedish names; English
// pages show Finnish names, except on Åland, where municipalities are known by Swedish names.
// Search accepts both names in every language.

export function initMunicipalities(list) {
  muniIndex = list.map((m) => ({ fi: m.name, sv: m.nameSv ?? m.name, aland: Boolean(m.aland) }));
}

export function muniDisplay(fiName) {
  const m = muniIndex?.find((x) => x.fi === fiName);
  if (!m) return fiName;
  const l = lang();
  if (l === 'sv' || (l === 'en' && m.aland)) return m.sv;
  return m.fi;
}

/** The other official name, if any, for showing next to the display name. */
export function muniAlias(fiName) {
  const m = muniIndex?.find((x) => x.fi === fiName);
  if (!m || m.fi === m.sv) return null;
  const shown = muniDisplay(fiName);
  return shown === m.fi ? m.sv : m.fi;
}

/** Finnish name for anything a person typed (either language, any case), or null. */
export function muniLookup(text) {
  const q = text.trim().toLowerCase();
  if (!q) return null;
  const m = muniIndex?.find((x) => x.fi.toLowerCase() === q || x.sv.toLowerCase() === q);
  return m ? m.fi : null;
}

/** Municipalities sorted by display name, with matches for a query first by prefix, then by substring. */
export function muniSearch(query, max = 40) {
  const l = lang();
  const collator = new Intl.Collator(l === 'en' ? 'fi' : l);
  const all = muniIndex.map((m) => ({ fi: m.fi, shown: muniDisplay(m.fi), alias: muniAlias(m.fi) }))
    .sort((a, b) => collator.compare(a.shown, b.shown));
  const q = query.trim().toLowerCase();
  if (!q) return all.slice(0, max);
  const starts = (s) => s?.toLowerCase().startsWith(q);
  const has = (s) => s?.toLowerCase().includes(q);
  const first = all.filter((m) => starts(m.shown));
  const second = all.filter((m) => !starts(m.shown) && starts(m.alias));
  const third = all.filter((m) => !starts(m.shown) && !starts(m.alias) && (has(m.shown) || has(m.alias)));
  return [...first, ...second, ...third].slice(0, max).map((m) => ({ ...m, viaAlias: !has(m.shown) }));
}
