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

Two paths: a quick path (income, municipality, drives or not) that gives a rough answer in under a minute, and a detailed path that sharpens it. Every field in the detailed path has a default.

| Input | Detail | Default if skipped |
| --- | --- | --- |
| Earned income | Gross €/yr from work | Required (quick path) |
| Municipality | Sets municipal tax rate; church member yes/no | Required (quick path) |
| Life situation | Employed, unemployed, student, retired, entrepreneur | Employed |
| Benefits | Which ones and €/month, with the rules for how earned income reduces them | None |
| Job benefits (luontoisedut) | Phone, car, lunch, bike benefit etc., taxed as income | None |
| Driving | Km/yr, fuel type (petrol, diesel, EV, hybrid), drives in a congestion-charge zone | None, or average km if "drives" is ticked |
| Groceries | €/month | Household survey average for the income level |
| Alko | €/month | Survey average |
| Eating out and services | €/month (restaurants, haircuts, repairs) | Survey average |
| Other categories | Only where some plan changes a tax on them (e.g. sugary products) | Survey average |
| Capital income | Dividends, interest, rent, €/yr | None |

| Children | Number of children under 17, single parent yes/no (for lapsilisä only) | None |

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

Each plan is one readable file, e.g. `plans/sdp-alt-budget.yaml`, listing only what differs from the baseline.

- **Per parameter:** the value, source URL, page number, a short excerpt of the wording, and a confidence label: *exact*, *interpreted* or *not calculable*.
- **One canonical document per party**, named on the site. Where a party's alternative budget and its election programme disagree, pick one rule and apply it to every party.
- **Vague measures** (a € total with no rate or target) go in a visible "In the plan, not calculable" list with the € figure. Never guessed.
- **Measures aimed at companies** (corporate tax, bank or digital taxes) are left out of the personal result and listed separately, since who ends up paying them is disputed.
- **Government parties** are encoded from the government budget plus their own programmes, held to the same rules.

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
- **Mobile first,** Finnish first; Swedish and English later.
- **Shareable without data:** a share image shows only the euro figures, never the inputs.

## Scope: v1 vs later

v1 covers one adult with ordinary finances, done well. Everything else waits.

|  | v1 | Later |
| --- | --- | --- |
| Household | Single adult, plus children for lapsilisä | Partner, household income, daycare fees |
| Income | Earned income, simple capital income | Entrepreneurs (YEL), pensions in detail, rental income rules |
| Benefits | Asumistuki, opintotuki with asumislisä, basic unemployment benefit, lapsilisä, with tapering | Toimeentulotuki (sooner if time allows), earnings-related unemployment benefit, full benefit set |
| Consumption | VAT on a few big categories, fuel, alcohol | More excise categories, pass-through slider |
| Plans | Government plus every parliamentary party with a published plan | Multi-year view across the term |
| Distribution | Website | Embeddable widget for media, Swedish and English |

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
- **Canonical document per party:** the alternative budget. The election programme only fills in measures the budget does not cover, and those are marked *interpreted*. Government parties: the government budget, with the same rule.
- **v1 benefits:** yleinen asumistuki, opintotuki with opintotuen asumislisä (paid while the student has study-aid months left; after that, general housing allowance applies), Kela's basic unemployment benefit (peruspäiväraha / työmarkkinatuki) and lapsilisä. Toimeentulotuki is next if time allows. Earnings-related unemployment benefit is out of v1.
- **Children in v1:** only what lapsilisä needs (number of children, single-parent supplement). Where a result is not exact because it would depend on household income, the result says so.
- **Congestion charges and other city-level measures:** not in v1.
- **Name and hosting:** *Mitä jää käteen*, hosted on GitHub Pages from [github.com/Iisakkahkonen/mita-jaa-kateen](https://github.com/Iisakkahkonen/mita-jaa-kateen). Custom domain later, maybe.
- **Timeline:** no scope cuts for time; v1 is built as specified.
