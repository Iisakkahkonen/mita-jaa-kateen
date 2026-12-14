// Extracts 2027 municipal maximum acceptable housing costs for perustoimeentulotuki
// from the saved Finlex decree VNA 765/2026 into data/2027/toimeentulotuki-housing.json.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from '../layout.js';
import { sourceIndex } from './util.js';

const SOURCE_ID = 'vna-765-2026';
const html = await readFile(path.join(ROOT, 'sources/files', `${SOURCE_ID}.html`), 'utf8');

// Finlex renders the decree body in Next.js RSC flight chunks (`self.__next_f.push([1,"..."])`).
let joined = '';
for (const m of html.matchAll(/self\.__next_f\.push\(\[1,"((?:\\.|[^"\\])*)"\]\)/g)) {
  joined += JSON.parse(`"${m[1]}"`);
}

const map = new Map();
for (const line of joined.split('\n')) {
  const colon = line.indexOf(':');
  if (colon === -1) continue;
  const id = line.slice(0, colon);
  const rest = line.slice(colon + 1);
  if (!rest.startsWith('[') && !rest.startsWith('{')) continue;
  try { map.set(id, JSON.parse(rest)); } catch {}
}

const resolve = (n) => {
  if (typeof n !== 'string') return n;
  if (n.startsWith('$L') && map.has(n.slice(2))) return map.get(n.slice(2));
  if (n.startsWith('$') && map.has(n.slice(1))) return map.get(n.slice(1));
  return n;
};

const textOf = (node) => {
  node = resolve(node);
  if (node == null || node === '$undefined') return '';
  if (typeof node === 'string') return node.startsWith('$') ? '' : node;
  if (typeof node === 'number') return String(node);
  if (Array.isArray(node)) {
    if (node[0] === '$') return textOf(node[3]?.children);
    return node.map(textOf).join('');
  }
  if (typeof node === 'object') return textOf(node.children);
  return '';
};

const tables = [];
function findTables(node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    if (node[0] === '$' && node[1] === 'table') { tables.push(node); return; }
    for (const x of node) findTables(x);
  } else {
    for (const v of Object.values(node)) findTables(v);
  }
}
for (const v of map.values()) findTables(v);

function extractRows(node, out = []) {
  node = resolve(node);
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    if (node[0] === '$' && node[1] === 'tr') {
      const cells = [];
      const findCells = (n) => {
        n = resolve(n);
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) {
          if (n[0] === '$' && (n[1] === 'td' || n[1] === 'th')) {
            cells.push(textOf(n[3]?.children).trim());
            return;
          }
          for (const x of n) findCells(x);
        } else {
          findCells(n.children);
        }
      };
      findCells(node[3]?.children);
      out.push(cells);
      return out;
    }
    for (const x of node) extractRows(x, out);
  } else {
    extractRows(node.children, out);
  }
  return out;
}

const fiTable = tables
  .map((t) => extractRows(t))
  .find((rows) => rows[0]?.[0] === 'Kunta');
if (!fiTable) throw new Error('Finnish municipal housing limit table not found in vna-765-2026.html');

const num = (cell, name) => {
  const n = Number(String(cell).replace(/[\s\u00a0]/g, ''));
  if (!Number.isInteger(n) || n <= 0) throw new Error(`Invalid number "${cell}" for ${name}`);
  return n;
};

const limits = {};
for (const row of fiTable.slice(1)) {
  if (row.length !== 6) throw new Error(`Expected 6 cells, got ${row.length}: ${JSON.stringify(row)}`);
  const [name, p1, p2, p3, p4, extra] = row;
  const byPersons = [num(p1, name), num(p2, name), num(p3, name), num(p4, name)];
  const extraNum = num(extra, name);
  if (byPersons[0] < 350 || byPersons[0] > 900) throw new Error(`Implausible 1-person limit for ${name}: ${byPersons[0]}`);
  if (extraNum < 80 || extraNum > 150) throw new Error(`Implausible extra-person limit for ${name}: ${extraNum}`);
  if (limits[name]) throw new Error(`Duplicate municipality: ${name}`);
  limits[name] = { byPersons, perExtraPerson: extraNum };
}

// Cross-check 1-to-1 against mainland municipalities in municipalities.json.
const muniData = JSON.parse(await readFile(path.join(ROOT, 'data/2027/municipalities.json'), 'utf8'));
const mainland = new Set(muniData.municipalities.filter((m) => !m.aland).map((m) => m.name));
const extracted = new Set(Object.keys(limits));
const missing = [...mainland].filter((m) => !extracted.has(m));
const extra = [...extracted].filter((m) => !mainland.has(m));
if (missing.length || extra.length) {
  throw new Error(`Municipality mismatch: missing=${JSON.stringify(missing)}, extra=${JSON.stringify(extra)}`);
}

const index = await sourceIndex();
const out = {
  about: 'Municipal maximum acceptable housing costs (€/month) for perustoimeentulotuki in 2027 (VNA 765/2026, Liite). Åland has its own legislation. Extracted by scripts/extract/toimeentulotuki-housing.js.',
  year: 2027,
  source: {
    id: SOURCE_ID,
    locator: 'Liite: Perustoimeentulotuen asumismenojen kuntakohtaiset rajat 1.1.–31.12.2027',
    fetched_at: index[SOURCE_ID]?.fetched_at,
    sha256: index[SOURCE_ID]?.sha256,
  },
  limits,
};

await writeFile(path.join(ROOT, 'data/2027/toimeentulotuki-housing.json'), `${JSON.stringify(out, null, 1)}\n`);
console.log(`${Object.keys(limits).length} mainland municipalities`);
