import { z } from 'zod';
import type { LearnFollow } from './learning-read.js';
import { learnNorm } from './learning-search.js';

/**
 * Daily Global News (docs/learning-hub.md → News): which free feeds are read, in which languages,
 * and what is kept of an article: its headline, who published it and when, a few lines, and the
 * link. Sorting is done by rules; nothing is translated and nothing is written by a machine.
 */

// ─── languages ──────────────────────────────────────────────────────────────

/** Own name and English name. Codes are those of the feeds; Chinese is told apart by its script. */
export const LEARN_LANGS = {
  en: ['English', 'English'],
  hi: ['हिन्दी', 'Hindi'],
  bn: ['বাংলা', 'Bengali'],
  ta: ['தமிழ்', 'Tamil'],
  te: ['తెలుగు', 'Telugu'],
  mr: ['मराठी', 'Marathi'],
  gu: ['ગુજરાતી', 'Gujarati'],
  pa: ['ਪੰਜਾਬੀ', 'Punjabi'],
  or: ['ଓଡ଼ିଆ', 'Odia'],
  ur: ['اردو', 'Urdu'],
  ne: ['नेपाली', 'Nepali'],
  ar: ['العربية', 'Arabic'],
  fa: ['فارسی', 'Persian'],
  fr: ['Français', 'French'],
  de: ['Deutsch', 'German'],
  es: ['Español', 'Spanish'],
  pt: ['Português', 'Portuguese'],
  it: ['Italiano', 'Italian'],
  nl: ['Nederlands', 'Dutch'],
  pl: ['Polski', 'Polish'],
  ru: ['Русский', 'Russian'],
  uk: ['Українська', 'Ukrainian'],
  tr: ['Türkçe', 'Turkish'],
  el: ['Ελληνικά', 'Greek'],
  sw: ['Kiswahili', 'Swahili'],
  id: ['Bahasa Indonesia', 'Indonesian'],
  ja: ['日本語', 'Japanese'],
  ko: ['한국어', 'Korean'],
  zh: ['简体中文', 'Chinese (simplified)'],
  'zh-Hant': ['繁體中文', 'Chinese (traditional)'],
  // Books only, so far.
  fi: ['Suomi', 'Finnish'],
  sv: ['Svenska', 'Swedish'],
  da: ['Dansk', 'Danish'],
  no: ['Norsk', 'Norwegian'],
  hu: ['Magyar', 'Hungarian'],
  cs: ['Čeština', 'Czech'],
  la: ['Latina', 'Latin'],
} as const satisfies Record<string, readonly [own: string, english: string]>;
export type LearnLang = keyof typeof LEARN_LANGS;
export const LEARN_LANG_IDS = Object.keys(LEARN_LANGS) as [LearnLang, ...LearnLang[]];
export const LearnLangSchema = z.enum(LEARN_LANG_IDS);
export const isLearnLang = (v: string): v is LearnLang => Object.hasOwn(LEARN_LANGS, v);
/** Written from right to left. */
const RTL: ReadonlySet<string> = new Set([
  'ar',
  'ur',
  'fa',
  'ks',
  'sd',
  'he',
  'ps',
  'ug',
  'yi',
  'dv',
]);
export const learnRtl = (lang: string) => RTL.has(lang);

/**
 * Languages offered first in a country, most used first. A suggestion only: a choice somebody made
 * always wins, and every language stays open to everybody. The console can change each row.
 */
export const LEARN_COUNTRY_LANGS: Readonly<Record<string, readonly LearnLang[]>> = {
  IN: ['en', 'hi', 'bn', 'ta', 'te', 'mr', 'gu', 'pa', 'or', 'ur'],
  PK: ['ur', 'en', 'pa'], BD: ['bn', 'en'], NP: ['ne', 'en', 'hi'], LK: ['en', 'ta'],
  US: ['en', 'es'], GB: ['en'], IE: ['en'], AU: ['en'], NZ: ['en'], CA: ['en', 'fr'],
  FR: ['fr'], BE: ['nl', 'fr', 'de'], LU: ['fr', 'de'], MC: ['fr'], CH: ['de', 'fr', 'it'],
  DE: ['de'], AT: ['de'], LI: ['de'], NL: ['nl'], IT: ['it'], SM: ['it'],
  ES: ['es'], MX: ['es'], AR: ['es'], CO: ['es'], CL: ['es'], PE: ['es'], VE: ['es'], EC: ['es'],
  GT: ['es'], CU: ['es'], BO: ['es'], DO: ['es'], HN: ['es'], PY: ['es'], SV: ['es'], NI: ['es'],
  CR: ['es'], PA: ['es'], UY: ['es'], PR: ['es', 'en'], GQ: ['es', 'fr'],
  PT: ['pt'], BR: ['pt'], AO: ['pt'], MZ: ['pt'], CV: ['pt'], GW: ['pt'], ST: ['pt'],
  SA: ['ar', 'en'], AE: ['ar', 'en', 'hi', 'ur'], EG: ['ar'], IQ: ['ar'], JO: ['ar'], KW: ['ar', 'en'],
  LB: ['ar', 'fr'], LY: ['ar'], MA: ['ar', 'fr'], DZ: ['ar', 'fr'], TN: ['ar', 'fr'], OM: ['ar', 'en'],
  QA: ['ar', 'en'], BH: ['ar', 'en'], SY: ['ar'], YE: ['ar'], SD: ['ar', 'en'], PS: ['ar'], MR: ['ar', 'fr'],
  IR: ['fa'], AF: ['fa'], TJ: ['fa', 'ru'],
  SN: ['fr'], CI: ['fr'], ML: ['fr'], BF: ['fr'], NE: ['fr'], TG: ['fr'], BJ: ['fr'], GN: ['fr'],
  CD: ['fr', 'sw'], CG: ['fr'], GA: ['fr'], CM: ['fr', 'en'], TD: ['fr', 'ar'], CF: ['fr'], MG: ['fr'],
  HT: ['fr'], DJ: ['fr', 'ar'], BI: ['fr', 'sw'], RW: ['en', 'fr', 'sw'],
  KE: ['en', 'sw'], TZ: ['sw', 'en'], UG: ['en', 'sw'], NG: ['en'], GH: ['en'], ZA: ['en'], ZW: ['en'], ZM: ['en'],
  JP: ['ja'], KR: ['ko'], KP: ['ko'], CN: ['zh'], SG: ['en', 'zh', 'ta'], TW: ['zh-Hant'],
  HK: ['zh-Hant', 'en'], MO: ['zh-Hant', 'pt'], ID: ['id'], MY: ['en', 'zh', 'ta'], PH: ['en'],
  RU: ['ru'], BY: ['ru'], KZ: ['ru'], KG: ['ru'], UA: ['uk', 'ru'], TR: ['tr'], CY: ['el', 'tr', 'en'], GR: ['el'],
  PL: ['pl'], CZ: ['en'], FI: ['en'], SE: ['en'], DK: ['en'], NO: ['en'], HU: ['en'],
}; // prettier-ignore

/**
 * What to offer somebody who has not chosen yet. `country` is looked up from the address the
 * request came from and thrown away; `browser` is the browser's own language list, which puts a
 * language of that country first but never adds one that isn't switched on.
 */
export function learnSuggestLangs(
  country: string | null,
  browser: readonly string[],
  policy: Pick<LearnNewsPolicy, 'langs' | 'countryLangs'>,
): LearnLang[] {
  const on = new Set<LearnLang>(policy.langs);
  const wants = [...new Set(browser.map(learnLangOf).filter((l) => l !== null))].filter((l) =>
    on.has(l),
  );
  const here = (country && (policy.countryLangs[country] ?? LEARN_COUNTRY_LANGS[country])) || [];
  const local = here.filter((l) => on.has(l));
  const first = wants.filter((l) => local.includes(l));
  const list = local.length ? [...first, ...local] : [...wants, 'en' as const];
  const out = [...new Set(list)].filter((l) => on.has(l));
  return out.length ? out : policy.langs.slice(0, 1);
}
/** `en-GB`, `zh-TW`, `pt_BR`, `eng` and so on. */
export function learnLangOf(tag: string): LearnLang | null {
  const t = tag.trim().replace('_', '-');
  if (/^zh-(tw|hk|mo|hant)/i.test(t)) return 'zh-Hant';
  const base = t.split('-')[0]!.toLowerCase();
  if (isLearnLang(base)) return base;
  return ISO3[base] ?? null;
}
/** Publishers sometimes put an English article into the feed of another language: told by its small words. */
export function learnLooksEnglish(text: string): boolean {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if ((text.match(/\p{Script=Latin}/gu)?.length ?? 0) < letters * 0.9) return false;
  const words = learnNorm(text).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean); // prettier-ignore
  const n = words.filter((w) => ENGLISH.has(w)).length;
  return n > 1 && n >= words.length * 0.12;
}
const ENGLISH = new Set('the and with that this for from how why what when who which their they are were have has been not but could would should about'.split(' ')); // prettier-ignore
const ISO3: Record<string, LearnLang> = {
  eng: 'en', hin: 'hi', ben: 'bn', tam: 'ta', tel: 'te', mar: 'mr', guj: 'gu', pan: 'pa', ori: 'or',
  urd: 'ur', nep: 'ne', ara: 'ar', fas: 'fa', per: 'fa', fra: 'fr', fre: 'fr', deu: 'de', ger: 'de',
  spa: 'es', por: 'pt', ita: 'it', nld: 'nl', dut: 'nl', pol: 'pl', rus: 'ru', ukr: 'uk', tur: 'tr',
  ell: 'el', gre: 'el', swa: 'sw', ind: 'id', jpn: 'ja', kor: 'ko', zho: 'zh', chi: 'zh', fin: 'fi',
  swe: 'sv', dan: 'da', nor: 'no', nob: 'no', nno: 'no', nb: 'no', nn: 'no', hun: 'hu', ces: 'cs',
  cze: 'cs', lat: 'la',
}; // prettier-ignore

// ─── categories ─────────────────────────────────────────────────────────────

export const LEARN_NEWS_CATS = {
  world: 'International',
  national: 'National',
  business: 'Business & Economy',
  finance: 'Finance & Markets',
  startups: 'Startups',
  marketing: 'Digital Marketing',
  technology: 'Technology',
  science: 'Science & Research',
  space: 'Space & Astronomy',
  health: 'Health & Medicine',
  education: 'Education',
  careers: 'Jobs & Careers',
  environment: 'Environment & Climate',
  agriculture: 'Agriculture',
  politics: 'Politics & Government',
  culture: 'History & Culture',
  sports: 'Sports & Entertainment',
  travel: 'Lifestyle & Travel',
} as const;
export type LearnNewsCat = keyof typeof LEARN_NEWS_CATS;
export const LEARN_NEWS_CAT_IDS = Object.keys(LEARN_NEWS_CATS) as [LearnNewsCat, ...LearnNewsCat[]];
const Cat = z.enum(LEARN_NEWS_CAT_IDS);

/**
 * Words that put an article in a category, matched as whole words in its headline and in the
 * feed's own labels. English only: feeds in other languages say what they are about per source.
 */
const CAT_WORDS: Partial<Record<LearnNewsCat, RegExp>> = {
  finance: /\b(stock markets?|inflation|interest rates?|central bank|banking|banks?|currency|investors?|bonds?|taxes|cryptocurrency|bitcoin)\b/i,
  business: /\b(economy|economics|economic|trade|tariffs?|business(es)?|companies|industry|manufacturing|retail)\b/i,
  startups: /\b(start-?ups?|entrepreneurs?|entrepreneurship|venture capital)\b/i,
  marketing: /\b(digital marketing|advertis(ing|ers?)|influencers?|branding|seo)\b/i,
  technology: /\b(technology|tech|artificial intelligence|ai|software|cybersecurity|internet|robots?|robotics|smartphones?|digital rights|chatbots?|data cent(er|re)s?)\b/i,
  space: /\b(outer space|space (stations?|telescopes?|agency|missions?|race|exploration)|spacecraft|astronomy|nasa|hubble|webb|mars|(exo)?moons?|exoplanets?|solar system|lunar|artemis|asteroids?|comets?|galax(y|ies)|telescopes?|planets?|astronauts?|satellites?)\b/i,
  science: /\b(science|scientists?|physics|chemistry|biology|fossils?|dinosaurs?|genetics|archaeolog(y|ists?)|research(ers)?)\b/i,
  health: /\b(health|medicine|medical|diseases?|vaccines?|cancer|hospitals?|mental health|nutrition|virus(es)?|drugs?|patients?|dementia)\b/i,
  education: /\b(education|schools?|universit(y|ies)|students?|teachers?|literacy|curriculum)\b/i,
  careers: /\b(jobs?|careers?|employment|unemployment|workplace|workers?|labou?r market|hiring)\b/i,
  environment: /\b(environment|climate|biodiversity|pollution|conservation|wildlife|forests?|deforestation|emissions|oceans?|renewable|drought|floods?)\b/i,
  agriculture: /\b(agriculture|farm(s|ers?|ing)?|crops?|livestock|harvests?|soil)\b/i,
  politics: /\b(politics|elections?|governments?|governance|parliament|president|minister|senate|policy|democracy|law)\b/i,
  culture: /\b(history|culture|arts?|music|films?|books?|literature|heritage|museums?|religion|festivals?|languages?)\b/i,
  sports: /\b(sports?|football|soccer|cricket|olympics?|tennis|basketball|rugby|athletes?|world cup|marathon|entertainment|celebrit(y|ies)|movies?|television|cinema|video games?|concerts?)\b/i,
  travel: /\b(travel|tourism|tourists?|holidays?|lifestyle|fashion|food|recipes?)\b/i,
}; // prettier-ignore

/** At most three, the source's own category first. `national` and `world` come from the source. */
export function learnNewsCats(
  own: LearnNewsCat,
  title: string,
  labels: readonly string[],
  more: LearnNewsPolicy['words'] = {},
): LearnNewsCat[] {
  const text = `${title} | ${labels.join(' | ')}`;
  const found = LEARN_NEWS_CAT_IDS.filter(
    (c) => CAT_WORDS[c]?.test(text) || (more[c]?.length && learnHasWord(text, more[c])),
  );
  return [...new Set([own, ...found])].slice(0, 3);
}

// ─── sources ────────────────────────────────────────────────────────────────

const Https = z.string().trim().max(500).regex(/^https:\/\/[^\s/]+\.[^\s]+$/, 'Give a full https:// address'); // prettier-ignore
export const LearnNewsSourceSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{2,40}$/),
    name: z.string().trim().min(2).max(80),
    /** RSS or Atom. */
    feed: Https,
    /** The publisher's own page. */
    home: Https,
    lang: LearnLangSchema,
    category: Cat,
    /** Set when all of it is about one country. */
    country: z.string().regex(/^[A-Z]{2}$/).nullable().default(null),
    /** What the publisher allows, in a few words, and where it says so. */
    licence: z.string().trim().min(2).max(120),
    terms: Https,
    /** Show the feed's own first lines. Off for feeds whose terms allow the headline only. */
    summary: z.boolean().default(true),
    /** The licence allows the whole article here, by rule and not one by one. */
    whole: z.boolean().default(false),
    /**
     * Which of its pictures may be shown: `free`: those whose caption names a free licence;
     * `all`: every one, because the publisher owns none of them.
     */
    pictures: z.enum(['none', 'free', 'all']).default('none'),
    on: z.boolean().default(true),
  })
  .strict(); // prettier-ignore
export type LearnNewsSource = z.infer<typeof LearnNewsSourceSchema>;

const gv = (lang: LearnLang, sub: string): LearnNewsSource => ({
  id: `gv-${lang.toLowerCase()}`,
  name: 'Global Voices',
  feed: `https://${sub ? `${sub}.` : ''}globalvoices.org/feed/`,
  home: `https://${sub ? `${sub}.` : ''}globalvoices.org/`,
  lang,
  category: 'world',
  country: null,
  licence: 'Creative Commons Attribution (CC BY 3.0)',
  terms: 'https://globalvoices.org/about/global-voices-attribution-policy/',
  summary: true,
  whole: true,
  pictures: 'free',
  on: true,
});
const tc = (
  id: string,
  path: string,
  category: LearnNewsCat,
  lang: LearnLang = 'en',
  country: string | null = null,
): LearnNewsSource => ({
  id: `tc-${id}`,
  name: 'The Conversation',
  feed: `https://theconversation.com/${path}/articles.atom`,
  home: 'https://theconversation.com/',
  lang,
  category,
  country,
  licence: 'Creative Commons Attribution, no changes (CC BY-ND)',
  terms: 'https://theconversation.com/global/republishing-guidelines',
  summary: true,
  // "You can't systematically republish all of our articles", and pictures need their own licence.
  whole: false,
  pictures: 'none',
  on: true,
});
const nasa = (id: string, path: string, category: LearnNewsCat): LearnNewsSource => ({
  id: `nasa${id}`,
  name: 'NASA',
  feed: `https://www.nasa.gov/${path}feed/`,
  home: 'https://www.nasa.gov/',
  lang: 'en',
  category,
  country: null,
  licence: 'US government work, not under copyright in the US',
  terms: 'https://www.nasa.gov/nasa-brand-center/images-and-media/',
  summary: true,
  whole: true,
  pictures: 'all',
  on: true,
});
/**
 * The feeds that come with the app. The reuse terms of each were read on 29 December 2026 and allow
 * what is shown here on a company's site; feeds for private or non-commercial use only (UN News,
 * WHO and many newspapers) are left out on purpose.
 */
export const LEARN_NEWS_SOURCES: readonly LearnNewsSource[] = [
  gv('en', ''),
  gv('hi', 'hi'), gv('bn', 'bn'), gv('ur', 'ur'), gv('pa', 'pa'), gv('or', 'or'), gv('ne', 'ne'),
  gv('ar', 'ar'), gv('fa', 'fa'), gv('fr', 'fr'), gv('de', 'de'), gv('es', 'es'), gv('pt', 'pt'),
  gv('it', 'it'), gv('nl', 'nl'), gv('pl', 'pl'), gv('ru', 'ru'), gv('uk', 'uk'), gv('tr', 'tr'),
  gv('el', 'el'), gv('sw', 'sw'), gv('id', 'id'), gv('ja', 'jp'), gv('ko', 'ko'), gv('zh', 'zhs'),
  gv('zh-Hant', 'zht'),
  {
    id: 'pib-hi',
    name: 'Press Information Bureau, Government of India',
    feed: 'https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=2&Regid=3&reg=48',
    home: 'https://www.pib.gov.in/',
    lang: 'hi',
    category: 'national',
    country: 'IN',
    licence: 'Free to reproduce with the source named',
    terms: 'https://www.pib.gov.in/ContentPage.aspx?menuid=102&reg=48&lang=2',
    summary: true,
    whole: false,
    pictures: 'none',
    on: true,
  },
  tc('world', 'global', 'world'),
  tc('india', 'topics/india-1429', 'national', 'en', 'IN'),
  tc('tech', 'uk/technology', 'technology'), tc('tech-us', 'us/technology', 'technology'),
  tc('health', 'uk/health', 'health'), tc('health-us', 'us/health', 'health'),
  tc('business', 'uk/business', 'business'), tc('business-us', 'us/business', 'business'),
  tc('education', 'uk/education', 'education'), tc('education-us', 'us/education', 'education'),
  tc('environment', 'uk/environment', 'environment'), tc('environment-us', 'us/environment', 'environment'),
  tc('politics', 'uk/politics', 'politics'), tc('politics-us', 'us/politics', 'politics'),
  tc('culture', 'uk/arts', 'culture'), tc('culture-us', 'us/arts', 'culture'),
  tc('sport', 'topics/sport-480', 'sports'), tc('farming', 'topics/agriculture-24', 'agriculture'),
  tc('tourism', 'topics/tourism-471', 'travel'), tc('marketing', 'topics/marketing-13', 'marketing'),
  tc('investing', 'topics/investing-1273', 'finance'), tc('employment', 'topics/employment-700', 'careers'),
  tc('history', 'topics/history-180', 'culture'),
  tc('fr', 'fr', 'world', 'fr'), tc('ca-fr', 'ca-fr', 'world', 'fr'), tc('es', 'es', 'world', 'es'),
  tc('br', 'br', 'world', 'pt'), tc('id', 'id', 'world', 'id'),
  nasa('', '', 'space'), nasa('-tech', 'technology/', 'technology'),
]; // prettier-ignore

// ─── what the console decides ───────────────────────────────────────────────

const Country = z.string().regex(/^[A-Z]{2}$/);
export const LearnNewsPolicySchema = z
  .object({
    on: z.boolean().default(true),
    /** Hours between two rounds of reading the feeds. */
    everyHours: z.number().int().min(1).max(24).default(4),
    /** Days an article is shown. */
    keepDays: z.number().int().min(2).max(60).default(21),
    langs: z.array(LearnLangSchema).min(1).max(LEARN_LANG_IDS.length).default(() => [...NEWS_LANGS]),
    /** Categories that are switched off. */
    hiddenCats: z.array(Cat).max(LEARN_NEWS_CAT_IDS.length).default([]),
    countryLangs: z.record(Country, z.array(LearnLangSchema).max(12)).default({}),
    /** Built-in sources that are switched off, by id. */
    offSources: z.array(z.string().max(40)).max(200).default([]),
    /** Sources added in the console. */
    sources: z.array(LearnNewsSourceSchema).max(100).default([]),
    /** Other names for categories, and more words that put an English article in one. */
    names: z.partialRecord(Cat, z.string().trim().min(2).max(40)).default({}),
    words: z.partialRecord(Cat, z.array(z.string().trim().min(2).max(40)).max(60)).default({}),
    /** Countries (from the connection) where the news is not offered. */
    offCountries: z.array(Country).max(250).default([]),
    /** An article whose headline or lines have one of these words is not shown. */
    blockedWords: z.array(z.string().trim().min(2).max(60)).max(300).default([]),
  })
  .strict(); // prettier-ignore
const NEWS_LANGS: readonly LearnLang[] = [...new Set(LEARN_NEWS_SOURCES.map((s) => s.lang))];
export type LearnNewsPolicy = z.infer<typeof LearnNewsPolicySchema>;
export const DEFAULT_LEARN_NEWS_POLICY: LearnNewsPolicy = LearnNewsPolicySchema.parse({});

/** Every source, the console's own ones too, with `on` as the console set it. */
export const learnNewsSources = (p: LearnNewsPolicy): LearnNewsSource[] => [
  ...LEARN_NEWS_SOURCES.map((s) => ({ ...s, on: s.on && !p.offSources.includes(s.id) })),
  ...p.sources,
];

/** Never shown, whatever a feed sends. The console adds its own words to these. */
const NEVER =
  /\b(porn\w*|xxx|erotic\w*|onlyfans|nudes?|sex tapes?|escorts?|camgirls?|hentai|casino bonus|betting tips|viagra)\b/i;
export function learnNewsBlocked(text: string, words: readonly string[]): boolean {
  return NEVER.test(text) || learnHasWord(text, words);
}
/** One of the words or groups of words stands in the text, in any case and without accents. */
export function learnHasWord(text: string, words: readonly string[]): boolean {
  const t = ` ${learnNorm(text).replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')} `;
  return words.some((w) => {
    const n = learnNorm(w).replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim(); // prettier-ignore
    return !!n && t.includes(` ${n} `);
  });
}

// ─── what people read ───────────────────────────────────────────────────────

/** Only pictures under a free licence, kept on our own server (docs/learning-hub.md → News). */
export interface LearnNewsPicture {
  /** GET /v1/learning/news/pictures/:id */
  id: string;
  w: number;
  h: number;
  alt: string;
  credit: string;
}
export interface LearnNewsItem {
  id: string;
  title: string;
  /** The feed's own first lines, cut short; empty when there are none. */
  text: string;
  url: string;
  source: string;
  sourceName: string;
  licence: string;
  lang: LearnLang;
  cats: LearnNewsCat[];
  country: string | null;
  /** Who wrote it, when the feed says so. */
  author: string;
  /** What the publisher filed it under. */
  topics: string[];
  /** Its whole text can be read here; else the first lines and a link. */
  whole: boolean;
  /** Minutes to read what is here. */
  minutes: number;
  picture: LearnNewsPicture | null;
  /** In one's own saved list. */
  saved: boolean;
  /** When the publisher says it came out; null for a feed that gives no date. */
  publishedAt: string | null;
  /** When it was first found here. */
  seenAt: string;
  featured: boolean;
}
/** Younger than this is marked as new. */
export const LEARN_NEWS_FRESH_HOURS = 24;
export const learnNewsFresh = (i: Pick<LearnNewsItem, 'publishedAt' | 'seenAt'>, now = Date.now()) =>
  now - Date.parse(i.publishedAt ?? i.seenAt) < LEARN_NEWS_FRESH_HOURS * 3_600_000; // prettier-ignore

export const LearnNewsPrefsSchema = z
  .object({
    /** Empty = follow the suggestion again. */
    langs: z.array(LearnLangSchema).max(12),
    /** Also show world news in English. */
    english: z.boolean(),
  })
  .strict();
export type LearnNewsPrefs = z.infer<typeof LearnNewsPrefsSchema>;

/** GET /v1/learning/news/start. Says which languages are offered, never where somebody is. */
export interface LearnNewsStart {
  on: boolean;
  suggested: LearnLang[];
  /** What the person chose; null = nothing yet. */
  chosen: LearnNewsPrefs | null;
  langs: { id: LearnLang; n: number }[];
  cats: { id: LearnNewsCat; name: string; n: number }[];
  /** What it is about most often now, to follow. */
  topics: string[];
  countries: string[];
  sources: { id: string; name: string }[];
  /** What the person follows. */
  follow: LearnFollow;
  updatedAt: string | null;
}
export const learnNewsLangs = (s: Pick<LearnNewsStart, 'suggested' | 'chosen'>): LearnLang[] => {
  if (!s.chosen?.langs.length) return s.suggested;
  return [...new Set([...s.chosen.langs, ...(s.chosen.english ? (['en'] as const) : [])])];
};

const LangList = z
  .string()
  .max(400)
  .transform((v) => v.split(',').filter(Boolean))
  .pipe(z.array(LearnLangSchema).max(12));
export const LearnNewsQuerySchema = z
  .object({
    langs: LangList.optional(),
    cat: Cat.optional(),
    country: Country.optional(),
    topic: z.string().trim().max(60).optional(),
    source: z.string().max(80).optional(),
    q: z.string().trim().max(80).optional(),
    /** Published on or after, and on or before, this day. */
    from: z.string().regex(/^\d{4}-\d\d-\d\d$/).optional(),
    to: z.string().regex(/^\d{4}-\d\d-\d\d$/).optional(),
    sort: z.enum(['new', 'top']).default('new'),
    page: z.coerce.number().int().min(0).max(100).default(0),
  })
  .strict(); // prettier-ignore
export type LearnNewsQuery = z.infer<typeof LearnNewsQuerySchema>;
export const LEARN_NEWS_PAGE = 24;
export interface LearnNewsPage {
  items: LearnNewsItem[];
  more: boolean;
  /** Nothing in the languages asked for: these are in English instead, and the page says so. */
  instead?: LearnLang;
}

/** GET /v1/platform/learning/news: the console's view. */
export interface LearnNewsDesk {
  policy: LearnNewsPolicy;
  updatedAt: string | null;
  running: boolean;
  lastRunAt: string | null;
  sources: {
    id: string;
    items: number;
    lastOkAt: string | null;
    lastTryAt: string | null;
    /** Failed rounds in a row; 0 = working. */
    fails: number;
    error: string;
  }[];
}
export interface LearnNewsDeskItem extends LearnNewsItem {
  hidden: boolean;
  opens: number;
}
