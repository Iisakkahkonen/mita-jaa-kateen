// Extracts 2027 municipal, Lutheran and Orthodox parish income tax rates from the
// saved Vero decision page into data/2027/municipalities.json.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from '../layout.js';
import { decodeEntities, sourceIndex } from './util.js';

const SOURCE_ID = 'vero-kunta-seurakunta-2027';
const html = await readFile(path.join(ROOT, 'sources/files', `${SOURCE_ID}.html`), 'utf8');

const match = html.match(/:rows="([^"]*)"/);
if (!match) throw new Error('Rate table not found in the saved page');
const rows = JSON.parse(decodeEntities(match[1]));

const pct = (cell) => {
  const text = cell?.text?.trim();
  if (!text || text === '-') return null;
  return Math.round(Number(text.replace(',', '.')) * 100) / 10000;
};

// Åland has its own state scale reduction, deductions and media fee (see income-tax.json).
const ALAND = new Set(['Brändö', 'Eckerö', 'Finström', 'Föglö', 'Geta', 'Hammarland', 'Jomala', 'Kumlinge',
  'Kökar', 'Lemland', 'Lumparland', 'Maarianhamina', 'Saltvik', 'Sottunga', 'Sund', 'Vårdö']);

const municipalities = rows.map((row) => {
  const name = decodeEntities(row.column_0.text).trim();
  return {
    name,
    municipalRate: pct(row.column_1),
    lutheranRate: pct(row.column_2),
    orthodoxRate: pct(row.column_3),
    ...(ALAND.has(name) ? { aland: true } : {}),
  };
});

for (const m of municipalities) {
  const [lo, hi] = m.aland ? [0.10, 0.20] : [0.04, 0.12];
  if (!(m.municipalRate > lo && m.municipalRate < hi)) throw new Error(`Implausible rate for ${m.name}: ${m.municipalRate}`);
}
const alandFound = municipalities.filter((m) => m.aland).length;
if (alandFound !== ALAND.size) throw new Error(`Expected ${ALAND.size} Åland municipalities, found ${alandFound}`);

const index = await sourceIndex();
const out = {
  about: 'Municipal and parish income tax rates for 2027, as fractions. Extracted by scripts/extract/municipalities.js.',
  year: 2027,
  source: {
    id: SOURCE_ID,
    locator: 'Taulukko: Kunta / Kunnan tuloveroprosentti / Ev.lut. seurakunnan tuloveroprosentti / Ortodoks. seurakunnan tuloveroprosentti',
    fetched_at: index[SOURCE_ID]?.fetched_at,
    sha256: index[SOURCE_ID]?.sha256,
  },
  municipalities,
};
await writeFile(path.join(ROOT, 'data/2027/municipalities.json'), `${JSON.stringify(out, null, 1)}\n`);
console.log(`${municipalities.length} municipalities`);
