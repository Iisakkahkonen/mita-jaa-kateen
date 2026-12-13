// Assembles the static site into _site/ for GitHub Pages. No dependencies.
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MOUNTS, ROOT } from './layout.js';

const OUT = path.join(ROOT, '_site');

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

// Web root first, then the mounted folders on top of it.
for (const { prefix, dir } of [...MOUNTS].reverse()) {
  const target = path.join(OUT, prefix);
  await cp(dir, target, {
    recursive: true,
    filter: (src) => !path.basename(src).startsWith('.git') && path.basename(src) !== 'README.md',
  });
}

// Serve files as-is; no Jekyll processing.
await writeFile(path.join(OUT, '.nojekyll'), '');

console.log(`Built site into ${path.relative(ROOT, OUT)}/`);
