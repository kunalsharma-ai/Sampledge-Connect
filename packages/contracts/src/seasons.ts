import { z } from 'zod';
import { defaultCalendyPrefs, type CalendyPrefs } from './calendy.js';
import {
  daysBetweenYmd,
  addDaysYmd,
  specialDayDates,
  specialDayDef,
  specialDaysBetween,
} from './special-days.js';

/**
 * Occasion themes (docs/occasion-themes.md): a light seasonal look (a garland, a few drifting
 * pieces, a soft glow and a greeting) that turns itself on around a festival. The SampConnect
 * console decides which are offered and for how long; each person can pick one by hand, calm
 * the animation down, or turn it all off. Drawing lives in the apps; this file says when.
 */
export const SEASON_EFFECTS = [
  'snow',
  'diyas',
  'fireworks',
  'colours',
  'tricolour',
  'crescent',
  'spooky',
  'hearts',
  'petals',
  'leaves',
  'kites',
  'confetti',
  'lanterns',
] as const;
export type SeasonEffect = (typeof SEASON_EFFECTS)[number];

export interface SeasonDef {
  id: string;
  name: string;
  emoji: string;
  /** "Merry Christmas" */
  greeting: string;
  /** One warm line under the greeting. */
  line: string;
  /** Special day it is for (special-days.ts). */
  day: string;
  /** Starts by itself only for people in these countries (missing = everywhere). */
  countries?: string[];
  effect: SeasonEffect;
  /** Three colours: glow, second, spark. */
  colors: [string, string, string];
  /** Matching app palette, used only by people who turn on "Match app colours". */
  palette:
    | 'ruby'
    | 'gold'
    | 'tropical'
    | 'coral'
    | 'emerald'
    | 'purple'
    | 'rose'
    | 'forest'
    | 'sunset'
    | 'amber'
    | 'sakura'
    | 'glacier'
    | 'aurora'
    | 'cyber';
}

export const SEASONS: SeasonDef[] = [
  {
    id: 'new-year',
    name: 'New Year',
    emoji: '🎆',
    greeting: 'Happy New Year',
    line: 'Here’s to fresh starts and good company.',
    day: 'new-year',
    effect: 'fireworks',
    colors: ['#F5B83D', '#12A37A', '#F4774F'],
    palette: 'gold',
  },
  {
    id: 'sankranti',
    name: 'Makar Sankranti, Pongal and Lohri',
    emoji: '🪁',
    greeting: 'Happy Makar Sankranti',
    line: 'May your spirits fly as high as the kites.',
    day: 'makar-sankranti',
    countries: ['IN'],
    effect: 'kites',
    colors: ['#F59E0B', '#0EA5E9', '#EF4444'],
    palette: 'amber',
  },
  {
    id: 'republic-day',
    name: 'Republic Day',
    emoji: '🇮🇳',
    greeting: 'Happy Republic Day',
    line: 'Proud of the promise we made to each other.',
    day: 'republic-day',
    countries: ['IN'],
    effect: 'tricolour',
    colors: ['#FF9933', '#138808', '#000080'],
    palette: 'emerald',
  },
  {
    id: 'lunar-new-year',
    name: 'Lunar New Year',
    emoji: '🧧',
    greeting: 'Happy Lunar New Year',
    line: 'Wishing you luck and plenty.',
    day: 'lunar-new-year',
    countries: ['SG', 'AU', 'CA', 'US'],
    effect: 'lanterns',
    colors: ['#DC2626', '#F5B83D', '#FCA5A5'],
    palette: 'ruby',
  },
  {
    id: 'valentines',
    name: 'Valentine’s Day',
    emoji: '❤️',
    greeting: 'Happy Valentine’s Day',
    line: 'Tell someone they matter to you.',
    day: 'valentines-day',
    effect: 'hearts',
    colors: ['#EC4899', '#F43F5E', '#FDA4AF'],
    palette: 'rose',
  },
  {
    id: 'womens-day',
    name: 'International Women’s Day',
    emoji: '💜',
    greeting: 'Happy Women’s Day',
    line: 'Celebrating the women who lift us all.',
    day: 'womens-day',
    effect: 'petals',
    colors: ['#8B5CF6', '#D946EF', '#C4B5FD'],
    palette: 'purple',
  },
  {
    id: 'holi',
    name: 'Holi',
    emoji: '🎨',
    greeting: 'Happy Holi',
    line: 'May your days be full of colour.',
    day: 'holi',
    countries: ['IN', 'GB', 'US', 'CA', 'AU', 'AE', 'SG'],
    effect: 'colours',
    colors: ['#EC4899', '#22C55E', '#F59E0B'],
    palette: 'tropical',
  },
  {
    id: 'eid',
    name: 'Eid ul-Fitr',
    emoji: '🌙',
    greeting: 'Eid Mubarak',
    line: 'Peace, joy and blessings to you and yours.',
    day: 'eid-ul-fitr',
    effect: 'crescent',
    colors: ['#0D9488', '#F5B83D', '#A7F3D0'],
    palette: 'emerald',
  },
  {
    id: 'easter',
    name: 'Easter',
    emoji: '🐣',
    greeting: 'Happy Easter',
    line: 'Hope and new beginnings.',
    day: 'easter',
    countries: ['US', 'GB', 'CA', 'AU', 'SG'],
    effect: 'petals',
    colors: ['#A78BFA', '#FDE68A', '#86EFAC'],
    palette: 'sakura',
  },
  {
    id: 'eid-al-adha',
    name: 'Eid al-Adha',
    emoji: '🕌',
    greeting: 'Eid al-Adha Mubarak',
    line: 'May your kindness come back to you.',
    day: 'eid-al-adha',
    effect: 'crescent',
    colors: ['#047857', '#F5B83D', '#D1FAE5'],
    palette: 'emerald',
  },
  {
    id: 'environment-day',
    name: 'World Environment Day',
    emoji: '🌱',
    greeting: 'Happy Environment Day',
    line: 'Small choices, a greener world.',
    day: 'environment-day',
    effect: 'leaves',
    colors: ['#16A34A', '#84CC16', '#BBF7D0'],
    palette: 'forest',
  },
  {
    id: 'us-independence',
    name: 'Independence Day (US)',
    emoji: '🎆',
    greeting: 'Happy Fourth of July',
    line: 'Enjoy the fireworks.',
    day: 'us-independence-day',
    countries: ['US'],
    effect: 'fireworks',
    colors: ['#DC2626', '#2563EB', '#FFFFFF'],
    palette: 'ruby',
  },
  {
    id: 'independence-day',
    name: 'Independence Day',
    emoji: '🇮🇳',
    greeting: 'Happy Independence Day',
    line: 'Jai Hind! Together, we go further.',
    day: 'independence-day',
    countries: ['IN'],
    effect: 'tricolour',
    colors: ['#FF9933', '#138808', '#000080'],
    palette: 'emerald',
  },
  {
    id: 'raksha-bandhan',
    name: 'Raksha Bandhan',
    emoji: '🧵',
    greeting: 'Happy Raksha Bandhan',
    line: 'For the bond that never lets go.',
    day: 'raksha-bandhan',
    countries: ['IN'],
    effect: 'confetti',
    colors: ['#E11D48', '#F5B83D', '#FB7185'],
    palette: 'coral',
  },
  {
    id: 'janmashtami',
    name: 'Janmashtami',
    emoji: '🦚',
    greeting: 'Happy Janmashtami',
    line: 'May love and laughter fill your home.',
    day: 'janmashtami',
    countries: ['IN'],
    effect: 'petals',
    colors: ['#0369A1', '#14B8A6', '#FDE047'],
    palette: 'aurora',
  },
  {
    id: 'onam',
    name: 'Onam',
    emoji: '🌸',
    greeting: 'Happy Onam',
    line: 'Flowers, feasts and family.',
    day: 'onam',
    countries: ['IN'],
    effect: 'petals',
    colors: ['#F59E0B', '#DC2626', '#FEF08A'],
    palette: 'amber',
  },
  {
    id: 'ganesh',
    name: 'Ganesh Chaturthi',
    emoji: '🐘',
    greeting: 'Happy Ganesh Chaturthi',
    line: 'May every obstacle move out of your way.',
    day: 'ganesh-chaturthi',
    countries: ['IN'],
    effect: 'petals',
    colors: ['#EA580C', '#DC2626', '#FCD34D'],
    palette: 'sunset',
  },
  {
    id: 'navratri',
    name: 'Navratri',
    emoji: '💃',
    greeting: 'Happy Navratri',
    line: 'Nine nights of rhythm and light.',
    day: 'navratri',
    countries: ['IN'],
    effect: 'confetti',
    colors: ['#DB2777', '#F59E0B', '#22C55E'],
    palette: 'tropical',
  },
  {
    id: 'dussehra',
    name: 'Dussehra',
    emoji: '🏹',
    greeting: 'Happy Dussehra',
    line: 'Good always finds a way.',
    day: 'dussehra',
    countries: ['IN'],
    effect: 'diyas',
    colors: ['#DC2626', '#F59E0B', '#FDE68A'],
    palette: 'sunset',
  },
  {
    id: 'halloween',
    name: 'Halloween',
    emoji: '🎃',
    greeting: 'Happy Halloween',
    line: 'Something fun this way comes.',
    day: 'halloween',
    countries: ['US', 'GB', 'CA', 'AU', 'SG', 'AE'],
    effect: 'spooky',
    colors: ['#F97316', '#6D28D9', '#FDBA74'],
    palette: 'cyber',
  },
  {
    id: 'diwali',
    name: 'Diwali',
    emoji: '🪔',
    greeting: 'Happy Diwali',
    line: 'May your home glow with light and joy.',
    day: 'diwali',
    effect: 'diyas',
    colors: ['#F59E0B', '#B45309', '#FDE68A'],
    palette: 'gold',
  },
  {
    id: 'gurpurab',
    name: 'Guru Nanak Jayanti',
    emoji: '🙏',
    greeting: 'Happy Gurpurab',
    line: 'Kindness, equality and light.',
    day: 'guru-nanak-jayanti',
    countries: ['IN'],
    effect: 'diyas',
    colors: ['#2563EB', '#F59E0B', '#FDE68A'],
    palette: 'gold',
  },
  {
    id: 'christmas',
    name: 'Christmas',
    emoji: '🎄',
    greeting: 'Merry Christmas',
    line: 'Warm wishes from all of us.',
    day: 'christmas',
    effect: 'snow',
    colors: ['#DC2626', '#15803D', '#FDE68A'],
    palette: 'ruby',
  },
];
export const seasonDef = (id: string | null | undefined) =>
  SEASONS.find((s) => s.id === id) ?? null;

// ── The console's rules ──

const Days = z.number().int().min(0).max(30);
export const SeasonPolicySchema = z
  .object({
    enabled: z.boolean().default(true),
    daysBefore: Days.default(7),
    daysAfter: Days.default(7),
    /** Per occasion: off, or its own period (null = the default above). */
    seasons: z
      .record(
        z.string().max(40),
        z
          .object({
            enabled: z.boolean().default(true),
            daysBefore: Days.nullable().default(null),
            daysAfter: Days.nullable().default(null),
          })
          .strict(),
      )
      .default({}),
  })
  .strict();
export type SeasonPolicy = z.infer<typeof SeasonPolicySchema>;
export const DEFAULT_SEASON_POLICY: SeasonPolicy = SeasonPolicySchema.parse({});
/** GET /v1/calendy/seasons and GET /v1/platform/seasons. */
export interface SeasonPolicyView {
  policy: SeasonPolicy;
  updatedAt: string | null;
}

/** GET /v1/calendy/seasons: the rules, and whose holidays this person follows. */
export interface MySeasons extends SeasonPolicyView {
  countries: string[];
}

// ── A person's choice (part of their synced appearance) ──

export const SEASON_MOTIONS = ['full', 'calm', 'off'] as const;
export const SeasonPrefsSchema = z
  .object({
    /** 'auto', 'off' or a season id. */
    theme: z.string().max(40).default('auto'),
    motion: z.enum(SEASON_MOTIONS).default('full'),
    /** Use the season's matching palette while it runs. Your own palette stays saved. */
    colours: z.boolean().default(false),
  })
  .strict();
export type SeasonPrefs = z.infer<typeof SeasonPrefsSchema>;
export const DEFAULT_SEASON_PREFS: SeasonPrefs = SeasonPrefsSchema.parse({});

export const LaunchGreetingPrefsSchema = z
  .object({
    show: z.enum(['open', 'daily', 'off']).default('open'),
    motion: z.enum(['full', 'calm']).default('full'),
    /** The welcome's own sound; off unless you turn it on. */
    sound: z.boolean().optional(),
  })
  .strict();
export type LaunchGreetingPrefs = z.infer<typeof LaunchGreetingPrefsSchema>;
export const DEFAULT_LAUNCH_GREETING: LaunchGreetingPrefs = LaunchGreetingPrefsSchema.parse({});

export interface ActiveSeason {
  season: SeasonDef;
  /** The occasion's date; null when picked by hand and its next date is unknown. */
  date: string | null;
  /** Days until it (0 = today, negative = days ago). */
  daysAway: number | null;
  manual: boolean;
}

/** The dates a season runs around `today`: the closest occurrence within its period. */
function windowOf(
  s: SeasonDef,
  today: string,
  policy: SeasonPolicy,
  country: string | undefined,
): { date: string; daysAway: number } | null {
  const def = specialDayDef(s.day);
  if (!def) return null;
  const own = policy.seasons[s.id];
  const before = own?.daysBefore ?? policy.daysBefore;
  const after = own?.daysAfter ?? policy.daysAfter;
  const y = Number(today.slice(0, 4));
  let best: { date: string; daysAway: number } | null = null;
  for (const year of [y - 1, y, y + 1])
    for (const date of specialDayDates(def, year, country)) {
      const daysAway = daysBetweenYmd(today, date);
      if (daysAway > before || -daysAway > after) continue;
      if (!best || Math.abs(daysAway) < Math.abs(best.daysAway)) best = { date, daysAway };
    }
  return best;
}

/** Seasons the console offers. */
export const offeredSeasons = (policy: SeasonPolicy) =>
  policy.enabled ? SEASONS.filter((s) => policy.seasons[s.id]?.enabled !== false) : [];

/**
 * The season to show on `today` (YYYY-MM-DD, the person's local date). When two overlap
 * (Christmas and New Year), the closest day wins, and a tie goes to the one still to come.
 */
export function activeSeason(
  today: string,
  policy: SeasonPolicy,
  countries: string[],
  prefs: Pick<SeasonPrefs, 'theme'> = DEFAULT_SEASON_PREFS,
): ActiveSeason | null {
  if (prefs.theme === 'off') return null;
  const offered = offeredSeasons(policy);
  if (prefs.theme !== 'auto') {
    const season = offered.find((s) => s.id === prefs.theme);
    if (!season) return null;
    const def = specialDayDef(season.day)!;
    const y = Number(today.slice(0, 4));
    const near = [y - 1, y, y + 1]
      .flatMap((v) => specialDayDates(def, v, countries[0]))
      .sort((a, b) => Math.abs(daysBetweenYmd(today, a)) - Math.abs(daysBetweenYmd(today, b)))[0];
    return {
      season,
      date: near ?? null,
      daysAway: near ? daysBetweenYmd(today, near) : null,
      manual: true,
    };
  }
  let best: ActiveSeason | null = null;
  for (const season of offered) {
    if (season.countries && !season.countries.some((c) => countries.includes(c))) continue;
    const w = windowOf(season, today, policy, countries[0]);
    if (!w) continue;
    const gap = Math.abs(w.daysAway) - (best ? Math.abs(best.daysAway!) : Infinity);
    if (gap < 0 || (gap === 0 && w.daysAway > best!.daysAway!))
      best = { season, date: w.date, daysAway: w.daysAway, manual: false };
  }
  return best;
}

/** When a season next runs by itself, for the settings list: [first day, last day]. */
export function seasonPeriod(
  id: string,
  today: string,
  policy: SeasonPolicy,
  country?: string,
): { date: string; from: string; to: string } | null {
  const s = seasonDef(id);
  const def = s && specialDayDef(s.day);
  if (!s || !def) return null;
  const own = policy.seasons[id];
  const before = own?.daysBefore ?? policy.daysBefore;
  const after = own?.daysAfter ?? policy.daysAfter;
  const y = Number(today.slice(0, 4));
  for (const year of [y - 1, y, y + 1, y + 2])
    for (const date of specialDayDates(def, year, country)) {
      const to = addDaysYmd(date, after);
      if (to >= today) return { date, from: addDaysYmd(date, -before), to };
    }
  return null;
}

/**
 * What the greeting says about a festival or special day: its own hello on the day, a note
 * while its theme runs up to it, or today's big special day; null on ordinary days.
 */
export function occasionGreeting(
  active: ActiveSeason | null,
  today: string,
  countries: string[],
  zone: string,
): { hello: string | null; note: string; emoji: string } | null {
  if (active && active.daysAway !== null && !active.manual) {
    const { season, daysAway } = active;
    if (daysAway === 0) return { hello: season.greeting, note: season.line, emoji: season.emoji };
    if (daysAway > 0)
      return {
        hello: null,
        note: `${season.name} is ${daysAway === 1 ? 'tomorrow' : `in ${daysAway} days`}`,
        emoji: season.emoji,
      };
  }
  const day = specialDaysBetween(today, today, {
    ...defaultCalendyPrefs(zone),
    countries: countries as CalendyPrefs['countries'],
  }).find((d) => d.major);
  return day ? { hello: null, note: `Today is ${day.name}`, emoji: day.emoji } : null;
}
