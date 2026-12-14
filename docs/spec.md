# Party plan cost calculator — spec

@Iisak Kähkönen

## Goal and principles

A free website where anyone enters a few facts about their life and sees, in euros per year, what current law and each party's plan would mean for them.

- **Honest.** Same rules and assumptions for every party. Anything uncertain is labeled, never guessed.
- **Simple.** Usable in two minutes by someone who has never read a budget. A sensible default for everything a person wouldn't know.
- **See-through.** Every euro in a result traces back to a rule and a source page.
- **Net, not cherry-picked.** Tax rises and tax cuts in the same plan are always shown together.

## Hard rules: privacy and open source

These two are non-negotiable. Everything else in this spec is a default, open to change.

**Privacy**

- All calculation runs in the browser. No backend, no database, no accounts.
- No analytics, no cookies, no third-party scripts, fonts or CDNs. Everything is self-hosted as a static site.
- Inputs never leave the device. At most, an opt-in save to the browser's own storage with a clear "forget me" button.
- The site works offline once loaded, which also shows nothing is sent anywhere.
- The site says it in plain words: "Nothing you type leaves your browser. Check the code."

**Open source**

- One public repo: code, calculation rules, party parameters, data fetch scripts and test cases.
- Open licences, e.g. MIT for code and CC BY for data and party encodings.
- Every party parameter lives in a readable file with its source link and page number.
- Every change to an encoding is logged publicly, and the log is visible on the site.

## User inputs

Two paths: a quick path on the main form and an optional "Tarkenna" section that sharpens the estimate. Every field in the detailed path has a sensible default.

| Input | Path | Detail | Default if skipped |
| --- | --- | --- | --- |
| Earned income (`wage`) | Quick | Gross €/yr from work, including taxable job benefits (phone, car, lunch) | Required |
| Municipality | Quick | Sets municipal tax rate and housing-allowance municipality group | Required |
| Church membership | Quick | None, Evangelical Lutheran, or Orthodox | None |
| Housing | Quick | Housing type (rent, right-of-occupancy, owner apartment, owner house, other) plus rent/vastike and mortgage interest as applicable | Rent, 0 €/month |
| Unemployed months | Quick | Months on Kela's yleistuki in 2027 (0–12) | 0 |
| Study months | Quick | Higher-education study-aid months in 2027 (0–12; 0 if months are used up, which switches to general housing allowance) | 0 |
| Drives petrol/diesel/hybrid car | Quick | Yes / No | No |
| Birth year | Tarkenna | Age raises on work income deduction and contribution age limits | Working-age adult |
| Children | Tarkenna | Minor children, children under 3 in 2027, children 10–17 in 2027, single parent yes/no | 0, not single parent |
| Commuting | Tarkenna | Own-car commute km/yr | 0 |
| Union & fund fees | Tarkenna | Trade union fee €/yr, unemployment fund fee €/yr | 0 |
| Wage while unemployed | Tarkenna | Part of gross wage earned during unemployed months | Full wage if 12 months, else 0 |
| Bicycle benefit | Tarkenna | Employer bicycle benefit €/yr | 0 |
| Long-term unemployed starting work | Tarkenna | Starting work in 2027 after ≥12 months unemployed | No |
| Capital income | Tarkenna | Interest, rent, capital gains after deductions, €/yr (simple flat/scale model) | 0 |
| Household deduction work | Tarkenna | Labour share (€/yr, incl. VAT) of ordinary household/renovation work and care/nursing work bought from a company | 0 |
| Separate water & heating | Tarkenna | Separate water fee, separate heating + heating region (rest of Finland / East / North) | Included in rent/vastike |
| Assets | Tarkenna | Deposits and investments, € total (for housing allowance asset test and toimeentulotuki) | 0 |
| Car fuel | Tarkenna | Petrol, diesel, or petrol hybrid; litres/month | Household survey average for car-owning households |
| Spending by group | Tarkenna | €/month for each VAT/excise-affected product group | Household survey average by disposable income and consumption units |

Other household features (partner, daycare fees, household income) are later, not v1.

## Calculation model

Each plan is computed as a set of changes to the same baseline (current law for the comparison year), and the result is the change in the person's net euros per year, by category.

1. **Earned income tax.** State progressive scale, municipal tax, church tax, YLE tax, health insurance contributions, employee pension and unemployment contributions, main deductions (earned income deduction, work income deduction, commuting).
2. **Job benefits.** Taxable values of luontoisedut added to taxable income.
3. **Benefits.** The v1 list (see Decisions), including how earned income tapers each one. Anything not modeled is named on the result screen.
4. **VAT.** Spending per category × the VAT rate for that category under each plan. Assumes full pass-through to prices, stated openly (a pass-through slider is a later option).
5. **Excise taxes.** Fuel (km × average consumption × tax per litre), alcohol, sugar, others only where a plan changes them.
6. **Car-related charges.** Vehicle tax, and a congestion charge only where a plan specifies one concretely.
7. **Capital income tax.** Simple version in v1.

The model is static: no behaviour change and no growth or employment effects that parties claim. The site says so.

The baseline is 2027 law (see Decisions).

Validation: baseline results are tested against Vero.fi's tax calculator and Kela's benefit calculators on a fixed set of test people, and the tests live in the repo.

## Encoding party plans

Each plan is one readable JSON file in `plans/` (e.g. `plans/sdp.json`, listed in `plans/index.json`), listing only what differs from the baseline. See [plans/README.md](../plans/README.md) for the exact format.

- **Per measure:** parameter overrides (`changes`), source citations (`{id, locator, excerpt}` referencing `sources/manifest.json` with verbatim quotes), and a confidence label: *exact* or *interpreted* (with a required `note` explaining any interpretation).
- **One canonical document per party**, named on the site. Where a party's alternative budget leaves a rate or level open, the same gap-filling rule applies to every party (see Decisions).
- **Vague measures** (a € total with no rate or target) go in `notCalculable` with the € figure. Never guessed.
- **Measures aimed at companies** (corporate tax, bank or digital taxes) go in `companyLevel` and are left out of the personal result, since who ends up paying them is disputed.
- **Measures outside the calculator** (service fees, household deduction, forest tax, etc.) go in `outOfScope` with the reason.
- **Government parties** are represented by the 2027 baseline (0 € change), held to the same rules.

## Data sources

Everything the fetch agents should collect, saved into `/sources` with URL and fetch date so every number can be traced.

| Data | Where | Used for |
| --- | --- | --- |
| Party alternative budgets | Party websites, [eduskunta.fi](https://www.eduskunta.fi) | Plan parameters |
| Party economic and election programmes | Party websites | Plan parameters |
| Government budget proposal and tax changes | [budjetti.vm.fi](https://budjetti.vm.fi), [vm.fi](https://vm.fi) | Baseline |
| Tax scales, municipal and church tax rates, YLE tax, contribution rates | [vero.fi](https://www.vero.fi) | Income tax module |
| Fuel, alcohol and other excise rates | [vero.fi](https://www.vero.fi) | Excise module |
| Benefit rules and calculators | [kela.fi](https://www.kela.fi) | Benefits module, validation |
| Household spending by income group (kulutustutkimus) | [stat.fi](https://stat.fi) | Spending defaults |
| Average car fuel consumption and km driven | [traficom.fi](https://www.traficom.fi), [stat.fi](https://stat.fi) | Fuel defaults |
| SISU microsimulation model | [stat.fi](https://stat.fi) | Cross-checking the baseline (check what is publicly available) |

## Output and UX

The result screen shows one number per plan: "€X per year compared with current law", in a fixed neutral order (e.g. alphabetical), never sorted by who gives you the most.

- **Breakdown per plan:** income tax, benefits, VAT, fuel and excise, other.
- **Click any euro** to see the rule, the parameter, and the source page it came from.
- **"Not counted" box per plan:** vague measures, company-level taxes, service and healthcare changes.
- **No verdicts:** no "best party for you", no party logos or colours.
- **Mobile first,** in Finnish, Swedish and English (Finnish is the source language; see Decisions).
- **Shareable without data:** a share image shows only the euro figures, never the inputs.

## Scope: v1 vs later

v1 covers one adult with ordinary finances, done well. Everything else waits.

|  | v1 | Later |
| --- | --- | --- |
| Household | Single adult, plus children for lapsilisä | Partner, household income, daycare fees |
| Income | Earned income, simple capital income | Entrepreneurs (YEL), pensions in detail, rental income rules |
| Benefits | Asumistuki, opintotuki with asumislisä, basic unemployment benefit, lapsilisä, perustoimeentulotuki, with tapering and interactions | Earnings-related unemployment benefit, full benefit set |
| Consumption | VAT on a few big categories, fuel, alcohol | More excise categories, pass-through slider |
| Plans | Government plus every parliamentary party with a published plan | Multi-year view across the term |
| Distribution | Website in Finnish, Swedish and English | Embeddable widget for media |

## Build order

Smallest working thing first: one person, one plan, one number, end to end. Then widen.

1. Repo, licences, privacy statement and a static site skeleton.
2. Fetch agents collect every source document and tax table into `/sources`.
3. Baseline income tax engine, tested against Vero.fi's calculator on a set of test people.
4. VAT and fuel modules with spending defaults.
5. Encode one plan end to end with source links, and show its result.
6. Result screen with breakdown and "click any euro".
7. Encode the remaining plans.
8. Small benefits module, tested hard against Kela's calculators.
9. Party review round, then fixes.
10. Launch.

## Credibility and launch

The tool is only useful if people across the spectrum trust it, so credibility work counts as part of the build, not as marketing.

- **Methodology page:** baseline year, static model, full VAT pass-through, what is excluded and why.
- **Party review:** send each party's office its encoding and ask for corrections. Publish what came back, including no reply.
- **Expert check:** ask an independent tax economist to review the baseline engine.
- **Who built it:** your name, no party affiliation, no party funding, stated on the site.
- **Corrections in public:** issues in the repo, every fix in the changelog.
- **Reach:** data desks at news outlets, r/Suomi and similar, well before advance voting starts.

## Decisions

Settled questions, kept here so the reasoning stays visible.

- **Baseline:** 2027 law, i.e. the government's 2027 budget as passed. The opposition's alternative budgets are written against it, so every plan is encoded as changes to the same baseline. Results show year one only; a multi-year view is later.
- **Canonical document and gap-filling rule:** the canonical document per opposition party is its 2027 alternative budget. When the alternative budget states a measure or euro total without specifying the exact tax rate or benefit level, the gap is filled from the party's formal dissent (*vastalause*) in the Finance Committee report — VaVM 28/2026 for income tax laws and VaVM 39/2026 for the budget and benefits — or, failing that, from the party's programme. Measures filled this way are marked *interpreted* with a note explaining the interpretation. If none of those specifies a concrete level, the measure stays in `notCalculable`. Government parties are represented by the 2027 budget baseline (0 €).
- **v1 benefits:** yleinen asumistuki, opintoraha (with huoltajakorotus) and opintotuen asumislisä (paid while the student has study-aid months left; after that, general housing allowance applies), Kela's yleistuki (which replaces peruspäiväraha and työmarkkinatuki in 2027), and lapsilisä. Toimeentulotuki is next if time allows. Earnings-related unemployment benefit is out of v1.
- **Children in v1:** minor children (number of children, children under 3, single-parent status) are included for work income deduction, lapsilisä, housing-allowance household size, yleistuki child increases, and student guardian increase. The household is the user plus their children; partner, roommates, and parent income are not modeled, and the result states this openly.
- **Congestion charges and other city-level measures:** not in v1.
- **Name and hosting:** *Mitä jää käteen*, hosted on GitHub Pages from [github.com/Iisakkahkonen/mita-jaa-kateen](https://github.com/Iisakkahkonen/mita-jaa-kateen). Custom domain later, maybe.
- **Timeline:** no scope cuts for time; v1 is built as specified.
- **Languages (v2):** the site is in Finnish, Swedish and English, at `/`, `/sv/` and `/en/`. Finnish is the source of truth: the plan and data files stay in Finnish, and translations live beside them (`plans/i18n/`, `data/2027/i18n/`), each stamped with a hash of the Finnish text so a stale translation fails the tests. Quotes from sources are never translated and are shown in the original language. The changelog is kept in Finnish. The calculation is identical in every language. Party names use each party's own Swedish and English names, and parties are sorted alphabetically in the language shown.
- **Colours (v2):** a neutral ink-on-paper palette; the earlier blue accent was dropped because blue reads as a party colour. Results never use colour to suggest good or bad.
