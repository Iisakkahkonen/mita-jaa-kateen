// Checks that every excerpt fragment (split on "...") occurs in the source's text extract.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
const [repo, txt] = process.argv.slice(2);
const norm = (s) => s.replace(/­/g, '').replace(/-\s*\n\s*/g, '').replace(/[‐‑–—]/g, '-').replace(/[“”"]/g, '"').replace(/\s+/g, ' ').toLowerCase();
const cache = {};
const text = (id) => cache[id] ??= existsSync(`${txt}/${id}.txt`) ? norm(readFileSync(`${txt}/${id}.txt`, 'utf8')) : null;
const found = [];
function walk(x, where) {
  if (Array.isArray(x)) x.forEach((v, i) => walk(v, `${where}[${i}]`));
  else if (x && typeof x === 'object') {
    if (x.id && typeof x.excerpt === 'string' && x.excerpt) found.push({ ...x, where });
    for (const [k, v] of Object.entries(x)) walk(v, `${where}.${k}`);
  }
}
for (const f of readdirSync(`${repo}/plans`).filter((f) => f.endsWith(".json"))) walk(JSON.parse(readFileSync(`${repo}/plans/${f}`, 'utf8')), f);
walk(JSON.parse(readFileSync(`${repo}/data/2027/benefits.json`, 'utf8')), 'benefits.json');
let bad = 0;
for (const s of found) {
  const t = text(s.id);
  if (!t) { console.log(`NO TEXT ${s.id} (${s.where})`); continue; }
  for (const frag of s.excerpt.split(/\s*\.\.\.\s*/).map(norm).filter((x) => x.length > 3)) {
    if (!t.includes(frag)) { bad++; console.log(`MISSING ${s.id} ${s.where}\n   "${frag.slice(0, 160)}"`); }
  }
}
console.log(`${found.length} excerpts, ${bad} missing fragments`);
