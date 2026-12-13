import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from '../layout.js';

const NAMED = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', aring: 'å', Auml: 'Ä', Ouml: 'Ö', Aring: 'Å', sect: '§' };

export function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (whole, name) => NAMED[name] ?? whole);
}

export async function sourceIndex() {
  return JSON.parse(await readFile(path.join(ROOT, 'sources/index.json'), 'utf8'));
}
