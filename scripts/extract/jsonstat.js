// Minimal reader for JSON-stat 2.0 datasets (Statistics Finland PxWeb responses).
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from '../layout.js';

export async function readJsonStat(sourceId) {
  const file = path.join(ROOT, 'sources/files', `${sourceId}.json`);
  const data = JSON.parse(await readFile(file, 'utf8'));
  if (data.class !== 'dataset' || !Array.isArray(data.id)) throw new Error(`${sourceId}: not a JSON-stat dataset`);
  return dataset(data);
}

function dataset(data) {
  const dims = data.id.map((id, i) => {
    const category = data.dimension[id].category;
    const index = category.index;
    const order = Array.isArray(index) ? index : Object.keys(index).sort((a, b) => index[a] - index[b]);
    return { id, size: data.size[i], codes: order, label: category.label ?? {} };
  });
  const position = (coords) => {
    let pos = 0;
    for (const dim of dims) {
      const code = coords[dim.id] ?? (dim.size === 1 ? dim.codes[0] : undefined);
      const k = dim.codes.indexOf(code);
      if (k < 0) throw new Error(`no ${dim.id}=${code}`);
      pos = pos * dim.size + k;
    }
    return pos;
  };
  return {
    updated: data.updated,
    dims,
    codes: (id) => dims.find((d) => d.id === id).codes,
    label: (id, code) => dims.find((d) => d.id === id).label[code],
    /** Value at the given coordinates, or null when the cell is empty. */
    get: (coords) => data.value[position(coords)] ?? null,
  };
}
