// Which repo folders make up the published site, and where they appear in it.
// Shared by the dev server and the build so both serve exactly the same thing.
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// URL prefix -> repo folder. The site folder is the web root. `only` limits a mount
// to the listed files (the source documents themselves stay in the repo, not the site).
export const MOUNTS = [
  { prefix: '/engine/', dir: path.join(ROOT, 'engine') },
  { prefix: '/plans/', dir: path.join(ROOT, 'plans') },
  { prefix: '/data/', dir: path.join(ROOT, 'data') },
  { prefix: '/sources/', dir: path.join(ROOT, 'sources'), only: ['manifest.json', 'index.json'] },
  { prefix: '/meta/', dir: ROOT, only: ['CHANGELOG.md'] },
  { prefix: '/', dir: path.join(ROOT, 'site') },
];
