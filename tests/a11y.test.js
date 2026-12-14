// Accessibility checks that can run without a browser (WCAG 2.2 AA): colour contrast of the
// palette in light and dark mode, form labels and descriptions, page language, landmarks and
// headings. Keyboard use, focus order and screen reader output are checked by hand in a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from '../scripts/layout.js';

const SITE = path.join(ROOT, 'site');
const css = await readFile(path.join(SITE, 'css', 'style.css'), 'utf8');

function vars(block) {
  return Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2]]));
}
const light = vars(/:root\s*\{([\s\S]*?)\n\}/.exec(css)[1]);
const dark = { ...light, ...vars(/@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([\s\S]*?)\}/.exec(css)[1]) };

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// [foreground, background, minimum ratio]. 4.5 for text, 3 for borders of controls and focus rings.
const PAIRS = [
  ['text', 'bg', 4.5], ['text', 'surface', 4.5], ['text', 'surface-2', 4.5],
  ['muted', 'bg', 4.5], ['muted', 'surface', 4.5], ['muted', 'surface-2', 4.5],
  ['on-ink', 'ink', 4.5], ['on-ink', 'ink-hover', 4.5],
  ['error', 'error-bg', 4.5], ['error', 'surface', 4.5],
  ['line-strong', 'surface', 3], ['line-strong', 'bg', 3],
  ['focus', 'bg', 3], ['focus', 'surface', 3], ['error', 'bg', 3],
];

for (const [name, palette] of [['light', light], ['dark', dark]]) {
  test(`colour contrast meets WCAG 2.2 AA in ${name} mode`, () => {
    for (const [fg, bg, min] of PAIRS) {
      assert.ok(palette[fg] && palette[bg], `--${fg} or --${bg} missing`);
      const ratio = contrast(palette[fg], palette[bg]);
      assert.ok(ratio >= min, `${name}: --${fg} ${palette[fg]} on --${bg} ${palette[bg]} is ${ratio.toFixed(2)}:1, needs ${min}:1`);
    }
  });
}

async function files(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await files(full)));
    else out.push(full);
  }
  return out;
}
const pages = await Promise.all((await files(SITE)).filter((f) => f.endsWith('.html'))
  .map(async (f) => ({ name: path.relative(ROOT, f), html: await readFile(f, 'utf8') })));

test('every page declares its language, has a skip link, one main landmark and a title', () => {
  for (const { name, html } of pages) {
    assert.match(html, /<html lang="(fi|sv|en)">/, `${name}: lang`);
    assert.match(html, /<a class="skip-link" href="#main"[\s>]/, `${name}: skip link`);
    assert.equal((html.match(/<main\b/g) ?? []).length, 1, `${name}: one <main>`);
    assert.match(html, /<main id="main"/, `${name}: main#main`);
    assert.match(html, /<title[^>]*>[^<]+<\/title>/, `${name}: title`);
    assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/, `${name}: zoom must not be disabled`);
  }
});

test('every page has one h1 (the Finnish changelog takes its h1 from CHANGELOG.md)', async () => {
  const changelog = await readFile(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  for (const { name, html } of pages) {
    const count = (html.match(/<h1\b/g) ?? []).length;
    if (name.endsWith(`site${path.sep}muutokset.html`)) assert.match(changelog, /^# /m);
    else assert.equal(count, 1, `${name}: one h1`);
  }
});

test('every form control on the calculator pages has a label, and described-by targets exist', () => {
  for (const { name, html } of pages.filter((p) => /index\.html$/.test(p.name))) {
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    const labelled = new Set([...html.matchAll(/<label[^>]*\sfor="([^"]+)"/g)].map((m) => m[1]));
    for (const m of html.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
      const attrs = m[2];
      const id = /\sid="([^"]+)"/.exec(attrs)?.[1];
      const type = /\stype="([^"]+)"/.exec(attrs)?.[1];
      // Checkboxes and radios are wrapped in their label.
      const wrapped = type === 'checkbox' || type === 'radio';
      assert.ok(wrapped || (id && labelled.has(id)), `${name}: ${m[0]} has no <label for>`);
      for (const ref of (/\saria-describedby="([^"]+)"/.exec(attrs)?.[1] ?? '').split(' ').filter(Boolean)) {
        assert.ok(ids.has(ref), `${name}: aria-describedby="${ref}" points nowhere`);
      }
    }
    assert.match(html, /role="combobox"[^>]*aria-controls="municipality-list"/, `${name}: combobox wiring`);
    assert.match(html, /id="form-error" class="error" role="alert"/, `${name}: error message is announced`);
    assert.match(html, /role="status"/, `${name}: status region for results`);
  }
});

test('the styles keep visible focus, respect reduced motion and do not remove zoom', () => {
  assert.match(css, /:focus-visible\s*\{\s*outline: 3px solid var\(--focus\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /@media \(forced-colors: active\)/);
  assert.doesNotMatch(css, /user-scalable|maximum-scale/);
  assert.match(css, /--control-h: 2\.75rem/, 'controls are at least 44 px tall');
});
