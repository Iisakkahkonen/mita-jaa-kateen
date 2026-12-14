// Lists every translatable Finnish text in the plans and baseline data, with a short hash
// of the Finnish wording. Translations in plans/i18n/<lang>.json and data/<year>/i18n/<lang>.json
// store that hash as `src`; when the Finnish text changes, the hash no longer matches and
// tests/i18n.test.js fails until the translation is checked and re-stamped
// (node scripts/i18n-stamp.js --restamp <lang>).
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './layout.js';

export const TRANSLATED = ['sv', 'en'];
export const YEAR = 2027;

export function hash(fields) {
  const clean = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined && v !== null));
  return createHash('sha256').update(JSON.stringify(clean)).digest('hex').slice(0, 12);
}

const readJson = async (p) => JSON.parse(await readFile(path.join(ROOT, p), 'utf8'));

/**
 * Entries to translate: { file, path: [keys…], fields: { name: finnish text }, src }.
 * `path` locates the entry inside the translation file.
 */
export async function contentEntries() {
  const entries = [];
  for (const id of await readJson('plans/index.json')) {
    const plan = await readJson(`plans/${id}.json`);
    const planFields = { party: plan.party, document: plan.document.title };
    entries.push({ file: 'plans', path: [id], fields: planFields, own: ['party', 'document'] });
    for (const m of plan.measures) {
      entries.push({ file: 'plans', path: [id, 'measures', m.id], fields: { title: m.title, note: m.note } });
    }
    for (const kind of ['notCalculable', 'companyLevel', 'outOfScope']) {
      (plan[kind] ?? []).forEach((item, i) => {
        entries.push({ file: 'plans', path: [id, kind, i], fields: { title: item.title, amount: item.amount, reason: item.reason } });
      });
    }
  }
  for (const name of ['income-tax', 'consumption', 'benefits']) {
    const data = await readJson(`data/${YEAR}/${name}.json`);
    for (const [key, entry] of Object.entries(data.params)) {
      if (entry.note) entries.push({ file: 'data', path: ['params', key], fields: { note: entry.note } });
    }
  }
  const spending = await readJson(`data/${YEAR}/spending.json`);
  for (const [id, g] of Object.entries(spending.groups)) {
    entries.push({ file: 'data', path: ['spending', id], fields: { label: g.label } });
  }
  for (const e of entries) e.src = hash(e.fields);
  return entries;
}

export const translationFile = (file, lang) => (file === 'plans' ? `plans/i18n/${lang}.json` : `data/${YEAR}/i18n/${lang}.json`);

export async function readTranslations(lang) {
  return { plans: await readJson(translationFile('plans', lang)), data: await readJson(translationFile('data', lang)) };
}

export function getAt(obj, keys) {
  return keys.reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

/** Problems with one language's translations: missing entries or fields, and stale hashes. */
export function checkTranslations(entries, tr) {
  const problems = [];
  for (const e of entries) {
    const t = getAt(tr[e.file], e.path);
    const where = `${e.file}:${e.path.join('.')}`;
    if (!t) { problems.push(`${where}: missing`); continue; }
    for (const [field, value] of Object.entries(e.fields)) {
      if (value && !t[field]) problems.push(`${where}: missing ${field}`);
      if (!value && t[field]) problems.push(`${where}: has ${field}, but the Finnish text has none`);
    }
    if (t.src !== e.src) problems.push(`${where}: Finnish text changed since translation (src ${t.src ?? 'none'}, now ${e.src})`);
  }
  return problems;
}
