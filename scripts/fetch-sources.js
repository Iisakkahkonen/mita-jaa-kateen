// Downloads every source listed in sources/manifest.json into sources/files/
// and records URL, fetch time, size and SHA-256 in sources/index.json.
//
// Usage:
//   node scripts/fetch-sources.js            fetch sources not yet downloaded
//   node scripts/fetch-sources.js --refresh  re-download everything
//   node scripts/fetch-sources.js <id> ...   fetch only these ids (always re-downloads)
//
// A manifest entry with a "query" object is fetched with POST and that object as
// its JSON body; the query is recorded in the index so the request can be repeated.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './layout.js';

const SOURCES = path.join(ROOT, 'sources');
const FILES = path.join(SOURCES, 'files');
const manifest = JSON.parse(await readFile(path.join(SOURCES, 'manifest.json'), 'utf8'));
const indexPath = path.join(SOURCES, 'index.json');
const index = await readFile(indexPath, 'utf8').then(JSON.parse).catch(() => ({}));

const args = process.argv.slice(2);
const refresh = args.includes('--refresh');
const only = args.filter((a) => !a.startsWith('--'));

const exists = (p) => access(p).then(() => true, () => false);

await mkdir(FILES, { recursive: true });

let failed = 0;
for (const source of manifest.sources) {
  if (only.length && !only.includes(source.id)) continue;
  const file = path.join(FILES, `${source.id}.${source.format}`);
  if (!refresh && !only.length && index[source.id] && (await exists(file))) continue;

  process.stdout.write(`${source.id} ... `);
  try {
    // A source may carry a POST query (e.g. a Statistics Finland PxWeb table selection).
    const headers = { 'User-Agent': 'mita-jaa-kateen source fetcher (+https://github.com/Iisakkahkonen/mita-jaa-kateen)' };
    const init = { redirect: 'follow', headers };
    if (source.query) {
      init.method = 'POST';
      init.body = JSON.stringify(source.query);
      headers['Content-Type'] = 'application/json';
    }
    const response = await fetch(source.url, init);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = Buffer.from(await response.arrayBuffer());
    const type = response.headers.get('content-type') || '';
    if (source.format === 'pdf' && !body.subarray(0, 5).toString().startsWith('%PDF')) {
      throw new Error(`expected a PDF, got ${type}`);
    }
    await writeFile(file, body);
    index[source.id] = {
      url: source.url,
      ...(source.query ? { query: source.query } : {}),
      final_url: response.url,
      file: path.relative(SOURCES, file).replaceAll('\\', '/'),
      fetched_at: new Date().toISOString(),
      bytes: body.length,
      sha256: createHash('sha256').update(body).digest('hex'),
      content_type: type,
    };
    console.log(`ok (${Math.round(body.length / 1024)} KiB)`);
  } catch (error) {
    failed += 1;
    console.log(`FAILED: ${error.message}`);
  }
}

const sorted = Object.fromEntries(Object.entries(index).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(indexPath, `${JSON.stringify(sorted, null, 2)}\n`);
if (failed) {
  console.error(`${failed} source(s) failed`);
  process.exitCode = 1;
}
