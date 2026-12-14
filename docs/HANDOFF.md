# Handoff: state of the work (2026-12-14)

Read this first, then `docs/spec.md` (the spec and its Decisions section) and `CHANGELOG.md`.

## What this is

"Mitä jää käteen": a static, privacy-first site that shows Finnish voters, in euros per year,
what each opposition party's 2027 alternative budget would mean for them compared with 2027 law.
Live at https://iisakkahkonen.github.io/mita-jaa-kateen/ (GitHub Pages, deployed by
`.github/workflows` on every push to `main`: tests → build `_site` → deploy).

## Hard rules (from the owner)

- All calculation runs in the browser. No backend, analytics, cookies, third-party scripts, fonts or CDNs. Works offline.
- Every parameter and every plan measure has a source: `{id, locator, excerpt}`. `id` refers to
  `sources/manifest.json`, the source file is stored in `sources/files/` with a hash.
  **Excerpts are verbatim quotes** (fragments joined with `...`).
- No verdicts, no party colours, parties in alphabetical order. Public changelog (`CHANGELOG.md`, in Finnish).
- **Don't cut scope.** The owner manages the timeline; do it properly the first time.
- Don't weaken TLS checks (data.stat.fi has an expired certificate: don't bypass it).
- The owner wants autonomous work: keep going, commit and push routinely, only ask when truly needed.

## Decisions that shape the model

- The baseline is 2027 law (the government's 2027 budget), and results cover year one only. Government parties show 0 €.
- The canonical document is the party's alternative budget. Gaps are filled from the party's dissent in committee reports:
  VaVM 28/2026 for tax, VaVM 39/2026 for the budget and benefits, or from the party programme. Measures filled this way
  are marked `"confidence": "interpreted"`, with a note explaining the interpretation.
- A measure with only a euro sum and no level goes to `notCalculable`. Company taxes go to `companyLevel`. Things the
  calculator does not model go to `outOfScope`.
- Benefits in scope: yleistuki, yleinen asumistuki, opintoraha with huoltajakorotus, opintotuen asumislisä
  (students with study-aid months left get asumislisä, others the general allowance), and lapsilisä.
  Toimeentulotuki comes later. Ansiosidonnainen is out. The household is the user plus their children; no partner or parent income.

## Layout

- `engine/`: pure calculation.
  - `index.js` (`calculate`, `resolveInput`, `applyMeasures`)
  - `income-tax.js`, `consumption.js`, `benefits.js`, `params.js`
- `data/2027/*.json`: baseline parameters, `{params:{key:{value, unit, source, note}}}`.
- `plans/*.json`: one file per party. `plans/index.json` lists them. Each measure has
  `changes: {module: {paramOverrides}}`, deep-merged over the baseline; arrays replace.
  The modules are incomeTax, consumption and benefits.
- `site/`: HTML/CSS/JS. `js/app.js` holds the form and result screen; `js/ui.js` holds labels and `formatValue`.
- `sources/`: `manifest.json` (urls, hashes) and the stored source files.
- `tests/`: `npm test` (Node ≥ 22, no dependencies). The preview server is `node scripts/serve.js` (port 8080).
- `scripts/dev/check-excerpts.mjs <repo> <txtdir>`: checks that excerpts are verbatim. It needs plain-text extracts of
  the sources (one `<id>.txt` per source; pdftotext or similar). The known "misses" are table excerpts written with `·`
  between cells, which is intended.
- `scripts/dev/personas.mjs`: prints sample people through all plans, as a sanity check.

## Done in this last session (committed with this file)

- `data/2027/benefits.json` and `engine/benefits.js`, wired into `calculate()`:
  - Taxable benefits feed income tax.
  - Benefit lines appear in the `benefits` category.
  - Index-freeze reversal is applied through the `indexFactors` param.
- `tests/benefits.test.js`: 18 tests against Kela's published examples and income limits. All 55 tests pass.
- Benefit measures encoded for SDP (suojaosat), Vasemmistoliitto (index, asumistuki a–h, suojaosa 500, lapsikorotukset,
  opintoraha +50) and Vihreät (index, asumistuki cuts, students, suojaosa, lapsikorotukset). Keskusta's suojaosa stays
  notCalculable because its level is unspecified. The one-off script that generated these lived outside the repo; the JSON is now the source of truth.
- Form fields:
  - Housing type, rent / vastike / interest, unemployed months, study months.
  - Under "Tarkenna": children under 3, wage during unemployment, water and heating, heating region, assets.
- Result screen: a "Kelan etuudet" table with a step-by-step calculation and source for each euro.
- Methodology page and changelog updated.

## Not yet verified / next steps

1. **Check the UI in the browser** after this commit. Things to look at:
   - Field show/hide (`[data-show]`, `data-show-unemployed`, `data-show-heating`).
   - The measure detail "Vuoden 2027 laki / Malli" comparison for benefit params (rendered by `formatValue` with shape filtering).
   - The mobile layout.
2. `docs/spec.md`: write down the gap-filling rule (committee dissents) and the current input list.
3. `plans/README.md`: document the plan JSON format.
4. Consider a test that checks source file hashes against `sources/manifest.json`.
5. Toimeentulotuki (later; the owner said "later unless we're cracked").
6. Open questions for the owner (ask only if needed):
   - Do they accept the Helsinki max-cost estimates (an interpreted measure, explained in the note)?
   - Vihreät's index reversal is budgeted at only 151 M€ vs. Vas 361 M€. We apply the full reversal and note this.
   - Mid-year rules (opintoetuuslaki from 1.8.2027) are handled only where they change amounts (the +30 €/child from October).
