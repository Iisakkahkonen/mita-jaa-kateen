// Verifies source archive integrity: every manifest entry has a stored file whose size
// and SHA-256 match sources/index.json, and every baseline data file cites known sources.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from '../scripts/layout.js';
import { decodeEntities } from '../scripts/extract/util.js';

const SOURCES = path.join(ROOT, 'sources');
const FILES = path.join(SOURCES, 'files');
const readJson = async (p) => JSON.parse(await readFile(p, 'utf8'));

const manifest = await readJson(path.join(SOURCES, 'manifest.json'));
const index = await readJson(path.join(SOURCES, 'index.json'));
const manifestIds = manifest.sources.map((s) => s.id);
const sourceIds = new Set(manifestIds);

test('sources/manifest.json has unique ids and matches sources/index.json', () => {
  assert.equal(sourceIds.size, manifestIds.length, 'duplicate source id in manifest.json');
  assert.deepEqual(Object.keys(index).sort(), [...manifestIds].sort(), 'index.json keys must match manifest.json ids');
  for (const s of manifest.sources) {
    assert.ok(s.title && s.url && s.format, `${s.id}: missing title, url or format`);
    const entry = index[s.id];
    assert.equal(entry.url, s.url, `${s.id}: url in index.json differs from manifest.json`);
    assert.equal(entry.file, `files/${s.id}.${s.format}`, `${s.id}: unexpected file path in index.json`);
  }
});

test('every stored source file matches the size and SHA-256 in sources/index.json', async () => {
  const onDisk = (await readdir(FILES)).sort();
  const expected = Object.values(index).map((e) => path.basename(e.file)).sort();
  assert.deepEqual(onDisk, expected, 'sources/files/ must contain exactly the files in sources/index.json');

  for (const [id, entry] of Object.entries(index)) {
    const body = await readFile(path.join(SOURCES, entry.file));
    assert.equal(body.length, entry.bytes, `${id}: byte length mismatch`);
    const hash = createHash('sha256').update(body).digest('hex');
    assert.equal(hash, entry.sha256, `${id}: SHA-256 mismatch`);
  }
});

test('every baseline data parameter cites a known source with locator and excerpt', async () => {
  for (const name of ['income-tax.json', 'consumption.json', 'benefits.json']) {
    const data = await readJson(path.join(ROOT, 'data', '2027', name));
    for (const [key, entry] of Object.entries(data.params)) {
      const s = entry.source;
      assert.ok(s && sourceIds.has(s.id), `${name} ${key}: unknown source ${s?.id}`);
      assert.ok(s.locator && s.excerpt, `${name} ${key}: source needs locator and excerpt`);
    }
  }
});

test('extracted data files match the SHA-256 of their stored sources', async () => {
  const municipalities = await readJson(path.join(ROOT, 'data', '2027', 'municipalities.json'));
  assert.ok(sourceIds.has(municipalities.source.id), 'municipalities.json: unknown source');
  assert.equal(municipalities.source.sha256, index[municipalities.source.id].sha256, 'municipalities.json: source hash mismatch');

  const spending = await readJson(path.join(ROOT, 'data', '2027', 'spending.json'));
  for (const [id, meta] of Object.entries(spending.sources)) {
    assert.ok(sourceIds.has(id), `spending.json: unknown source ${id}`);
    assert.equal(meta.sha256, index[id].sha256, `spending.json: ${id} source hash mismatch`);
  }

  const ttHousing = await readJson(path.join(ROOT, 'data', '2027', 'toimeentulotuki-housing.json'));
  assert.ok(sourceIds.has(ttHousing.source.id), 'toimeentulotuki-housing.json: unknown source');
  assert.equal(ttHousing.source.sha256, index[ttHousing.source.id].sha256, 'toimeentulotuki-housing.json: source hash mismatch');
  const mainland = municipalities.municipalities.filter((m) => !m.aland).map((m) => m.name).sort();
  assert.deepEqual(Object.keys(ttHousing.limits).sort(), mainland, 'toimeentulotuki-housing.json must match mainland municipalities 1-to-1');
});

test('Swedish municipality names come from the Swedish version of the same Vero decision', async () => {
  const municipalities = await readJson(path.join(ROOT, 'data', '2027', 'municipalities.json'));
  const sv = municipalities.svSource;
  assert.ok(sv && sourceIds.has(sv.id), 'municipalities.json: unknown Swedish source');
  assert.equal(sv.sha256, index[sv.id].sha256, 'municipalities.json: Swedish source hash mismatch');
  const svNames = municipalities.municipalities.map((m) => m.nameSv ?? m.name);
  assert.equal(new Set(svNames).size, svNames.length, 'Swedish names must be unique');
  const html = await readFile(path.join(SOURCES, index[sv.id].file), 'utf8');
  const rows = JSON.parse(decodeEntities(html.match(/:rows="([^"]*)"/)[1]));
  const inSource = new Set(rows.map((r) => decodeEntities(r.column_0.text).trim()));
  assert.deepEqual([...svNames].sort(), [...inSource].sort(), 'Swedish names must match the Swedish table exactly');
});
