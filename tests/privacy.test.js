// Guards the hard privacy rule: the published site loads nothing from other hosts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from '../scripts/layout.js';

async function files(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await files(full)));
    else out.push(full);
  }
  return out;
}

const siteFiles = (await files(path.join(ROOT, 'site'))).concat(await files(path.join(ROOT, 'engine')));

test('every HTML page sets a same-origin Content Security Policy', async () => {
  for (const file of siteFiles.filter((f) => f.endsWith('.html'))) {
    const html = await readFile(file, 'utf8');
    assert.match(html, /http-equiv="Content-Security-Policy"[^>]*default-src 'self'/, path.relative(ROOT, file));
  }
});

test('no page loads a script, stylesheet, font or image from another host', async () => {
  const external = /(?:src|href)=["']https?:\/\/|@import\s+url\(["']?https?:|url\(["']?https?:|\bimport\s[^;]*from\s+["']https?:/;
  for (const file of siteFiles.filter((f) => /\.(html|css|js)$/.test(f))) {
    const text = await readFile(file, 'utf8');
    // Plain links to other sites (<a href>) are fine: they load nothing until clicked.
    const withoutLinks = text.replace(/<a\s[^>]*>/g, '');
    assert.doesNotMatch(withoutLinks, external, path.relative(ROOT, file));
  }
});

test('no code sends data anywhere (no fetch/XHR/beacon to other origins)', async () => {
  for (const file of siteFiles.filter((f) => f.endsWith('.js'))) {
    const js = await readFile(file, 'utf8');
    assert.doesNotMatch(js, /sendBeacon|XMLHttpRequest|fetch\(\s*["']https?:/, path.relative(ROOT, file));
  }
});
