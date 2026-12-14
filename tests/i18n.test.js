// Languages: the Swedish and English pages and texts stay complete and in step with Finnish.
// The calculation itself is language-independent (engine/ has no language code at all).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, MOUNTS } from '../scripts/layout.js';
import { DICTS, LANGS, PAGES } from '../site/js/i18n.js';
import { GENERATED, generatePage } from '../scripts/i18n-pages.js';
import { TRANSLATED, contentEntries, readTranslations, checkTranslations } from '../scripts/i18n-content.js';

const SITE = path.join(ROOT, 'site');
const read = (p) => readFile(p, 'utf8');

async function files(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await files(full)));
    else out.push(full);
  }
  return out;
}
const htmlFiles = (await files(SITE)).filter((f) => f.endsWith('.html'));

const shape = (v) => (typeof v === 'object' && v !== null ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v);

test('every language has exactly the same text keys as Finnish', () => {
  for (const lang of LANGS) {
    assert.deepEqual(shape(DICTS[lang]), shape(DICTS.fi), `${lang}.js keys or types differ from fi.js`);
  }
});

test('translated text functions accept the same parameters without throwing', () => {
  const params = { year: 2027, amount: '1 €', count: 2, label: 'a', item: 'b', message: 'm', months: 3, cancelled: 1, monthly: '1 €',
    guardian: '1 €', assets: true, max: '1 €', basic: '1 €', housing: '1 €', name: 'Helsinki', capped: true, water: '1 €', expenses: '1 €',
    income: '1 €', loan: '1 €', deduction: '1 €', rate: '1 %', church: '1 %', fuel: true, children: true, affecting: 1, total: 2,
    party: 'P', rows: 'r', from: 18, to: 64, born: 'x', age: 68 };
  for (const lang of LANGS) {
    for (const [key, value] of Object.entries(DICTS[lang])) {
      if (typeof value === 'function') assert.equal(typeof value(params), 'string', `${lang} ${key}`);
    }
  }
});

test('every text key used by the scripts exists', async () => {
  const keys = new Set(Object.keys(DICTS.fi));
  for (const file of (await files(path.join(SITE, 'js'))).filter((f) => f.endsWith('.js') && !f.includes(`${path.sep}i18n${path.sep}`))) {
    const js = await read(file);
    for (const m of js.matchAll(/\bt\('([^']+)'/g)) assert.ok(keys.has(m[1]), `${path.relative(ROOT, file)}: unknown key ${m[1]}`);
  }
});

test('the Swedish and English calculator pages are generated from the Finnish page', async () => {
  const source = await read(path.join(SITE, 'index.html'));
  assert.equal(generatePage(source, 'fi'), source, 'site/index.html and site/js/i18n/fi.js disagree; run node scripts/i18n-pages.js');
  for (const { lang, file } of GENERATED) {
    assert.equal(await read(file), generatePage(source, lang), `${path.relative(ROOT, file)} is out of date; run node scripts/i18n-pages.js`);
  }
});

test('plan and data texts are translated, and no translation is older than its Finnish text', async () => {
  const entries = await contentEntries();
  for (const lang of TRANSLATED) {
    assert.deepEqual(checkTranslations(entries, await readTranslations(lang)), [], `${lang}: run node scripts/i18n-stamp.js for details`);
  }
});

test('every page exists in every language, with the right lang attribute', async () => {
  for (const [name, byLang] of Object.entries(PAGES)) {
    for (const lang of LANGS) {
      const rel = byLang[lang] === '' || byLang[lang].endsWith('/') ? `${byLang[lang]}index.html` : byLang[lang];
      const html = await read(path.join(SITE, rel)).catch(() => null);
      assert.ok(html, `${name} missing in ${lang}: site/${rel}`);
      assert.match(html, new RegExp(`<html lang="${lang}">`), `site/${rel} should be lang="${lang}"`);
    }
  }
});

// Resolves a link from a site page the way the dev server and GitHub Pages do.
async function exists(fromFile, url) {
  const clean = url.split('#')[0].split('?')[0];
  if (!clean) return true;
  const fromUrl = `/${path.relative(SITE, path.dirname(fromFile)).replaceAll('\\', '/')}/`.replace(/\/+/g, '/');
  let target = new URL(clean, `http://x${fromUrl}`).pathname;
  if (target.endsWith('/')) target += 'index.html';
  for (const { prefix, dir, only } of MOUNTS) {
    if (!target.startsWith(prefix)) continue;
    const restPath = decodeURIComponent(target.slice(prefix.length));
    if (only && !only.includes(restPath)) return false;
    return stat(path.join(dir, restPath)).then((s) => s.isFile(), () => false);
  }
  return false;
}

test('every relative link and asset on every page exists', async () => {
  for (const file of htmlFiles) {
    const html = await read(file);
    for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
      const url = m[1];
      if (/^(?:[a-z]+:|#)/i.test(url)) continue;
      assert.ok(await exists(file, url), `${path.relative(ROOT, file)}: broken link ${url}`);
    }
  }
});

test('the language switch on every page points to the same page in the other languages', async () => {
  for (const file of htmlFiles) {
    const html = await read(file);
    const nav = /<nav class="lang-switch"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1];
    assert.ok(nav, `${path.relative(ROOT, file)}: no language switch`);
    const links = [...nav.matchAll(/<a href="([^"]+)"[^>]*\slang="([a-z]+)"[^>]*>/g)];
    assert.deepEqual(links.map((l) => l[2]), LANGS, `${path.relative(ROOT, file)}: switch should list ${LANGS.join(', ')}`);
    const page = `${path.relative(SITE, file).replaceAll('\\', '/')}`.replace(/(^|\/)index\.html$/, '$1');
    const name = Object.keys(PAGES).find((n) => Object.values(PAGES[n]).includes(page));
    assert.ok(name, `${page} is not in PAGES`);
    for (const [, href, lang] of links) {
      const target = new URL(href, `http://x/${page.includes('/') ? page.slice(0, page.lastIndexOf('/') + 1) : ''}`).pathname.slice(1);
      assert.equal(target, PAGES[name][lang], `${page}: ${lang} link should go to ${PAGES[name][lang]}`);
    }
  }
});

test('the service worker precaches only pages that exist', async () => {
  const sw = await read(path.join(SITE, 'sw.js'));
  const list = JSON.parse(`[${/const PRECACHE = \[([\s\S]*?)\];/.exec(sw)[1].replaceAll("'", '"').replace(/,\s*$/, '')}]`);
  for (const p of list) assert.ok(await exists(path.join(SITE, 'sw.js'), p), `sw.js precaches missing ${p}`);
  for (const [, byLang] of Object.entries(PAGES)) for (const lang of LANGS) assert.ok(list.includes(byLang[lang] || './'), `sw.js should precache ${byLang[lang] || './'}`);
});

test('the engine has no language-dependent code', async () => {
  for (const file of (await files(path.join(ROOT, 'engine'))).filter((f) => f.endsWith('.js'))) {
    const js = await read(file);
    assert.doesNotMatch(js, /site\/js\/i18n|toLocaleString|Intl\./, `${path.relative(ROOT, file)} should not format or translate`);
  }
});
