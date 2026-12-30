import { z } from 'zod';
import { ATTRIBUTE_GROUPS, type Attribute, type AttributeGroup } from './profile-attributes.js';
import { BADGE_MEANINGS, type BadgeMeaning } from './profile-badge.js';
import { listCountries } from './phone.js';

/**
 * Looking for people in the Network (docs/discovery.md → Search): segments, statuses and filters,
 * and what a few plain words mean ("hiring designers in india").
 */

/**
 * The tabs of the Network. Somebody stands in one because of what they put on their own profile,
 * never because of the panel they came from. Caregivers and patients are only those who said yes
 * to being shown there.
 */
export const PEOPLE_SEGMENTS = ATTRIBUTE_GROUPS;
export type PeopleSegment = AttributeGroup;
export const PEOPLE_SEGMENT_LABELS: Record<PeopleSegment, string> = {
  consumer: 'Consumer',
  professional: 'Business Professionals',
  healthcare: 'Healthcare Professionals',
  caregiver: 'Caregivers',
  patient: 'Patients',
};

/** The filters in the panel. MADP can take each of them away. */
export const PEOPLE_FILTERS = [
  'countries',
  'regions',
  'cities',
  'attributes',
  'status',
  'titles',
  'departments',
  'industries',
  'sectors',
  'professions',
  'specialities',
  'experience',
  'skills',
  'languages',
  'school',
  'company',
  'verified',
] as const;
export type PeopleFilter = (typeof PEOPLE_FILTERS)[number];
export const PEOPLE_FILTER_LABELS: Record<PeopleFilter, string> = {
  countries: 'Country',
  regions: 'State',
  cities: 'City',
  attributes: 'Attribute or role',
  status: 'Status',
  titles: 'Job title',
  departments: 'Department',
  industries: 'Industry',
  sectors: 'Sector',
  professions: 'Healthcare profession',
  specialities: 'Speciality',
  experience: 'Experience',
  skills: 'Skill or interest',
  languages: 'Language',
  school: 'School',
  company: 'Company',
  verified: 'Checked titles only',
};

/** Statuses people look for; the others say nothing to somebody who searches. */
export const STATUS_FILTERS = [
  'open_to_work',
  'hiring',
  'freelance',
  'part_time',
  'full_time',
  'consulting',
  'collaboration',
  'partnership',
  'networking',
  'internship',
  'offering_internship',
] as const satisfies readonly BadgeMeaning[];
export type StatusFilter = (typeof STATUS_FILTERS)[number];
export const STATUS_FILTER_LABELS: Record<StatusFilter, string> = {
  open_to_work: 'Open to work',
  hiring: 'Hiring',
  freelance: 'Freelancers',
  part_time: 'Part-time',
  full_time: 'Full-time',
  consulting: 'Consulting',
  collaboration: 'Collaboration',
  partnership: 'Business partnership',
  networking: 'Networking',
  internship: 'Looking for an internship',
  offering_internship: 'Offering an internship',
};

/** Several values in one parameter: "IN,US". A comma inside a value is written `\,`. */
export const joinValues = (list: readonly string[]) =>
  list.map((v) => v.replace(/[\\,]/g, (c) => `\\${c}`)).join(',');
export const splitValues = (v: string): string[] => {
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < v.length; i++) {
    if (v[i] === '\\' && i + 1 < v.length) cur += v[++i];
    else if (v[i] === ',') {
      out.push(cur);
      cur = '';
    } else cur += v[i];
  }
  out.push(cur);
  return [...new Set(out.map((x) => x.trim()).filter(Boolean))];
};
export const valuesOf = <T extends z.ZodType<string>>(item: T, max = 10) =>
  z
    .string()
    .max(1200)
    .default('')
    .transform((v, ctx) => {
      const list = splitValues(v);
      const ok = z.array(item).max(max).safeParse(list);
      if (ok.success) return ok.data;
      ctx.addIssue({ code: 'custom', message: 'Unknown filter' });
      return z.NEVER;
    });

const Text = z.string().max(80);
/** As long as a line of the career can be. */
const Long = z.string().max(160);
export const PeopleFilterShape = {
  segment: z.enum(PEOPLE_SEGMENTS).optional(),
  countries: valuesOf(
    z
      .string()
      .regex(/^[A-Za-z]{2}$/)
      .transform((v) => v.toUpperCase()) as unknown as z.ZodType<string>,
    // A whole part of the world at once (the World look): Europe has more than fifty.
    60,
  ),
  regions: valuesOf(Text),
  cities: valuesOf(Text),
  attributes: valuesOf(z.string().max(60)),
  status: valuesOf(z.enum(STATUS_FILTERS) as unknown as z.ZodType<string>),
  titles: valuesOf(Long),
  departments: valuesOf(Long),
  industries: valuesOf(Long),
  sectors: valuesOf(Long),
  professions: valuesOf(Long),
  specialities: valuesOf(Long),
  experience: valuesOf(Text),
  skills: valuesOf(Text),
  languages: valuesOf(Text),
  /** Only people with a title that was checked. */
  verified: z.enum(['true']).optional(),
};

/** GET /v1/connect/people/setup: what this installation offers. */
export interface PeopleSetup {
  segments: PeopleSegment[];
  filters: PeopleFilter[];
  attributes: Pick<Attribute, 'id' | 'label' | 'group' | 'words'>[];
}

/** Filters whose values come from the people themselves, so none leads to an empty page. */
export const OPTION_FIELDS = [
  'countries',
  'regions',
  'cities',
  'titles',
  'departments',
  'industries',
  'sectors',
  'professions',
  'specialities',
  'experience',
  'skills',
  'languages',
] as const;
/** GET /v1/connect/people/options?field=regions&countries=IN */
export const PeopleOptionsQuerySchema = z.object({
  field: z.enum(OPTION_FIELDS),
  countries: PeopleFilterShape.countries,
  regions: PeopleFilterShape.regions,
  q: z.string().trim().max(60).default(''),
});
export type PeopleOptionsQuery = z.input<typeof PeopleOptionsQuerySchema>;
export interface PeopleOption {
  value: string;
  label: string;
  count: number;
}

// ─── saved searches ──────────────────────────────────────────────────────────

export const MAX_SAVED_SEARCHES = 20;
export const SAVED_SEARCH_KINDS = ['people', 'jobs'] as const;
export const SaveSearchSchema = z
  .object({
    name: z.string().trim().min(2).max(60),
    kind: z.enum(SAVED_SEARCH_KINDS).default('people'),
    /** The address the search has: "q=nurse&countries=IN". */
    query: z
      .string()
      .min(1)
      .max(1500)
      .regex(/^[A-Za-z0-9%&=+_.~*\\,-]+$/),
    /** The app sends one with every change; the search itself says whether it is known. */
    clientActionId: z.string().max(80).optional(),
  })
  .strict();
export type SaveSearch = z.input<typeof SaveSearchSchema>;
export interface SavedSearch {
  id: string;
  name: string;
  kind: (typeof SAVED_SEARCH_KINDS)[number];
  query: string;
  at: string;
}

// ─── what plain words mean ───────────────────────────────────────────────────

/** Said this way, these words also mean a status. */
const STATUS_WORDS: [RegExp, StatusFilter][] = [
  [
    /\b(open to work|looking for (?:a )?(?:job|work)s?|job ?seekers?|seeking (?:a )?job)\b/,
    'open_to_work',
  ],
  [/\b(hiring|recruiting|recruiters?)\b/, 'hiring'],
  [/\b(freelancers?|freelance|free lance)\b/, 'freelance'],
  [/\bpart[ -]?time\b/, 'part_time'],
  [/\bfull[ -]?time\b/, 'full_time'],
  [/\b(consultants?|consulting)\b/, 'consulting'],
  [/\b(collaborations?|collaborators?)\b/, 'collaboration'],
];
/** They carry no meaning of their own in a search. */
const FILLERS = new Set(
  'a an and are at for from in is near of on or people person persons profile profiles someone the to who with'.split(
    ' ',
  ),
);
let countries: [string, string][] | null = null;
/** "united states" before "united"; the ways people write a country. */
function countryWords(): [string, string][] {
  countries ??= [
    ...listCountries().map((c): [string, string] => [c.name.toLowerCase(), c.code]),
    ...([
      ['usa', 'US'],
      ['america', 'US'],
      ['uk', 'GB'],
      ['england', 'GB'],
      ['uae', 'AE'],
    ] as [string, string][]),
  ].sort((a, b) => b[0].length - a[0].length);
  return countries;
}
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface SearchIntent {
  /** Each has to be found: as one of the words, or because of what the words mean. */
  terms: { words: string[]; status?: StatusFilter; country?: string }[];
  /** They ask for vacancies, not for people. */
  jobs: boolean;
}

/**
 * "hiring designers in india" → hiring, designer, India. Fixed rules, the same everywhere; a word that
 * also is somebody's name or skill still finds them.
 */
export function readSearch(text: string): SearchIntent {
  let rest = ` ${text.toLowerCase().replace(/\s+/g, ' ').trim()} `;
  const terms: SearchIntent['terms'] = [];
  const take = (re: RegExp, more: Omit<SearchIntent['terms'][number], 'words'>) => {
    const m = re.exec(rest);
    if (!m) return;
    rest = rest.replace(m[0], ' ');
    terms.push({ words: m[0].split(/[^\p{L}\p{N}]+/u).filter(Boolean), ...more });
  };
  for (const [re, status] of STATUS_WORDS) take(re, { status });
  for (const [name, code] of countryWords())
    if (rest.includes(name))
      take(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(name)}(?![\\p{L}\\p{N}])`, 'u'), {
        country: code,
      });
  const jobs = /\b(jobs?|vacanc(?:y|ies)|openings?|careers?)\b/.test(rest);
  rest = rest.replace(/\b(jobs?|vacanc(?:y|ies)|openings?|careers?)\b/g, ' ');
  for (const w of rest.split(/[^\p{L}\p{M}\p{N}@._]+/u)) {
    const word = w.replace(/^[@._]+|[._]+$/g, '');
    if (word && !FILLERS.has(word)) terms.push({ words: [word] });
  }
  return { terms: terms.slice(0, 8), jobs };
}

/** "Designers" finds the designer. */
export const singular = (w: string) =>
  w.length > 4 && /[^s]s$/.test(w) ? (/ies$/.test(w) ? w.slice(0, -3) : w.slice(0, -1)) : w;

/** For the meanings a badge can have. */
export const isStatusFilter = (m: string): m is StatusFilter =>
  (STATUS_FILTERS as readonly string[]).includes(m) &&
  (BADGE_MEANINGS as readonly string[]).includes(m);
