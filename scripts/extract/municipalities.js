// Extracts 2027 municipal, Lutheran and Orthodox parish income tax rates from the
// saved Vero decision page into data/2027/municipalities.json. The Swedish version of
// the same decision gives each municipality its Swedish name (nameSv) for the Swedish UI.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from '../layout.js';
import { decodeEntities, sourceIndex } from './util.js';

const SOURCE_ID = 'vero-kunta-seurakunta-2027';
const SV_SOURCE_ID = 'vero-kunta-seurakunta-2027-sv';

async function tableRows(id) {
  const html = await readFile(path.join(ROOT, 'sources/files', `${id}.html`), 'utf8');
  const match = html.match(/:rows="([^"]*)"/);
  if (!match) throw new Error(`Rate table not found in the saved page ${id}`);
  return JSON.parse(decodeEntities(match[1]));
}
const rows = await tableRows(SOURCE_ID);
const svRows = await tableRows(SV_SOURCE_ID);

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

// Swedish names. The Swedish table is in Swedish alphabetical order and has no
// municipality code, so rows are paired (1) by identical name, then (2) by the
// three tax rates where that combination is unique among the remaining rows, and
// (3) for the few rate ties, by the table below. Every pair must have equal rates.
const RATE_TIES = {
  Alavus: 'Alavo', Teuva: 'Östermark', Espoo: 'Esbo', Helsinki: 'Helsingfors',
  Halsua: 'Halso', Kaustinen: 'Kaustby', Iitti: 'Itis', Siuntio: 'Sjundeå',
  Kokemäki: 'Kumo', Myrskylä: 'Mörskom', Kristiinankaupunki: 'Kristinestad', Kruunupyy: 'Kronoby',
  Maalahti: 'Malax', Merikarvia: 'Sastmola', Marttila: 'S:t Mårtens', Sauvo: 'Sagu',
};
const rateKey = (row) => [1, 2, 3].map((i) => row[`column_${i}`]?.text?.trim()).join('|');
const fiRows = rows.map((row) => ({ name: decodeEntities(row.column_0.text).trim(), key: rateKey(row) }));
const svList = svRows.map((row) => ({ name: decodeEntities(row.column_0.text).trim(), key: rateKey(row) }));
if (svList.length !== fiRows.length) throw new Error(`Swedish table has ${svList.length} rows, Finnish ${fiRows.length}`);
const svByName = new Map(svList.map((r) => [r.name, r]));
const used = new Set();
const pairs = new Map();
for (const f of fiRows) {
  const same = svByName.get(f.name);
  if (same && !fiRows.some((x) => x !== f && RATE_TIES[x.name] === f.name)) { pairs.set(f.name, same); used.add(same.name); }
}
for (const f of fiRows) {
  if (pairs.has(f.name) || RATE_TIES[f.name]) continue;
  const fiLeft = fiRows.filter((x) => !pairs.has(x.name) && x.key === f.key);
  const svLeft = svList.filter((x) => !used.has(x.name) && x.key === f.key);
  if (fiLeft.length === 1 && svLeft.length === 1) { pairs.set(f.name, svLeft[0]); used.add(svLeft[0].name); }
}
for (const [fi, sv] of Object.entries(RATE_TIES)) {
  const target = svByName.get(sv);
  if (!target || used.has(sv)) throw new Error(`Swedish name ${sv} missing or already paired`);
  pairs.set(fi, target); used.add(sv);
}
for (const f of fiRows) {
  const sv = pairs.get(f.name);
  if (!sv) throw new Error(`No Swedish name for ${f.name}`);
  if (sv.key !== f.key) throw new Error(`Rates differ between ${f.name} and ${sv.name}`);
}
if (used.size !== svList.length) throw new Error('Swedish names not paired one-to-one');
for (const m of municipalities) {
  const sv = pairs.get(m.name).name;
  if (sv !== m.name) m.nameSv = sv;
}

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
  svSource: {
    id: SV_SOURCE_ID,
    locator: 'Tabell: Kommun / Kommunens inkomstskattesats / Ev.luth. församl. inkomstskattesats / Ortdox. församl. inkomstskattesats',
    fetched_at: index[SV_SOURCE_ID]?.fetched_at,
    sha256: index[SV_SOURCE_ID]?.sha256,
  },
  municipalities,
};
await writeFile(path.join(ROOT, 'data/2027/municipalities.json'), `${JSON.stringify(out, null, 1)}\n`);
console.log(`${municipalities.length} municipalities`);
