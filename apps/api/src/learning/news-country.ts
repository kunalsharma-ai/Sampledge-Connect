import { learnNorm } from '@sampledge/contracts';

/**
 * Which countries a story is about (docs/learning-hub.md → News → Countries): told by the names the
 * publisher filed it under and by those in its headline. Where a publisher sits says nothing about
 * that. No network and no machine learning: a list of names.
 */
const CODES = (() => {
  const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
  const out = new Map<string, string>();
  for (let a = 65; a < 91; a++)
    for (let b = 65; b < 91; b++) {
      const code = String.fromCharCode(a, b);
      // "DD" also answers with Germany: a code that was given up is not a country's code today.
      const now = new Intl.Locale(`und-${code}`).region === code;
      const n = !now || /^(EU|EZ|UN|XA|XB|QO|ZZ)$/.test(code) ? undefined : names.of(code);
      if (n && !out.has(learnNorm(n))) out.set(learnNorm(n), code);
    }
  return out;
})();
export const isCountryName = (label: string) => CODES.has(learnNorm(label));

/** Names people use, and what the people of a country are called in English. */
const MORE: Record<string, string> = {
  IN: 'indian|indians|bharat|new delhi|mumbai|kolkata|chennai|bengaluru|hyderabad', PK: 'pakistani|pakistanis', BD: 'bangladeshi|bangladeshis', NP: 'nepali|nepalese', LK: 'sri lankan|sri lankans',
  US: 'usa|u s|us|united states|america|white house|washington dc|us president|donald trump|california|texas|florida|new york', GB: 'uk|u k|britain|british|england|english channel|scotland|scottish|wales|welsh|northern ireland|london',
  CA: 'canadian|canadians|ontario|quebec|toronto', AU: 'australian|australians|sydney|melbourne', NZ: 'new zealander|new zealanders|aotearoa', IE: 'irish',
  CN: 'chinese|beijing|xinjiang', TW: 'taiwanese', HK: 'hong kong|hongkong', JP: 'japanese|tokyo', KR: 'rok|south korea|south korean|south koreans|seoul', KP: 'north korea|north korean|north koreans',
  RU: 'russian|russians|kremlin|moscow', UA: 'ukrainian|ukrainians|kyiv', BY: 'belarusian|belarusians', KZ: 'kazakh|kazakhstani', KG: 'kyrgyz', UZ: 'uzbek', TJ: 'tajik', GE: 'tbilisi', AM: 'armenian|armenians', AZ: 'azerbaijani',
  FR: 'french|paris', DE: 'german|germans|berlin', IT: 'italian|italians', ES: 'spanish|spaniards|catalonia', PT: 'portuguese', NL: 'dutch|netherlands', BE: 'belgian', CH: 'swiss', AT: 'austrian', PL: 'polish', HU: 'hungarian|hungarians',
  CZ: 'czech republic|czech', SK: 'slovak', RO: 'romanian|romanians', BG: 'bulgarian|bulgarians', RS: 'serbian|serbians', BA: 'bosnia|bosnian', HR: 'croatian', SI: 'slovenian', GR: 'greek|greeks|athens', TR: 'turkish|turkiye|istanbul', MK: 'north macedonia|macedonian', AL: 'albanian|albanians',
  SE: 'swedish', NO: 'norwegian', DK: 'danish', FI: 'finnish', IS: 'icelandic',
  IL: 'israeli|israelis', PS: 'palestine|palestinian|palestinians|gaza|west bank', LB: 'lebanese', SY: 'syrian|syrians', IQ: 'iraqi|iraqis', IR: 'iranian|iranians|tehran', SA: 'saudi|saudis', AE: 'uae|emirati|dubai|abu dhabi', YE: 'yemeni|yemenis', QA: 'qatari', KW: 'kuwaiti', AF: 'afghan|afghans|taliban',
  EG: 'egyptian|egyptians|cairo', SD: 'sudanese', SS: 'south sudan|south sudanese', ET: 'ethiopian|ethiopians', ER: 'eritrean', SO: 'somali|somalis', KE: 'kenyan|kenyans|nairobi', UG: 'ugandan|ugandans', TZ: 'tanzanian|tanzanians', RW: 'rwandan', NG: 'nigerian|nigerians|lagos', GH: 'ghanaian|ghanaians', CI: 'ivory coast|cote d ivoire|ivorian', SN: 'senegalese', CM: 'cameroonian', CD: 'dr congo|drc|democratic republic of congo|democratic republic of the congo|congolese', ZA: 'south african|south africans|johannesburg|cape town', ZW: 'zimbabwean|zimbabweans', ZM: 'zambian', MZ: 'mozambican', MG: 'malagasy', MW: 'malawian', AO: 'angolan', TN: 'tunisian', DZ: 'algerian', MA: 'moroccan', LY: 'libyan', ML: 'malian', BF: 'burkinabe', TG: 'togolese',
  BR: 'brazilian|brazilians|brasil', AR: 'argentine|argentinian', MX: 'mexican|mexicans', CO: 'colombian|colombians', VE: 'venezuelan|venezuelans', PE: 'peruvian', CL: 'chilean|chileans', EC: 'ecuadorian', BO: 'bolivian', CU: 'cuban|cubans', HT: 'haitian|haitians', JM: 'jamaican|jamaicans', TT: 'trinidad and tobago|trinidad', GT: 'guatemalan', HN: 'honduran', SV: 'salvadoran', NI: 'nicaraguan',
  ID: 'indonesian|indonesians|jakarta', MY: 'malaysian|malaysians', SG: 'singaporean|singaporeans', PH: 'filipino|filipinos|philippine', TH: 'thai', VN: 'vietnamese', MM: 'burma|burmese|myanmar', KH: 'cambodian|cambodians', LA: 'laos|lao', FJ: 'fijian', PG: 'papua new guinea',
}; // prettier-ignore
/** Words that hold a country's name and mean something else; taken out before looking. */
const ELSE = /\b(indian ocean|indian americans?|gulf of (mexico|guinea|oman|america)|new mexico|(south|latin|central|north) americans?|(south|latin|central|north) america|native americans?|african americans?|american samoa|british columbia|guinea pigs?|new england|south georgia|sea of japan|(south|east) china sea|french fries|english language|contact us|about us|for us|with us|between us|tell us|let us|teach us|show us|of us|help us|makes us|make us|give us|gives us|tells us)\b/g; // prettier-ignore
/** Also a person's name, a bird or a state of another country: only a label may say these. */
const ONLY_LABEL = new Set(['georgia', 'chad', 'jordan', 'turkey', 'jersey', 'dominica', 'reunion', 'heard and mcdonald islands']); // prettier-ignore
/** "us" is also a small word: in a headline it counts only in capitals. */
const flat = (s: string) => learnNorm(s.replace(/['’]s\b/g, '').replace(/\bUS\b|\bU\.S\.?/g, 'usa').replace(/\bUK\b|\bU\.K\.?/g, 'britain')).replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim(); // prettier-ignore

const WORDS = new Map<string, string>([
  ...[...CODES].map(([n, c]) => [flat(n), c] as const),
  ...Object.entries(MORE).flatMap(([c, all]) => all.split('|').filter((w) => !/^(u [sk]|us|uk)$/.test(w)).map((w) => [w, c] as const)), // prettier-ignore
]);
const LONGEST = Math.max(...[...WORDS.keys()].map((w) => w.split(' ').length));

/** Names of countries in the words of another language, as the platform knows them. */
const own = new Map<string, Map<string, string>>();
function namesIn(lang: string) {
  let m = own.get(lang);
  if (!m) {
    m = new Map();
    const names = new Intl.DisplayNames([lang], { type: 'region', fallback: 'none' });
    for (const code of new Set(CODES.values())) {
      const n = flat(names.of(code) ?? '');
      if (n.length > (/\p{Script=Latin}/u.test(n) ? 3 : 1)) m.set(n, code);
    }
    own.set(lang, m);
  }
  return m;
}
function inWords(text: string, names: ReadonlyMap<string, string>, skip?: ReadonlySet<string>) {
  const w = text.split(' ');
  const out: string[] = [];
  for (let i = 0; i < w.length; i++)
    // The longest name first, so that "South Sudan" is not also Sudan.
    for (let n = Math.min(LONGEST, w.length - i); n > 0; n--) {
      const s = w.slice(i, i + n).join(' ');
      const code = names.get(s);
      if (!code || skip?.has(s)) continue;
      out.push(code);
      i += n - 1;
      break;
    }
  return out;
}

const MOST = 3;
/** The source's own country, else those that the labels and the headline name; none is an answer too. */
export function countriesOf(
  s: { country: string | null; mostly?: string | null },
  lang: string,
  title: string,
  labels: readonly string[],
): string[] {
  if (s.country) return [s.country];
  const named = labels.map((l) => WORDS.get(flat(l)) ?? namesIn(lang).get(flat(l))).filter((x) => x !== undefined); // prettier-ignore
  const head =
    lang === 'en'
      ? inWords(flat(title).replace(ELSE, ' ').replace(/ +/g, ' ').trim(), WORDS, ONLY_LABEL)
      : /^(ja|zh|zh-Hant)$/.test(lang)
        ? [...namesIn(lang)].filter(([n]) => title.includes(n)).map(([, c]) => c)
        : inWords(flat(title), namesIn(lang));
  const all = [...new Set([...head, ...named])];
  if (!all.length && s.mostly) return [s.mostly];
  // A round-up of half the world is not news of each of these countries.
  return all.length > MOST ? [...new Set(head)].slice(0, MOST) : all;
}
