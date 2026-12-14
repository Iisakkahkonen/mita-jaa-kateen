# Handoff: state of the work (2026-12-14)

Read this first, then `docs/spec.md` (spec and Decisions) and `CHANGELOG.md`.

## What this is

"Mitä jää käteen": a static, privacy-first, offline-capable web calculator showing Finnish voters (in €/year) how each opposition party's 2027 alternative budget compares to 2027 law.
- **Live site**: https://iisakkahkonen.github.io/mita-jaa-kateen/ (GitHub Pages, auto-deployed by `.github/workflows/pages.yml` on every push to `main`: `npm test` → `npm run build` → deploy `_site/`).
- **Test suite**: `npm test` (Node ≥ 22, zero dependencies; currently **69/69 passing** in ~0.5 s).
- **Local preview**: `node scripts/serve.js` (default port 8080; use `$env:PORT=8081; node scripts/serve.js` if 8080 is busy).

## Hard rules (from the owner)

- **100% client-side calculation.** No backend, analytics, cookies, third-party scripts, fonts, or CDNs. Works offline (`tests/privacy.test.js` guards this).
- **Traceable verbatim sources.** Every baseline parameter (`data/2027/*.json`) and plan measure (`plans/*.json`) cites `{id, locator, excerpt}` referencing `sources/manifest.json`, with the file saved in `sources/files/` and SHA-256 + byte size verified by `tests/sources.test.js`. **Excerpts are verbatim quotes** (`...` between omitted fragments, `·` between table cells).
- **Neutral presentation.** No verdicts, no party colours, alphabetical party order, public Finnish `CHANGELOG.md`.
- **Don't cut scope.** Do things properly the first time. Don't weaken TLS checks (`data.stat.fi` has an expired cert — don't bypass it).
- **Autonomous work.** Keep going, commit and push routinely, ping the owner only for decisions/context/access you cannot resolve yourself.
- **Hold off on launching & party review emails** until the owner explicitly asks; there is time to build v2 features first.

## Settled owner decisions

- **Baseline**: 2027 law (the government's 2027 budget). Year-one static model; government parties show `0 €`.
- **Canonical party source**: each party's 2027 alternative budget. Gaps are filled from the party's committee dissent (`VaVM 28/2026` for tax, `VaVM 39/2026` for budget/benefits) or party programme, marked `"confidence": "interpreted"` with an explanatory `note`.
- **Uncounted items**: vague € totals without rates/levels → `notCalculable`; corporate/entity taxes → `companyLevel`; unmodelled personal items → `outOfScope`.
- **Helsinki `asumistuki` max-cost estimates** (Vasemmistoliitto & Vihreät): accepted as-is (~1 € accuracy from scaling 2014 statutory amounts, marked *Tulkittu* with explanation).
- **Vihreät index-freeze reversal (`151 M€` vs Vasemmistoliitto's `361 M€`)**: keep applying the full reversal and keep the note explaining the budget gap.
- **Mid-year `opintoetuuslaki` (1.8.2027, `HE 177/2026`)**: keep as-is — only modelled where it changes 2027 euro amounts (`+30 €/kk` per extra child from Oct 2027).

## Current state (v1 complete, audited, and live)

All 5 parliamentary opposition groups are encoded and audited against their primary 2027 PDFs + committee dissents:
- `plans/keskusta.json` — **Suomen Keskusta** (1 active measure: `commuting`; 4 `notCalculable`, 3 `companyLevel`, 1 `outOfScope`). Full 16-page PDF + `VaVM 28/2026` audited: their budget genuinely leaves personal income tax brackets, VAT, fuel excise, and Kela benefit rates untouched.
- `plans/liike-nyt.json` — **Liike Nyt** (1 active measure: `tyottomyysturva-suojaosa-500`; 5 `companyLevel`, 1 `outOfScope`). Encoded from their official 13-page 2027 alternative budget PDF.
- `plans/sdp.json` — **Suomen Sosialidemokraattinen Puolue** (7 active measures: `state-scale`, `union-fees`, `work-income-deduction-raises`, `commuting`, `tyottomyysturva-suojaosa`, `asumistuki-suojaosa`, `household-deduction`; 5 `notCalculable`, 3 `companyLevel`, 6 `outOfScope`). Audited against `sdp-vaihtoehtobudjetti-2027.pdf`, `VaVM 28/2026`, `VaVM 39/2026`, and `sdp-laskelmia-2027.pdf`.
- `plans/vasemmistoliitto.json` — **Vasemmistoliitto** (29 active measures across income tax, VAT, fuel/beer excise, all Kela benefits including `perustoimeentulotuki`, and `kotitalousvähennys`; 2 `notCalculable`, 2 `companyLevel`, 5 `outOfScope`). Cross-checked against Parliament's SISU examples (`Taulukko 5.2.1` & `5.2.2`) — matches to the euro.
- `plans/vihreat.json` — **Vihreä liitto** (18 active measures across income tax, VAT, fuel excise, all Kela benefits including `perustoimeentulotuki`, and `kotitalousvähennys`; 11 `notCalculable`, 4 `companyLevel`, 6 `outOfScope`). Full 27-page PDF audited.

### Modules & data in scope

- **Income & capital tax** (`engine/income-tax.js`, `data/2027/income-tax.json`, `data/2027/municipalities.json`): state progressive scale (verified continuous to the cent across baseline + all 3 party scales), municipal & church taxes (all 308 municipalities), Åland special rules, health/pension/unemployment contributions with age limits, Yle tax / Åland media fee, commuting/union/fund/work-income/basic deductions, bicycle benefit, simple capital income tax (`flat` or `earnedScale`), and **`kotitalousvähennys`** (`HE 113/2026`: 40%, 150 € self-share, 2 100 € max, TVL 127 c § credit order).
- **Consumption** (`engine/consumption.js`, `data/2027/consumption.json`, `data/2027/spending.json`): VAT by product group, fuel excise & distribution obligation, beer excise, Statistics Finland 2022 spending defaults adjusted to current prices.
- **Benefits** (`engine/benefits.js`, `data/2027/benefits.json`, `data/2027/toimeentulotuki-housing.json`):
  - `yleistuki` (means test, wage adjustment, protected earnings, child increases, age 18–64)
  - `opintotuki` (`opintoraha`, guardian increase + Oct 2027 extra-child supplement, `asumislisä`, annual income limits)
  - `asumistuki` (municipality groups, own-share formula, water/heating norms, asset test, owner-occupier rules, student eligibility, Åland rules)
  - `lapsilisa` (order, under-3, single-parent)
  - **`perustoimeentulotuki`** (post-tax net income, 2027 basic amounts with oldest-first child age split `children10to17`, all 292 mainland municipal housing ceilings extracted from `VNA 765/2026` via `scripts/extract/toimeentulotuki-housing.js`, +30 €/person separate water, 850 €/mo student loan during study months, liquid assets deduction, Åland excluded, automatic euro-for-euro offset with primary benefits).
- **UI & UX** (`site/`):
  - Searchable, keyboard-accessible `kotikunta` combobox (replaces 308-item `<select>`).
  - Client-side privacy-safe PNG share image (`site/js/share.js`, 6 neutral alphabetical rows, zero user inputs).
  - Local testing JSON export (`Vie laskelma testausta varten (JSON)` with Copy + Download, clearly marked as containing inputs).
  - Self-hosted SVG favicon (`site/favicon.svg`), privacy-safe OpenGraph meta tags, offline service worker (`site/sw.js`), two-decimal cent formatting (`site/js/ui.js`).

### Completed in the last session (commits `33159cb` → `27f9424`, all pushed & live)

1. `33159cb` — Browser-verified desktop/mobile UI, fixed HTML/CSS/label bugs, added `tests/sources.test.js` (SHA-256 + byte verification), updated docs, added Canvas PNG share image.
2. `4b7edfa` — Implemented `perustoimeentulotuki` end-to-end (7 new official sources, VNA 765/2026 extractor for 292 mainland municipalities, engine + Vasemmistoliitto & Vihreät measures + UI + 8 new tests + browser verification).
3. `ad77b2b` — Added **Liike Nyt** (`plans/liike-nyt.json`), implemented **`kotitalousvähennys`** (`HE 113/2026` baseline + SDP & Vasemmistoliitto measures), added `favicon.svg`, OpenGraph tags, and two-decimal euro formatting.
4. `e7f635b` — Replaced the 308-option `kotikunta` `<select>` with a searchable combobox and added local JSON export for testing.
5. `27f9424` — Full audit of all 5 party plans against primary PDFs & 17-scenario engine stress test (0 invariant errors): caught and added Vihreät's missing `kotitalousvähennys` reversal (`+77 M€`) plus 8 missing uncounted items, added missing SDP uncounted items & fixed Kela-reimbursement wording, and corrected `he-73-2023` / `he-74-2023` page locators across plans.

## Layout quick reference

- `engine/`: `index.js`, `income-tax.js`, `benefits.js`, `consumption.js`, `params.js`
- `data/2027/`: `income-tax.json`, `benefits.json`, `consumption.json`, `municipalities.json`, `spending.json`, `toimeentulotuki-housing.json`
- `plans/`: `index.json`, `keskusta.json`, `liike-nyt.json`, `sdp.json`, `vasemmistoliitto.json`, `vihreat.json`
- `scripts/`: `serve.js`, `build.js`, `layout.js`, `fetch-sources.js`, `extract/*.js`, `dev/personas.mjs`, `dev/check-excerpts.mjs`
- `site/`: `index.html`, `menetelma.html`, `muutokset.html`, `tietosuoja.html`, `favicon.svg`, `sw.js`, `css/style.css`, `js/{app,ui,share,changelog,sw-register}.js`
- `sources/`: `manifest.json`, `index.json`, `files/` (all stored source PDFs/HTML/JSON)
- `tests/`: `benefits.test.js`, `consumption.test.js`, `engine.test.js`, `income-tax.test.js`, `plans.test.js`, `privacy.test.js`, `sources.test.js`

## Next steps — v2 candidates (ask owner or pick highest impact)

*Remember: do NOT start party review emails or launch steps until the owner asks.*

1. **Pensions (`eläketulo`)**:
   - Pension income tax (`eläketulovähennys`, `eläketulon lisävero` — unlocks Vasemmistoliitto & Vihreät surtax threshold `60 000 € → 47 000 €`) + `eläkkeensaajan asumistuki` (unlocks Vasemmistoliitto's `300 €` earned-income deduction, asset-test reversal, and index-freeze reversal for pensioners).
2. **Earnings-related unemployment (`ansiosidonnainen työttömyysturva`)**:
   - Unlocks Vasemmistoliitto's `porrastus` reversal (`−149 M€`, `HE 13/2024`) and applies the `300 €` / `500 €` suojaosa & child increases for union/kassa members (SDP, Liike Nyt, Vasemmistoliitto, Vihreät).
3. **Couples / two-adult household mode**:
   - Shared `asumistuki`, `toimeentulotuki`, `lapsilisä`, combined disposable income & consumption units, and separate tax calculation per adult.
4. **Other v2 options**:
   - `kotihoidon tuki` (unlocks SDP's `<24 kk` cut & sibling-increase removal `+120 M€` and Vasemmistoliitto's index reversal).
   - Swedish & English UI (`docs/spec.md` lists them as later).
   - VAT pass-through slider (`docs/spec.md` lists as later).
