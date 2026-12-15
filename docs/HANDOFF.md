# Handoff: state of the work (2026-12-14, after v2 UI/i18n)

Read this first, then `docs/spec.md` (spec and Decisions) and `CHANGELOG.md`.

## What this is

"Mitä jää käteen": a static, privacy-first, offline-capable web calculator showing Finnish voters (in €/year) how each opposition party's 2027 alternative budget compares to 2027 law.
- **Live site**: https://iisakkahkonen.github.io/mita-jaa-kateen/ (GitHub Pages, auto-deployed by `.github/workflows/pages.yml` on every push to `main`: `npm test` → `npm run build` → deploy `_site/`).
- **Test suite**: `npm test` (Node ≥ 22, zero dependencies; currently **116/116 passing** in ~1 s).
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

## v2: UI, accessibility and languages (this session, commits `72e612d` → latest, all pushed & live)

- **Languages**: Finnish `/`, Swedish `/sv/`, English `/en/` for the calculator, methodology (`menetelma` / `sv/metod` / `en/methodology`), privacy (`tietosuoja` / `sv/dataskydd` / `en/privacy`) and changelog (`muutokset` / `sv/andringar` / `en/changelog`). Page map: `PAGES` in `site/js/i18n.js`.
  - **UI strings**: `site/js/i18n/{fi,sv,en}.js` (same keys; tests enforce). `site/index.html` is the Finnish source with `data-i18n`, `data-i18n-rich` (`[text](page:x)` links), `data-i18n-attr`, `data-page`, `data-lang-link` attributes. **`site/sv/index.html` and `site/en/index.html` are generated**: after editing `site/index.html` or a dictionary, run `node scripts/i18n-pages.js` (test fails otherwise; generating `fi` must reproduce `site/index.html` exactly).
  - **In-place switching** on the calculator (`switchLanguage` in `site/js/app.js`) keeps typed inputs, re-renders results, updates `<html lang>` and the URL via `history.replaceState`. Nothing about the language is stored.
  - **Plan & data texts**: `plans/i18n/{sv,en}.json`, `data/2027/i18n/{sv,en}.json`, each entry with `src` = hash of the Finnish text (`scripts/i18n-content.js`). When a Finnish title/note/reason/label changes, `npm test` lists stale entries; fix the translation and run `node scripts/i18n-stamp.js --restamp sv|en` (new entries: plain `node scripts/i18n-stamp.js`). Lists (`notCalculable` etc.) are matched by index.
  - **Never translated**: source excerpts, locators and document titles (marked `lang="fi"` and captioned "quote in the original language"), the CHANGELOG (sv/en pages explain it is kept in Finnish), and the JSON export (Finnish names, identical in all languages).
  - **Swedish municipality names**: new source `vero-kunta-seurakunta-2027-sv` (Swedish Vero decision, `"lang": "sv"` in the manifest); `scripts/extract/municipalities.js` pairs rows by name, unique rate tuple, then a 16-entry `RATE_TIES` table, and writes `nameSv`. Search accepts both names in all languages; sv shows Swedish names, en shows Finnish except Åland (Swedish). Calculation always uses the Finnish name.
  - Party names: own sv/en names (Centern i Finland / Centre Party of Finland, etc.); alphabetical order follows the displayed language (`Intl.Collator`).
- **Design**: neutral ink-on-paper palette (old blue accent dropped as a party-colour risk), system fonts, 17 px base that follows the reader's font size, results summary table linking to each party card, localised number formats (`fi-FI`, `sv-FI`, `en-GB`; true minus sign), share PNG in the page language with wrapping text, print styles.
- **Accessibility (WCAG 2.2 AA)**: skip link, visible focus ring, ≥44 px controls, hints/errors via `aria-describedby`, `aria-invalid` + focus on the first invalid field (opens "Tarkenna" if needed), `role="status"` announcement and focus to the result heading, toggles with `aria-expanded` + `aria-controls` + descriptive `aria-label` (label-in-name), table captions/headers, h2→h3→h4 order, reduced motion (smooth scroll only when allowed), forced colours, global `[hidden] { display: none !important }`. `tests/a11y.test.js` checks palette contrast (light & dark), labels, landmarks, lang; `tests/i18n.test.js` checks dictionaries, generated pages, stale translations, every link/asset, language switch targets, SW precache, and that `engine/` has no formatting/translation code.
- **Service worker**: registered from the site root (`sw-register.js` uses `import.meta.url`), cache `mjk-v2`, precaches all pages in all languages.
- **Verified live** (GitHub Pages, desktop + 375 px mobile, light + dark): calculation, in-place switching fi↔sv↔en with byte-identical JSON export, detail panels, share image, keyboard combobox and error flow, no horizontal overflow. Note: in unattended runs `preview_start` for the "site" config was declined, so checks were done on the live deploy; the browser pane also blocks service workers ("An unknown error occurred when fetching the script" — not a site bug).
- **Behaviour change**: unticking "Muista tiedot" now deletes only the saved copy (form stays); "Unohda tietoni" still clears everything.

### Suggested follow-ups for v2 polish

- Native-speaker review of the Swedish and English texts (UI, plan translations in `plans/i18n/`, methodology/privacy pages). Kela/Vero official terms were used where known; English party names are the parties' own usual English names.
- Optional: screen reader pass with NVDA/VoiceOver on the result page (structure is in place; not tested with a real screen reader in this session).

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
  - **Eligibility across the year** (checked against current Finlex consolidated texts, sources `finlex-*`): input `study` = `none | allYear | untilSpring | fromAutumn` (+ `aidMonths`, null = 9/5/4). `studyPlan()` in `engine/benefits.js` gives student months and aid months. No yleistuki in student months incl. the summer between terms (TTL 2:10 §); no asumistuki while entitled to asumislisä incl. that summer (asumistukilaki 8 §); 7 omavastuu days + 21-week odotusaika (no degree, no työssäoloehto; assumed full) when the spell starts in the year, nothing when unemployed all 12 months (yleistukilaki 12, 14 §); housing type `parents` → 35 % yleistuki / parental income limit (18 §), opintoraha 43,15 / 90,85–204,42 (opintotukilaki 11 §), adultWithParents perusosa; payments < ½ daily not paid (24 §). Older inputs with `studyMonths` still work (≤5 → untilSpring, else allYear). Not modelled: TTL 10 a § work-during-studies exception, shortened odotusaika from earlier work weeks.
  - **Toimeentulotuki is opt-in**: input `toimeentulotuki: true` (checkbox). Without it `evaluate()` keeps the estimate in `detail.toimeentulotuki.estimate` (shown as a note) but counts 0, also in plans.
  - **Monthly calendars**: each benefit returns `calendar` (12 monthly amounts, index 0 = January); `unemploymentCalendar()` places unemployed months (right after spring graduation, right before autumn start, else end of year). `toimeentulotuki` is computed per month (params `toimeentulotukiMonthly`, `toimeentulotukiStudents`), wages while unemployed in those months, other wages evenly, taxes pro rata, loan 850 € in aid months; returns `calendar`, `supportMonths`, `studentNoAidMonths`. Asumistuki still uses the yearly average income.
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

## Pensions (done)

- **Input**: `pension` (€/yr; the form asks €/month), `partialPension` (shown only when pension > 0), `housing.area` and `housing.builtBefore1974` (shown only for a full-pension household without children that pays its own heating or lives in a detached house).
- **Tax** (`engine/income-tax.js`): pension is earned income; `pensionIncomeDeduction` (TVL 100 §: max 11 340 €, 51 % phase-out above the max, 19,6 % above 22 500 €) comes off before the basic deduction in both state and municipal tax; Åland municipal tax uses `alandPensionIncomeDeduction` (11 530 €). `pensionSurtax` 5,85 % above 60 000 € after the deduction, own line, not reduced by credits. Validated against the HE 174/2026 pension tax-rate table (which uses the 2026 max 11 080 €; source `vero-ennakonpidatys-elake-2026`) — every row within table rounding.
- **EAT** (`pensionerHousing` in `engine/benefits.js`): law 571/2007 + VNA 977/2022 (all amounts frozen 2024–2027; `indexFactors.nationalPension` scales them for parties that reverse the freeze). Accepted costs are monthly to the cent (Kela's example), not rounded yearly. Full pension and no children only (`pensionerHousingEligible`); otherwise general housing allowance with pension as income. Checked: SISU example takuueläke 1 015 €/kk, Tampere rent 640 → 437,19 €/kk (SISU 437), Vasemmistoliitto 465,06 (SISU 465); Kela's Aino example → 97,84 with the decree's water 32,40 (Kela's page uses 35,22 in the example only; with 35,22 we get Kela's 100,24).
- **Blocking**: full pension → no yleistuki (`pensionUnemployment`), no opintotuki (`pensionStudy`).
- **Party measures**: Vasemmistoliitto `pension-surtax`, `eat-varallisuus`, `eat-lisaomavastuu`, `eat-ansiotulovahennys` (interpreted as €/month); Vihreät `pension-surtax`, `eat-varallisuus`, `eat-lisaomavastuu` (interpreted: VaVM dissents only).
- **Not modelled**: pension amounts themselves (user enters them; no kansaneläke/takuueläke computation or index rises), spouses, care allowances, front-veteran supplements.

## Layout quick reference

- `engine/`: `index.js`, `income-tax.js`, `benefits.js`, `consumption.js`, `params.js`
- `data/2027/`: `income-tax.json`, `benefits.json`, `consumption.json`, `municipalities.json`, `spending.json`, `toimeentulotuki-housing.json`
- `plans/`: `index.json`, `keskusta.json`, `liike-nyt.json`, `sdp.json`, `vasemmistoliitto.json`, `vihreat.json`
- `scripts/`: `serve.js`, `build.js`, `layout.js`, `fetch-sources.js`, `extract/*.js`, `dev/personas.mjs`, `dev/check-excerpts.mjs`, `i18n-*.js`
- `site/`: `index.html` (fi source), `sv/` and `en/` (generated `index.html` + hand-written prose pages), `menetelma.html`, `muutokset.html`, `tietosuoja.html`, `favicon.svg`, `sw.js`, `css/style.css`, `js/{app,ui,content,i18n,share,changelog,sw-register}.js`, `js/i18n/{fi,sv,en}.js`
- i18n: `plans/i18n/`, `data/2027/i18n/`, `scripts/i18n-pages.js`, `scripts/i18n-content.js`, `scripts/i18n-stamp.js`
- `sources/`: `manifest.json`, `index.json`, `files/` (all stored source PDFs/HTML/JSON)
- `tests/`: `a11y.test.js`, `benefits.test.js`, `consumption.test.js`, `engine.test.js`, `i18n.test.js`, `income-tax.test.js`, `pensions.test.js`, `plans.test.js`, `privacy.test.js`, `sources.test.js`

## Next steps — v2 candidates (ask owner or pick highest impact)

*Remember: do NOT start party review emails or launch steps until the owner asks.*

1. ~~Pensions~~ — **done** (see "Pensions" above).
2. **Earnings-related unemployment (`ansiosidonnainen työttömyysturva`)**:
   - Unlocks Vasemmistoliitto's `porrastus` reversal (`−149 M€`, `HE 13/2024`) and applies the `300 €` / `500 €` suojaosa & child increases for union/kassa members (SDP, Liike Nyt, Vasemmistoliitto, Vihreät).
3. **Couples / two-adult household mode**:
   - Shared `asumistuki`, `toimeentulotuki`, `lapsilisä`, combined disposable income & consumption units, and separate tax calculation per adult.
4. **Other v2 options**:
   - `kotihoidon tuki` (unlocks SDP's `<24 kk` cut & sibling-increase removal `+120 M€` and Vasemmistoliitto's index reversal).
   - VAT pass-through slider (`docs/spec.md` lists as later).
