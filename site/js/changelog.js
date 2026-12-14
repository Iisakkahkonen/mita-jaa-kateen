// Shows CHANGELOG.md from this same site. A tiny Markdown subset: headings, list
// items, paragraphs, links and inline code. Text goes in as text nodes only.
// The log is kept in Finnish; on the Swedish and English pages it is marked lang="fi".
import './sw-register.js';
import { el } from './ui.js';
import { lang, t } from './i18n.js';

const target = document.getElementById('changelog');

function inline(text) {
  const out = [];
  const re = /\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    out.push(text.slice(last, m.index));
    if (m[1]) {
      // Relative links point into the repository.
      const href = /^https?:\/\//.test(m[2]) ? m[2] : `https://github.com/Iisakkahkonen/mita-jaa-kateen/blob/main/${m[2]}`;
      out.push(el('a', { href, rel: 'noopener noreferrer' }, m[1]));
    } else {
      out.push(el('code', {}, m[3]));
    }
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}

function render(markdown) {
  const nodes = [];
  let list = null;
  // The page has its own translated <h1>, so the log's headings start one level lower.
  const offset = lang() === 'fi' ? 0 : 1;
  for (const raw of markdown.split('\n')) {
    const line = raw.trimEnd();
    const heading = /^(#{1,3}) (.*)$/.exec(line);
    const item = /^\s*- (.*)$/.exec(line);
    if (item) {
      if (!list) { list = el('ul'); nodes.push(list); }
      list.append(el('li', {}, ...inline(item[1])));
      continue;
    }
    list = null;
    if (heading) {
      if (offset && heading[1].length === 1) continue;
      nodes.push(el(`h${Math.min(heading[1].length + offset, 4)}`, {}, ...inline(heading[2])));
    } else if (line) nodes.push(el('p', {}, ...inline(line)));
  }
  return nodes;
}

try {
  const response = await fetch(new URL('../meta/CHANGELOG.md', import.meta.url));
  if (!response.ok) throw new Error(String(response.status));
  target.replaceChildren(...render(await response.text()));
  if (lang() !== 'fi') target.setAttribute('lang', 'fi');
} catch {
  target.replaceChildren(el('p', {}, t('changelog.failed')));
}
