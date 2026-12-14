// Language support: Finnish (source of truth), Swedish and English.
// Only presentation changes with the language; the calculation is identical.
// Importable in Node too (scripts/i18n-pages.js), so nothing here touches the DOM
// at load time except reading <html lang>.
import fi from './i18n/fi.js';
import sv from './i18n/sv.js';
import en from './i18n/en.js';

export const LANGS = ['fi', 'sv', 'en'];
export const DICTS = { fi, sv, en };
export const LOCALES = { fi: 'fi-FI', sv: 'sv-FI', en: 'en-GB' };
export const NATIVE_NAMES = { fi: 'Suomi', sv: 'Svenska', en: 'English' };

// Page paths relative to the site root, per language.
export const PAGES = {
  home: { fi: '', sv: 'sv/', en: 'en/' },
  methodology: { fi: 'menetelma.html', sv: 'sv/metod.html', en: 'en/methodology.html' },
  changelog: { fi: 'muutokset.html', sv: 'sv/andringar.html', en: 'en/changelog.html' },
  privacy: { fi: 'tietosuoja.html', sv: 'sv/dataskydd.html', en: 'en/privacy.html' },
};

/** The language directory prefix of a language, relative to the site root. */
export const langDir = (lang) => PAGES.home[lang];

let current = typeof document !== 'undefined' && LANGS.includes(document.documentElement.lang)
  ? document.documentElement.lang
  : 'fi';

export const lang = () => current;
export const locale = () => LOCALES[current];

export function setLang(next) {
  if (!LANGS.includes(next)) throw new Error(`Unknown language ${next}`);
  current = next;
}

/**
 * The text for `key` in the current language (or `forLang`). Entries may be functions
 * taking `params`. Falls back to Finnish, then to the key itself.
 */
export function t(key, params, forLang = current) {
  const value = DICTS[forLang][key] ?? fi[key];
  if (value === undefined) return key;
  return typeof value === 'function' ? value(params ?? {}) : value;
}

/**
 * Splits a translated string with [link text](target) markup into parts:
 * plain strings and { text, href } links. Targets are page:<name> or absolute URLs.
 */
export function richParts(text) {
  const parts = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push({ text: m[1], href: m[2] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** Resolves a rich-text link target to a path relative to `fromDir` (a language dir). */
export function resolveTarget(target, forLang, fromDir) {
  if (!target.startsWith('page:')) return target;
  const page = PAGES[target.slice(5)];
  if (!page) throw new Error(`Unknown page ${target}`);
  return relativePath(fromDir, page[forLang]);
}

/** Path from a directory ('' or 'sv/' or 'en/') to a root-relative path. */
export function relativePath(fromDir, to) {
  if (fromDir && to.startsWith(fromDir)) return to.slice(fromDir.length) || './';
  const up = fromDir ? '../'.repeat(fromDir.split('/').filter(Boolean).length) : '';
  const out = `${up}${to}`;
  return out === '' ? './' : out;
}

/** A named map entry (labels, fieldLabels, …) in the current language, falling back to Finnish. */
export function tmap(map, key, forLang = current) {
  return DICTS[forLang][map]?.[key] ?? fi[map]?.[key];
}
