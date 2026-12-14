// Small DOM and formatting helpers. Text always goes in as text nodes, never as HTML.

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === '') continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

const whole = new Intl.NumberFormat('fi-FI', { maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat('fi-FI', { maximumFractionDigits: 2 });

/** Signed euros: "+1 234 €", "−56 €", "0 €". */
export function eur(x) {
  const r = Math.round(x);
  if (r === 0) return '0 €';
  return `${r > 0 ? '+' : '−'}${whole.format(Math.abs(r))} €`;
}

/** Unsigned euros: "1 234 €". */
export function eurPlain(x) {
  return `${whole.format(Math.round(x))} €`;
}

export function pct(fraction) {
  return `${percent.format(fraction * 100)} %`;
}

// Names for parameters and result lines, as shown to people.
export const LABELS = {
  stateTax: 'Valtion tulovero',
  municipalTax: 'Kunnallisvero',
  churchTax: 'Kirkollisvero',
  medicalCare: 'Sairaanhoitomaksu',
  dailyAllowance: 'Päivärahamaksu',
  pension: 'Työeläkemaksu',
  unemployment: 'Työttömyysvakuutusmaksu',
  yleTax: 'Yleisradiovero',
  alandMediaFee: 'Ahvenanmaan mediamaksu',
  capitalTax: 'Pääomatulovero',
  stateScale: 'Valtion tuloveroasteikko',
  incomeAcquisitionDeduction: 'Tulonhankkimisvähennys',
  commutingDeduction: 'Matkakuluvähennys',
  unemploymentFundFeeDeduction: 'Työttömyyskassan jäsenmaksun vähennys',
  unionFeeDeduction: 'Ammattiliiton jäsenmaksun vähennys',
  bikeBenefitTaxFree: 'Työsuhdepolkupyöräedun verovapaus',
  employeePensionRate: 'Palkansaajan työeläkemaksu',
  employeeUnemploymentRate: 'Palkansaajan työttömyysvakuutusmaksu',
  dailyAllowanceContribution: 'Sairausvakuutuksen päivärahamaksu',
  medicalCareContribution: 'Sairausvakuutuksen sairaanhoitomaksu',
  basicDeduction: 'Perusvähennys',
  workIncomeDeduction: 'Työtulovähennys',
  householdDeduction: 'Kotitalousvähennys',
  alandStateRateReduction: 'Ahvenanmaan valtionveron alennus',
  alandBasicDeduction: 'Ahvenanmaan perusvähennys',
  capitalIncomeTax: 'Pääomatulovero',
  ageLimits: 'Ikärajat',
  municipalRate: 'Kunnan tuloveroprosentti',
  churchRate: 'Seurakunnan tuloveroprosentti',
  vatRates: 'Arvonlisäverokannat',
  vatGroupRates: 'Tuoteryhmien arvonlisäverokannat',
  priceChanges: 'Valmisteverojen hintavaikutus',
  fuelExcise: 'Polttoaineen valmistevero',
  fuelPumpPrice: 'Polttoaineen pumppuhinta (jakeluvelvoite)',
  fuel: 'Polttoaine',
  food: 'Ruoka ja alkoholittomat juomat',
  restaurants: 'Ravintolat ja kahvilat',
  accommodation: 'Majoitus',
  medicines: 'Lääkkeet',
  cultureSport: 'Kulttuuri-, liikunta- ja virkistyspalvelut',
  books: 'Kirjat',
  publicTransport: 'Joukkoliikenne',
  taxi: 'Taksi',
  otherPassengerTransport: 'Kotimaan lennot ja laivat',
  repairs: 'Vaatteiden ja kenkien korjaus',
  beer: 'Olut',
  hygieneProducts: 'Kuukautissuojat, inkontinenssisuojat ja vaipat',
  otherGeneral: 'Muut yleisen verokannan ostokset',
  // Benefits: result lines and parameters.
  yleistuki: 'Yleistuki (työttömyys)',
  opintoraha: 'Opintoraha',
  asumislisa: 'Opintotuen asumislisä',
  asumistuki: 'Yleinen asumistuki',
  lapsilisa: 'Lapsilisä',
  toimeentulotuki: 'Perustoimeentulotuki',
  opintotuki: 'Opintotuki',
  indexFactors: 'Indeksitarkistus',
};

/** A list of cited sources: title, publisher, where in the document, and the quoted wording. */
export function sourceList(list, ctx) {
  return el('ul', { class: 'sources' }, ...list.map((s) => {
    const meta = ctx.sources[s.id];
    return el('li', {},
      meta ? el('a', { href: meta.url, rel: 'noopener noreferrer' }, meta.title) : s.id,
      meta?.publisher ? el('span', { class: 'muted' }, ` · ${meta.publisher}`) : null,
      s.locator ? el('div', { class: 'muted small' }, s.locator) : null,
      s.excerpt ? el('blockquote', {}, s.excerpt) : null);
  }));
}

/** Explains one baseline parameter: its value, unit, source and notes. */
export function paramInfo(key, result, ctx) {
  const box = el('div', { class: 'param' }, el('h5', {}, LABELS[key] ?? key));
  if (key === 'municipalRate' || key === 'churchRate') {
    const value = key === 'municipalRate' ? result.municipality.municipalRate : result.person.churchRate;
    box.append(el('p', {}, `${result.municipality.name}: ${pct(value)}`), sourceList([{ ...ctx.municipalities.source, excerpt: '' }], ctx));
    return box;
  }
  const entry = ctx.files.incomeTax.params[key] ?? ctx.files.consumption.params[key] ?? ctx.files.benefits.params[key];
  if (!entry) return box;
  box.append(formatValue(key, entry.value));
  const srcs = [entry.source];
  if (key === 'toimeentulotuki' && ctx.toimeentulotukiHousing?.source) {
    srcs.push({ ...ctx.toimeentulotukiHousing.source, excerpt: '' });
  }
  box.append(sourceList(srcs, ctx));
  if (entry.note) box.append(el('p', { class: 'small' }, entry.note));
  return box;
}

// Names for the fields inside parameter values.
const FIELD_LABELS = {
  from: 'alkaen', to: 'asti', rate: 'prosentti', taxAtFrom: 'vero alarajan kohdalla', max: 'enimmäismäärä',
  perChild: 'lapsikorotus', phaseOut: 'pieneneminen', ageRaises: 'ikäkorotukset', fromAge: 'ikä vähintään',
  toAge: 'ikä alle', amount: 'korotus', longTermUnemployedRaise: 'korotus pitkäaikaistyöttömyyden jälkeen',
  selfShare: 'omavastuu', perKmOwnCar: 'oma auto, €/km', deductible: 'vähennyskelpoinen', multiplier: 'kerroin', careRate: 'hoiva- ja hoitotyö, prosentti',
  threshold: 'tuloraja', upperRate: 'korotettu prosentti', method: 'laskutapa', general: 'yleinen kanta',
  reduced: 'alennettu kanta', petrol: 'bensiini', diesel: 'diesel', surchargeRate: 'lisäprosentti',
  phaseOutRate: 'pienenemisprosentti', taxYear: 'verovuosi',
  untilAgeByBirthYear: 'yläikäraja syntymävuoden mukaan', bornUpTo: 'syntynyt viimeistään', age: 'ikä enintään',
  // Benefits
  nationalPension: 'kansaneläkeindeksiin sidotut määrät, kerroin', housingCosts: 'enimmäisasumismenot, kerroin',
  dailyAmount: 'päiväraha, €', daysPerMonth: 'maksupäiviä kuukaudessa', adjustmentRate: 'palkasta vähennetään tuesta',
  protectedEarnings: 'suojaosa, €/kk', meansTest: 'tarveharkinta (muut tulot)', childIncrease: 'lapsikorotus, €/päivä',
  one: '1 lapsi', two: '2 lasta', threeOrMore: '3 lasta tai enemmän', ageFrom: 'ikä vähintään', ageTo: 'ikä enintään',
  ownShare: 'perusomavastuu', base: 'tuloraja, €/kk', perAdult: 'lisäys aikuista kohden, €', minimum: 'jätetään huomiotta, jos alle €',
  earnedIncomeDeduction: 'ansiotulovähennys palkasta, €/kk', minimumPayment: 'pienin maksettava tuki, €/kk',
  maxCosts: 'enimmäisasumismenot, €/kk', byPersons: 'henkilömäärän mukaan (1, 2, 3, 4)', perExtraPerson: 'jokaista seuraavaa henkilöä kohden',
  capital: 'pääkaupunkiseutu', helsinki: 'Helsinki', cities: 'muut suuret kaupungit', other: 'muut kunnat',
  municipalityGroups: 'kuntaryhmät', water: 'vesinormi', perPerson: 'henkilöä kohden, €/kk', heating: 'lämmitysnormi',
  first: 'ensimmäinen henkilö, €/kk', east: 'Itä-Suomi', north: 'Pohjois-Suomi',
  assetTest: 'varallisuusharkinta', enabled: 'käytössä', thresholdOneAdult: 'varallisuusraja yksin asuvalle, €', cutoff: 'tukea ei saa, kun varallisuus vähintään €',
  owners: 'omistusasunnot', eligible: 'tukeen oikeutettu', interestShare: 'asuntolainan koroista hyväksytään',
  shareMaintenanceCapShare: 'hoitomenot enintään osuus enimmäismenoista', financingCapShare: 'rahoitusmenot enintään osuus enimmäismenoista',
  houseMaintenance: 'omakotitalon hoitomenot', studentsEligible: 'opiskelijat yleisen asumistuen piirissä', aland: 'Ahvenanmaa',
  opintorahaAddition: 'tasokorotus, €/kk', guardianIncrease: 'huoltajakorotus, €/kk',
  guardianPerExtraChild: 'huoltajakorotus jokaisesta seuraavasta lapsesta, €/kk', guardianPerExtraChildFromMonth: 'alkaen kuukaudesta',
  asumislisa: 'asumislisä', incomeLimits: 'vuositulorajat', perSupportMonth: 'tukikuukautta kohden, €', perOtherMonth: 'muuta kuukautta kohden, €',
  tolerance: 'ylitysvara, €', byOrder: 'lapsen järjestyksen mukaan, €/kk', under3Supplement: 'alle 3-vuotiaan korotus, €/kk',
  singleParentSupplement: 'yksinhuoltajakorotus, €/kk', opintoraha: 'opintoraha, €/kk',
  basicAmounts: 'perusosat, €/kk', single: 'yksin asuva', singleParent: 'yksinhuoltaja',
  adultWithParents: 'vanhempansa luona asuva 18 v. täyttänyt',
  child10to17: '10–17-v. lapsi (1., 2., 3.+)', childUnder10: 'alle 10-v. lapsi (1., 2., 3.+)',
  lapsilisaExempt: 'lapsilisä etuoikeutettua tuloa (ei vähennä tukea)',
  waterMaxPerPerson: 'vesimaksun enimmäismäärä henkilöä kohden, €/kk',
  studentLoanPerMonth: 'tulona huomioitava opintolaina opintotukikuukausina, €/kk',
};
// Field names whose meaning depends on the parameter they belong to.
const FIELD_LABELS_IN = {
  ownShare: { rate: 'osuus tulorajan ylittävistä tuloista', perChild: 'lisäys lasta kohden, €' },
  meansTest: { threshold: 'tuloraja, €/kk', rate: 'tulorajan ylittävästä osasta vähennetään' },
  assetTest: { rate: 'rajan ylittävästä varallisuudesta tuloksi vuodessa' },
  asumistuki: { rate: 'korvausaste' },
  asumislisa: { rate: 'osuus vuokrasta', municipalityGroups: 'kuntaryhmät' },
  aland: { rate: 'korvausaste' },
  heating: { base: 'Muu Suomi' },
  unemployment: { toAge: 'ikä enintään' },
  dailyAllowance: { toAge: 'ikä enintään' },
  alandMediaFee: { amount: 'määrä, €' },
  toimeentulotuki: { earnedIncomeDeduction: 'ansiotulovähennys nettopalkasta, €/kk' },
  householdDeduction: { rate: 'tavanomainen kotitalous- ja remonttityö', careRate: 'hoiva- ja hoitotyö', max: 'enimmäismäärä, €/v', selfShare: 'omavastuu, €/v' },
};
const PERCENT_FIELDS = new Set(['rate', 'careRate', 'upperRate', 'general', 'reduced', 'surchargeRate', 'phaseOutRate', 'adjustmentRate', 'interestShare', 'shareMaintenanceCapShare', 'financingCapShare']);
const PERCENT_PARAMS = new Set(['employeePensionRate', 'employeeUnemploymentRate', 'vatGroupRates', 'priceChanges', 'alandStateRateReduction']);
const METHODS = { flat: '30 % / 34 % (pääomatuloveroasteikko)', earnedScale: 'valtion ansiotuloasteikko ja kunnallisvero' };
const num = new Intl.NumberFormat('fi-FI', { maximumFractionDigits: 3 });
const dec2 = new Intl.NumberFormat('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function formatScalar(v, asPercent) {
  if (v === null) return '—';
  if (typeof v === 'boolean') return v ? 'kyllä' : 'ei';
  if (typeof v === 'string') return METHODS[v] ?? v;
  if (asPercent) return pct(v);
  if (typeof v === 'number' && !Number.isInteger(v) && Math.abs(v * 100 - Math.round(v * 100)) < 1e-9) {
    return dec2.format(v);
  }
  return num.format(v);
}

const isPlain = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/**
 * Readable rendering of a parameter value. `shape`, an object such as a plan's change,
 * limits the rendering to the fields it has, at every level.
 */
export function formatValue(param, value, shape) {
  if (param === 'stateScale' && Array.isArray(value)) {
    return el('table', { class: 'scale' },
      el('tr', {}, el('th', {}, 'Tulo alkaen €'), el('th', {}, 'Vero alarajalla €'), el('th', {}, '%')),
      ...value.map((b) => el('tr', {}, el('td', {}, num.format(b.from)), el('td', {}, num.format(b.taxAtFrom)), el('td', {}, pct(b.rate)))));
  }
  if (param === 'phaseOut' && value && !Array.isArray(value)) {
    return el('span', {}, `${num.format(value.from)}–${value.to === null ? '' : `${num.format(value.to)} `}€: ${pct(value.rate)}`);
  }
  if (param === 'ageRaises' && value && !Array.isArray(value)) {
    const ages = value.toAge === null ? `${value.fromAge} v. täyttäneet` : `${value.fromAge}–${value.toAge - 1} v.`;
    return el('span', {}, `${ages}: +${num.format(value.amount)} €`);
  }
  if (param === 'untilAgeByBirthYear' && value && !Array.isArray(value)) {
    const born = value.bornUpTo === null ? 'myöhemmin syntyneet' : `–${value.bornUpTo} syntyneet`;
    return el('span', {}, `${born}: ${value.age} v. asti`);
  }
  const percentParam = PERCENT_PARAMS.has(param);
  if (value === null || typeof value !== 'object') return el('span', {}, formatScalar(value, percentParam));
  if (Array.isArray(value)) {
    if (!value.length) return el('span', {}, 'ei mitään');
    if (value.every((v) => typeof v !== 'object')) return el('span', {}, value.map((v) => formatScalar(v, percentParam)).join('; '));
    return el('ul', { class: 'values' }, ...value.map((item) => el('li', {}, formatValue(param, item))));
  }
  const keys = Object.keys(value).filter((k) => !isPlain(shape) || k in shape);
  if (!keys.length) return el('span', {}, 'ei poikkeuksia');
  return el('ul', { class: 'values' }, ...keys.map((k) => {
    const v = value[k];
    const label = FIELD_LABELS_IN[param]?.[k] ?? FIELD_LABELS[k] ?? LABELS[k] ?? k;
    if (v && typeof v === 'object') return el('li', {}, `${label}: `, formatValue(k, v, isPlain(shape) ? shape[k] : undefined));
    if (k === 'taxYear') return el('li', {}, `${label}: ${v}`);
    return el('li', {}, `${label}: ${formatScalar(v, percentParam || PERCENT_FIELDS.has(k))}`);
  }));
}
