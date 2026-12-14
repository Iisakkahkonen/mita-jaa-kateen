// Stamps translations of plan and data texts with the hash of the Finnish text they translate.
//
//   node scripts/i18n-stamp.js                 stamp entries that have no hash yet; list problems
//   node scripts/i18n-stamp.js --restamp sv    after checking a changed translation, stamp all of sv
//
// A hash that no longer matches means the Finnish text changed after it was translated.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './layout.js';
import { TRANSLATED, contentEntries, readTranslations, translationFile, getAt, checkTranslations } from './i18n-content.js';

const args = process.argv.slice(2);
const restamp = args.includes('--restamp') ? args.filter((a) => !a.startsWith('--')) : [];
const entries = await contentEntries();
let problems = 0;

for (const lang of TRANSLATED) {
  const tr = await readTranslations(lang);
  for (const e of entries) {
    const t = getAt(tr[e.file], e.path);
    if (!t) continue;
    if (t.src === undefined || restamp.includes(lang)) {
      const { src, ...rest } = t;
      for (const k of Object.keys(t)) delete t[k];
      Object.assign(t, { src: e.src }, rest);
    }
  }
  for (const file of ['plans', 'data']) {
    await writeFile(path.join(ROOT, translationFile(file, lang)), `${JSON.stringify(tr[file], null, 2)}\n`);
  }
  for (const p of checkTranslations(entries, tr)) { problems += 1; console.log(`${lang} ${p}`); }
}
console.log(problems ? `${problems} problem(s)` : 'All translations present and up to date.');
if (problems) process.exitCode = 1;
