// Turns a data/<year>/*.json parameter file into plain values for the engine,
// and applies a plan's overrides on top. Source metadata stays in the files;
// the UI looks it up by parameter key when someone clicks a euro.

export function values(paramFile) {
  return Object.fromEntries(Object.entries(paramFile.params).map(([k, v]) => [k, v.value]));
}

// Deep-merge plain objects; arrays and scalars in `override` replace the base.
export function merge(base, override) {
  if (override === undefined) return base;
  if (Array.isArray(override) || typeof override !== 'object' || override === null) return override;
  const out = { ...base };
  for (const [k, v] of Object.entries(override)) out[k] = merge(base?.[k], v);
  return out;
}
