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
  (students with study-aid months left get asumislisä, others the general allowance), lapsilisä, and
  perustoimeentulotuki (computed after primary benefits and taxes using VNA 765/2026 municipal housing limits;
  Åland excluded). Ansiosidonnainen is out. The household is the user plus their children; no partner or parent income.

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

- Verified the UI in the browser across desktop (1280×900) and mobile (375×812) for conditional fields, benefit explanations, parameter comparisons, and subpages; fixed every issue found:
  - Closed unclosed `<header>` tags on `site/menetelma.html` and `site/muutokset.html` (and mentioned `VaVM 39/2026` on `menetelma.html`).
  - Added `flex-wrap: wrap` to `.site-header nav` in `site/css/style.css` so mobile viewports have zero horizontal overflow.
  - Fixed Finnish parameter labels in `site/js/ui.js` (`heating.base` → `Muu Suomi`, `ageLimits` `untilAgeByBirthYear` / inclusive `toAge`, `alandMediaFee.amount`, `taxYear` without thousands space) and cleaned English field names out of the `asumistuki` note in `data/2027/benefits.json`.
- Added `tests/sources.test.js`: checks `sources/manifest.json` vs `sources/index.json`, every file in `sources/files/` against its recorded byte length and SHA-256 hash, baseline parameter source citations, and extracted data source hashes. All 59 tests pass.
- Updated `docs/spec.md` (committee-dissent gap-filling rule and current input table), `plans/README.md` (complete plan JSON format documentation), and `sources/README.md`.
- Added client-side, privacy-safe shareable PNG result image (`site/js/share.js`, wired into `site/js/app.js`), showing only neutral alphabetical party totals and zero user inputs; verified in browser with zero console/CSP errors.
- Implemented **perustoimeentulotuki** end-to-end for 2027 baseline and party plans:
  - Fetched and hashed 7 official sources (`he-116-2025`, `stvm-29-2025`, `vna-765-2026`, and 4 Kela toimeentulotuki rule pages).
  - Extracted all 292 mainland municipal housing limits for 2027 via `scripts/extract/toimeentulotuki-housing.js` → `data/2027/toimeentulotuki-housing.json` (1-to-1 verified against `municipalities.json`).
  - Added `toimeentulotuki` baseline parameters to `data/2027/benefits.json` and implemented `toimeentulotuki()` in `engine/benefits.js` + `engine/index.js` (post-tax net income, oldest-first child basic amounts with `children10to17`, municipal housing cap + 30 €/person separate water, 850 €/mo mandatory student loan during study months, liquid assets deduction, Åland exclusion, and automatic offset interaction with primary benefits).
  - Moved Vasemmistoliitto (`toimeentulotuki-perusosa`, `toimeentulotuki-ansiotulovahennys`, `toimeentulotuki-lapsilisa`) and Vihreät (`toimeentulotuki-leikkausten-peruminen`, `toimeentulotuki-lapsilisa`) measures from `outOfScope` into `measures[]` (confirmed SDP and Keskusta have none in their 2027 alternative budgets or VaVM 39/2026 dissents).
  - Updated UI (`site/index.html`, `site/js/app.js`, `site/js/ui.js`, `site/menetelma.html`), docs, `CHANGELOG.md`, tests, and verified in browser.

- Implemented **Liike Nyt** (`plans/liike-nyt.json`) from their official 2027 alternative budget (`tyottomyysturva-suojaosa-500` exact measure + company-level corporate tax/VAT/investment tax & YEL `outOfScope` items). All 5 opposition parliamentary groups (Keskusta, Liike Nyt, SDP, Vasemmistoliitto, Vihreät) are now encoded.
- Implemented **kotitalousvähennys** (household deduction) for 2027 baseline (`HE 113/2026`, `vero-kotitalousvahennys-maara`: 40%, 150 € self-share, 2 100 € max, TVL 127 c § tax credit order) and moved SDP's (`100 €` self-share, `60 %` care work) and Vasemmistoliitto's (`35 %`, `1 600 €` max reversal) measures from `outOfScope` into active `measures[]`.
- Added self-hosted SVG favicon (`site/favicon.svg`), privacy-safe OpenGraph tags across all 4 HTML pages, and two-decimal euro formatting in `site/js/ui.js`.

## Not yet verified / next steps

1. **v2 features (optional before launch)**: pensions (`eläketulo` + eläketulon lisävero + eläkkeensaajan asumistuki), earnings-related unemployment (`ansiosidonnainen`), couples/household mode, or daycare fees.
2. **Party review round & expert check** (spec build steps 9–10 — hold off until the owner requests it).
3. Settled policy decisions (confirmed by owner):
   - Helsinki max-cost estimates in `asumistuki` accepted (~1 € accuracy, marked *Tulkittu*).
   - Vihreät's index-freeze reversal kept as full reversal with the 151 M€ vs 361 M€ gap noted.
   - Mid-year `opintoetuuslaki` (1.8.2027) kept as-is (+30 €/child from Oct 2027, matching 2027 handout amounts).
