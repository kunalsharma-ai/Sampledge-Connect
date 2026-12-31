import { SOLAR_MOON_COUNTS, SOLAR_SOURCES } from './learning-solar.js';
import {
  MISSION_STATES,
  SPACE_MISSIONS,
  type MissionState,
  type SpaceMission,
} from './learning-space.js';
import { z } from 'zod';
import {
  LEARN_HUB_IDS,
  LEARN_MODULES,
  type LearnGroup,
  type LearnHubId,
  type LearnModuleId,
} from './learning.js';

/**
 * The Learning Hub's look and what the console decides about it (docs/learning-hub.md → Design and
 * docs/learning-hub.md → Console). Every category has one palette, one backdrop and a few floating
 * signs; pages take all their colours and movement from here, never from a component of their own.
 */

// ─── palettes ───────────────────────────────────────────────────────────────

export interface LearnPalette {
  label: string;
  /** Behind white text: deep to middle. */
  deep: string;
  mid: string;
  /** Light and shine only, never behind text. */
  bright: string;
  spark: string;
  /** Coloured text and signs on a light and on a dark page. */
  ink: string;
  inkDark: string;
}
/** A test keeps white text readable on `deep` and `mid`, and `ink` readable on a page. */
export const LEARN_PALETTES = {
  ocean: { label: 'Navy and turquoise', deep: '#06113a', mid: '#1746b8', bright: '#22d3ee', spark: '#60a5fa', ink: '#1d4ed8', inkDark: '#7dd3fc' },
  emerald: { label: 'Emerald and ocean', deep: '#04352f', mid: '#0b7a5b', bright: '#38bdf8', spark: '#34d399', ink: '#047857', inkDark: '#6ee7b7' },
  bronze: { label: 'Gold and burgundy', deep: '#3b0a1a', mid: '#8a4a12', bright: '#f5c451', spark: '#e08a3c', ink: '#8a3d12', inkDark: '#f5c778' },
  coral: { label: 'Coral, purple and gold', deep: '#4a1068', mid: '#b8325a', bright: '#fbbf24', spark: '#fb7185', ink: '#a21caf', inkDark: '#f9a8d4' },
  saffron: { label: 'Saffron and red', deep: '#6b1409', mid: '#b84a0a', bright: '#fde047', spark: '#fb923c', ink: '#b4380a', inkDark: '#fdba74' },
  violet: { label: 'Indigo and violet', deep: '#1e1b5e', mid: '#5b2fc4', bright: '#22d3ee', spark: '#a78bfa', ink: '#5b21b6', inkDark: '#c4b5fd' },
  electric: { label: 'Cyan on charcoal', deep: '#0b1220', mid: '#0e6a8a', bright: '#22d3ee', spark: '#8b5cf6', ink: '#0e6480', inkDark: '#67e8f9' },
  cosmos: { label: 'Midnight and pink', deep: '#0a0726', mid: '#5a2396', bright: '#f472b6', spark: '#818cf8', ink: '#7e22ce', inkDark: '#e9a8f8' },
  forest: { label: 'Forest and lime', deep: '#0f2e16', mid: '#3a6b18', bright: '#bef264', spark: '#d6a45a', ink: '#3f6212', inkDark: '#bef264' },
  mint: { label: 'Emerald and gold', deep: '#052e24', mid: '#0f6b45', bright: '#fcd34d', spark: '#34d399', ink: '#0a6b45', inkDark: '#86efac' },
  midnight: { label: 'Midnight and silver', deep: '#050b1f', mid: '#1d3a6e', bright: '#67e8f9', spark: '#cbd5e1', ink: '#1e4e8c', inkDark: '#bae6fd' },
  carnival: { label: 'All colours', deep: '#1e2a78', mid: '#b02a6b', bright: '#facc15', spark: '#34d399', ink: '#be185d', inkDark: '#fda4af' },
  candy: { label: 'Bright and playful', deep: '#5b1a8f', mid: '#c02672', bright: '#fde047', spark: '#38bdf8', ink: '#be185d', inkDark: '#f9a8d4' },
  sunset: { label: 'Orange and magenta', deep: '#581c87', mid: '#c2410c', bright: '#fbbf24', spark: '#e879f9', ink: '#a3360a', inkDark: '#fdba74' },
  amber: { label: 'Amber workshop', deep: '#3f1d06', mid: '#92500b', bright: '#fde68a', spark: '#38bdf8', ink: '#92400e', inkDark: '#fcd34d' },
  teal: { label: 'Teal path', deep: '#062c3a', mid: '#0f6f6d', bright: '#5eead4', spark: '#fbbf24', ink: '#0f6664', inkDark: '#5eead4' },
  reef: { label: 'Deep sea and coral', deep: '#04263f', mid: '#0a6a86', bright: '#ff9a76', spark: '#38e1d6', ink: '#0b5d78', inkDark: '#7fe3ee' },
  rose: { label: 'Rose and crimson', deep: '#4c0519', mid: '#be123c', bright: '#fecdd3', spark: '#fb7185', ink: '#be123c', inkDark: '#fda4af' },
  plum: { label: 'Plum and orchid', deep: '#2e0b3f', mid: '#86198f', bright: '#fde68a', spark: '#e879f9', ink: '#86198f', inkDark: '#f0abfc' },
  sky: { label: 'Sky and lime', deep: '#0c2a5b', mid: '#0369a1', bright: '#d9f99d', spark: '#7dd3fc', ink: '#0369a1', inkDark: '#7dd3fc' },
} as const satisfies Record<string, LearnPalette>; // prettier-ignore
export type LearnPaletteId = keyof typeof LEARN_PALETTES;

const PLACE_PALETTES: LearnPaletteId[] = [
  'ocean', 'emerald', 'bronze', 'coral', 'saffron', 'violet', 'cosmos', 'forest', 'mint',
  'sunset', 'teal', 'candy',
]; // prettier-ignore
/** The colours of a country or a region: always the same for it, and spread over all palettes. */
export function learnPaletteOf(code: string): LearnPaletteId {
  let h = 7;
  for (const c of code) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PLACE_PALETTES[h % PLACE_PALETTES.length]!;
}

export const LEARN_BACKDROPS = [
  'stars',
  'waves',
  'grid',
  'rays',
  'dots',
  'arcs',
  'leaves',
] as const;
export type LearnBackdrop = (typeof LEARN_BACKDROPS)[number];

export interface LearnLook {
  palette: LearnPaletteId;
  backdrop: LearnBackdrop;
  /** Drift slowly in the header. Letters and signs only, no words. */
  floats: string;
}
export const LEARN_LOOKS: Record<LearnModuleId, LearnLook> = {
  'sub-science': { palette: 'electric', backdrop: 'grid', floats: 'πΣλΔ∞√' },
  'sub-space': { palette: 'cosmos', backdrop: 'stars', floats: '' },
  'sub-geography': { palette: 'emerald', backdrop: 'arcs', floats: '' },
  'sub-history': { palette: 'bronze', backdrop: 'rays', floats: 'ⅠⅤⅩⅬⅭⅯ' },
  'sub-ai': { palette: 'violet', backdrop: 'grid', floats: '01{}' },
  'sub-body': { palette: 'rose', backdrop: 'waves', floats: '' },
  'sub-nature': { palette: 'forest', backdrop: 'leaves', floats: '' },
  'sub-ocean': { palette: 'reef', backdrop: 'waves', floats: '' },
  'sub-mind': { palette: 'plum', backdrop: 'arcs', floats: '?!' },
  'sub-business': { palette: 'amber', backdrop: 'grid', floats: '' },
  'sub-finance': { palette: 'mint', backdrop: 'dots', floats: '$€£¥₹%' },
  'sub-maths': { palette: 'ocean', backdrop: 'grid', floats: 'πφ√∑∞±' },
  'sub-cultures': { palette: 'coral', backdrop: 'rays', floats: 'AअعЯ文한Ω' },
  'sub-inventions': { palette: 'sunset', backdrop: 'rays', floats: '' },
  'sub-general': { palette: 'candy', backdrop: 'dots', floats: '?!' },
  'sub-future': { palette: 'sky', backdrop: 'stars', floats: '' },
  'sub-environment': { palette: 'teal', backdrop: 'leaves', floats: '' },
  'sub-growth': { palette: 'saffron', backdrop: 'arcs', floats: '“”…' },
  news: { palette: 'ocean', backdrop: 'waves', floats: '' },
  books: { palette: 'plum', backdrop: 'rays', floats: '“”' },
  globe: { palette: 'ocean', backdrop: 'stars', floats: '' },
  earth: { palette: 'sky', backdrop: 'stars', floats: '' },
  ocean: { palette: 'reef', backdrop: 'waves', floats: '' },
  mountains: { palette: 'forest', backdrop: 'arcs', floats: '' },
  galaxy: { palette: 'ocean', backdrop: 'stars', floats: '' },
  climate: { palette: 'emerald', backdrop: 'waves', floats: '' },
  countries: { palette: 'emerald', backdrop: 'arcs', floats: '' },
  flags: { palette: 'carnival', backdrop: 'waves', floats: '' },
  atlas: { palette: 'forest', backdrop: 'waves', floats: '' },
  time: { palette: 'midnight', backdrop: 'arcs', floats: '12369' },
  heritage: { palette: 'bronze', backdrop: 'rays', floats: '' },
  history: { palette: 'bronze', backdrop: 'grid', floats: 'ⅠⅤⅩⅬⅭⅯ' },
  culture: { palette: 'coral', backdrop: 'rays', floats: '♪♫♬' },
  food: { palette: 'saffron', backdrop: 'dots', floats: '' },
  languages: { palette: 'violet', backdrop: 'dots', floats: 'AअعЯ文한Ωあאก' },
  people: { palette: 'teal', backdrop: 'arcs', floats: '' },
  money: { palette: 'mint', backdrop: 'dots', floats: '$€£¥₹₩₦₺' },
  science: { palette: 'electric', backdrop: 'grid', floats: 'πΣλΔ∞√' },
  solar: { palette: 'cosmos', backdrop: 'stars', floats: '' },
  space: { palette: 'violet', backdrop: 'stars', floats: '' },
  nature: { palette: 'forest', backdrop: 'leaves', floats: '' },
  inventions: { palette: 'amber', backdrop: 'grid', floats: '' },
  facts: { palette: 'candy', backdrop: 'rays', floats: '?!' },
  challenges: { palette: 'sunset', backdrop: 'grid', floats: '' },
  daily: { palette: 'sunset', backdrop: 'rays', floats: '?' },
  paths: { palette: 'teal', backdrop: 'waves', floats: '' },
};

// ─── what the console decides ───────────────────────────────────────────────

/** Sections of the hub's first page, in their standard order. */
export const LEARN_HOME = {
  spark: 'Fact of the day',
  news: 'Daily Global News',
  books: 'Free E-Book Library',
  challenge: 'Challenges',
  progress: 'Continue learning',
  subjects: 'Pick a subject',
  labs: 'Try it yourself',
  foryou: 'Picked for you',
  today: 'Around the world today',
  board: 'Knowledge leaderboard',
  featured: 'Featured places',
  categories: 'Explorers and collections',
  facts: 'Did you know',
  trending: 'Popular this week',
  stories: 'From the SampConnect team',
} as const;
export type LearnHomeId = keyof typeof LEARN_HOME;
/** Which hub's first page a section stands on. */
export const learnHomeHub = (id: LearnHomeId): LearnHubId =>
  id === 'news' || id === 'books' ? 'knowledge' : 'discovery';
const HOME_IDS = Object.keys(LEARN_HOME) as LearnHomeId[];

export const LEARN_MOTIONS = { full: 'Full', calm: 'Calm', off: 'Off' } as const;
export type LearnMotion = keyof typeof LEARN_MOTIONS;
/** Effects that can be switched off one by one; movement stays off for people who ask for less. */
export const LEARN_EFFECTS = {
  ambient: 'Moving backgrounds',
  floats: 'Floating letters and signs',
  reveal: 'Sections that appear as you scroll',
  tilt: 'Cards that lean towards the pointer',
  counters: 'Numbers that count up',
  celebrate: 'Confetti after a good result',
} as const;
export type LearnEffect = keyof typeof LEARN_EFFECTS;

const Id = z.string().regex(/^[a-z0-9-]{1,40}$/);
const Palette = z.enum(Object.keys(LEARN_PALETTES) as [LearnPaletteId, ...LearnPaletteId[]]);
const Place = z.string().regex(/^[A-Z]{2}$/);
export const LearnCategoryRuleSchema = z
  .object({
    on: z.boolean().default(true),
    label: z.string().trim().max(40).default(''),
    text: z.string().trim().max(120).default(''),
    palette: Palette.nullable().default(null),
  })
  .strict();
export const LearnOwnCategorySchema = z
  .object({
    id: Id,
    label: z.string().trim().min(2).max(40),
    text: z.string().trim().max(120).default(''),
    palette: Palette.default('ocean'),
    on: z.boolean().default(true),
    /** Where it stands in My Library. */
    hub: z.enum(LEARN_HUB_IDS).default('discovery'),
  })
  .strict();
export type LearnOwnCategory = z.infer<typeof LearnOwnCategorySchema>;
/** Something chosen for one date, in place of the automatic pick. */
export const LEARN_DAILY = { country: 'Country of the day', flag: 'Flag of the day' } as const;
export const LearnPolicySchema = z
  .object({
    /** Changes to the built-in categories, by id. */
    categories: z.record(Id, LearnCategoryRuleSchema).default({}),
    /** Categories made in the console; they show the console's own articles. */
    own: z.array(LearnOwnCategorySchema).max(20).default([]),
    /** Ids in the order they are shown; the rest follow in the standard order. */
    order: z.array(Id).max(80).default([]),
    home: z
      .array(z.object({ id: z.enum(HOME_IDS as [LearnHomeId, ...LearnHomeId[]]), on: z.boolean() }).strict())
      .max(HOME_IDS.length)
      .default([]),
    banner: z
      .object({
        on: z.boolean().default(false),
        title: z.string().trim().max(80).default(''),
        text: z.string().trim().max(200).default(''),
        /** A category or a country (`country:JP`) it opens. */
        opens: z.string().max(60).default(''),
        palette: Palette.default('sunset'),
        until: z.string().regex(/^\d{4}-\d\d-\d\d$/).nullable().default(null),
      })
      .strict()
      .prefault({}),
    featured: z
      .object({
        countries: z.array(Place).max(12).default([]),
        /** Name and country, as in the city list. */
        cities: z.array(z.tuple([z.string().trim().min(1).max(80), Place])).max(12).default([]),
      })
      .strict()
      .prefault({}),
    daily: z
      .array(
        z
          .object({
            date: z.string().regex(/^\d{4}-\d\d-\d\d$/),
            kind: z.enum(Object.keys(LEARN_DAILY) as [keyof typeof LEARN_DAILY]),
            country: Place,
          })
          .strict(),
      )
      .max(120)
      .default([]),
    /** Newer numbers for the solar system than the ones that came with the app, with their source. */
    solar: z
      .object({
        moons: z.record(
          Id,
          z.object({ n: z.number().int().min(0).max(5000), asOf: z.string().regex(/^\d{4}-\d\d$/), url: z.url({ protocol: /^https$/ }).max(300) }).strict(),
        ).default({}),
        missions: z.record(
          Id,
          z.object({ state: z.enum(Object.keys(MISSION_STATES) as [MissionState, ...MissionState[]]), now: z.string().trim().min(1).max(300), asOf: z.string().regex(/^\d{4}-\d\d-\d\d$/) }).strict(),
        ).default({}),
      })
      .strict()
      .prefault({}),
    motion: z.enum(['full', 'calm', 'off']).default('full'),
    effects: z
      .object(
        Object.fromEntries(
          Object.keys(LEARN_EFFECTS).map((k) => [k, z.boolean().default(true)]),
        ) as Record<LearnEffect, z.ZodDefault<z.ZodBoolean>>,
      )
      .strict()
      .prefault({}),
  })
  .strict(); // prettier-ignore
export type LearnPolicy = z.infer<typeof LearnPolicySchema>;
export const DEFAULT_LEARN_POLICY: LearnPolicy = LearnPolicySchema.parse({});

/** Known moons of a world: the console's number when it is newer than ours. */
export function solarMoons(
  policy: LearnPolicy,
  id: string,
): { n: number; asOf: string; name: string; url: string } | null {
  const ours = SOLAR_MOON_COUNTS[id];
  const own = policy.solar.moons[id];
  if (own && (!ours || own.asOf >= ours.asOf)) return { ...own, name: new URL(own.url).hostname };
  return ours
    ? { ...ours, name: SOLAR_SOURCES[ours.src].name, url: SOLAR_SOURCES[ours.src].url }
    : null;
}
/** The missions with what the console last wrote about them. */
export const spaceMissions = (policy: LearnPolicy): SpaceMission[] =>
  SPACE_MISSIONS.map((m) => {
    const own = policy.solar.missions[m.id];
    return own && own.asOf >= m.asOf ? { ...m, ...own } : m;
  }); // prettier-ignore

/** A category as it is shown: the built-in one with the console's changes, or one of its own. */
export interface LearnCategory {
  id: string;
  /** Not set for a category made in the console. */
  module?: LearnModuleId;
  label: string;
  text: string;
  group: LearnGroup;
  hub: LearnHubId;
  palette: LearnPaletteId;
  backdrop: LearnBackdrop;
  floats: string;
  on: boolean;
}
/** All categories, hidden ones too, in the console's order. */
export function learnCategories(policy: LearnPolicy): LearnCategory[] {
  const all: LearnCategory[] = [
    ...LEARN_MODULES.map((m) => {
      const own = policy.categories[m.id];
      const look = LEARN_LOOKS[m.id];
      return {
        ...look,
        id: m.id,
        module: m.id,
        group: m.group,
        hub: (m.group === 'reading' ? 'knowledge' : 'discovery') as LearnHubId,
        label: own?.label || m.label,
        text: own?.text || m.text,
        palette: own?.palette ?? look.palette,
        on: own?.on ?? true,
      };
    }),
    ...policy.own.map((c) => ({
      ...c,
      group: c.hub === 'knowledge' ? ('reading' as const) : ('knowledge' as const),
      backdrop: 'dots' as const,
      floats: '',
    })),
  ];
  const place = (id: string) => {
    const i = policy.order.indexOf(id);
    return i < 0 ? policy.order.length : i;
  };
  return all.map((c, i) => ({ c, i })).sort((a, b) => place(a.c.id) - place(b.c.id) || a.i - b.i).map((x) => x.c); // prettier-ignore
}
/** The first page's sections in the console's order, without the ones it switched off. */
export function learnHome(policy: LearnPolicy, hub?: LearnHubId): LearnHomeId[] {
  const list = [...policy.home];
  // A section that is newer than the console's order comes after the one it normally follows.
  for (const [i, id] of HOME_IDS.entries())
    if (!list.some((h) => h.id === id))
      list.splice(list.findIndex((h) => h.id === HOME_IDS[i - 1]) + 1, 0, { id, on: true });
  return list.filter((h) => h.on && (!hub || learnHomeHub(h.id) === hub)).map((h) => h.id);
}
export const learnBannerShown = (b: LearnPolicy['banner'], today: string) =>
  b.on && !!b.title && (!b.until || today <= b.until);

/** What everybody's Learning Hub reads: GET /v1/learning/policy. */
export interface LearnPolicyView {
  policy: LearnPolicy;
  updatedAt: string | null;
}
