/** Personal welcome after signing in: time-of-day greeting and a short line (web and mobile). */
/** Time-of-day greeting in the person's own time zone (profile setting, else this device). */
export type PartOfDay = 'morning' | 'afternoon' | 'evening' | 'night';
export function partOfDay(
  timeZone?: string | null,
  at = new Date(),
): 'morning' | 'afternoon' | 'evening' | 'night' {
  let h = at.getHours();
  if (timeZone) {
    try {
      h = Number(
        new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(
          at,
        ),
      );
    } catch {
      /* unknown zone: device time */
    }
  }
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 22) return 'evening';
  return 'night';
}

/** English greeting per part of day; also the translation keys (see packages/i18n). */
export const GREETING_TEMPLATES: Record<PartOfDay, string> = {
  morning: 'Good morning, {name}!',
  afternoon: 'Good afternoon, {name}!',
  evening: 'Good evening, {name}!',
  night: 'Welcome back, {name}!',
};

export function greetingFor(name: string, timeZone?: string | null, at = new Date()) {
  const first = name.trim().split(/\s+/)[0] || name;
  const p = partOfDay(timeZone, at);
  const hello = p === 'night' ? 'Welcome back' : `Good ${p}`;
  // `template` is the translatable form: t(g.template, { name: g.first }).
  return { first, part: p, text: `${hello}, ${first}!`, template: GREETING_TEMPLATES[p] };
}

export const WELCOME_LINES: Record<ReturnType<typeof partOfDay>, string[]> = {
  morning: [
    'New day, new connections. Say hello to someone.',
    'Let’s make today a great one.',
    'Small hellos turn into big things.',
  ],
  afternoon: [
    'Your people are here. Let’s make today shine.',
    'Keep going, great things are happening.',
    'Small hellos turn into big things.',
  ],
  evening: [
    'Time to relax and catch up with your people.',
    'Great work today. Catch up in a minute.',
    'Together again. Pick up right where you left off.',
  ],
  night: [
    'Quiet night, close friends. Everything is ready.',
    'Burning the midnight oil? We’ve got you.',
    'Your connections are always within reach.',
  ],
};

/** A short welcome line; stable for the day so it doesn't flicker between renders. */
export function welcomeLine(part: ReturnType<typeof partOfDay>, seed = new Date().getDate()) {
  const l = WELCOME_LINES[part];
  return l[seed % l.length]!;
}

/** Said to someone who comes back after some days away; null otherwise. */
export function returningLine(daysAway: number | null): string | null {
  if (daysAway === null || daysAway < 3) return null;
  return daysAway < 14
    ? 'Good to see you again. A few things happened while you were away.'
    : 'It has been a while. We’re glad you’re back.';
}

// ── The welcome show (docs/occasion-themes.md → Welcome animation) ──

/**
 * Which welcome plays. `first`: the full introduction, the first time someone signs in on a
 * device. The others are the short one, with their own words and extras.
 */
export type WelcomeVariant = 'first' | 'returning' | 'achievement' | 'birthday' | 'occasion';

/** When each part starts, in ms from the start. Shared by web and phone. */
export interface WelcomeTimeline {
  /** The gold dot lands on the logo: everything before is the logo drawing itself. */
  logo: number;
  /** "Welcome to SampConnect" and the tagline (first time only). */
  brand: number | null;
  /** The greeting with the name; what is known about the person is decided here. */
  greet: number;
  /** The nine parts of SampConnect fly out of the logo, one after another. */
  nodes: number;
  nodeGap: number;
  /** "Your space. Your people. Your SampConnect." (first time only). */
  finale: number | null;
  /** Everything is drawn into the logo and the app opens through it. */
  exit: number;
  end: number;
}

/** First time 6–9 s, returning 3–5 s (Kunal, 2026-12-26). */
const SHORT: WelcomeTimeline = {
  logo: 850,
  brand: null,
  greet: 800,
  nodes: 1250,
  nodeGap: 70,
  finale: null,
  exit: 3700,
  end: 4400,
};
export const WELCOME_TIMELINES: Record<WelcomeVariant, WelcomeTimeline> = {
  first: {
    logo: 1300,
    brand: 1350,
    greet: 3250,
    nodes: 3900,
    nodeGap: 130,
    finale: 6350,
    exit: 7700,
    end: 8400,
  },
  returning: SHORT,
  occasion: { ...SHORT, exit: 4100, end: 4800 },
  birthday: { ...SHORT, exit: 4300, end: 5000 },
  achievement: { ...SHORT, exit: 4300, end: 5000 },
};
/** Reduced motion, or "Simple": one still picture that fades in and out. */
export const WELCOME_CALM_MS = 2600;
/** A skip leaves this fast. */
export const WELCOME_SKIP_MS = 320;

/** What the nine satellites are. `label` is the translation key. */
export const WELCOME_NODES = [
  { id: 'messages', label: 'Messages', colors: ['#34D399', '#0F6B4F'] },
  { id: 'calls', label: 'Calls', colors: ['#38BDF8', '#2563EB'] },
  { id: 'posts', label: 'Posts', colors: ['#F472B6', '#DB2777'] },
  { id: 'people', label: 'People', colors: ['#A78BFA', '#6D28D9'] },
  { id: 'communities', label: 'Communities', colors: ['#2DD4BF', '#0F766E'] },
  { id: 'calendar', label: 'Calendar', colors: ['#FB923C', '#EA580C'] },
  { id: 'games', label: 'Games', colors: ['#818CF8', '#4338CA'] },
  { id: 'streaks', label: 'Streaks', colors: ['#FBBF24', '#DC2626'] },
  { id: 'apps', label: 'Apps', colors: ['#4ADE80', '#15803D'] },
] as const;
export type WelcomeNodeId = (typeof WELCOME_NODES)[number]['id'];

export interface WelcomeWords {
  /** Translation key with {name}. */
  hello: string;
  /** Translation key. */
  line: string;
}

/** Rotated so the same greeting doesn't come twice in a row. Also translation keys. */
const ANY_TIME: WelcomeWords[] = [
  {
    hello: 'So glad you’re here, {name}!',
    line: 'Together again. Pick up right where you left off.',
  },
  { hello: 'Great to have you back, {name}!', line: 'Small hellos turn into big things.' },
  { hello: 'Welcome back, {name}!', line: 'Every connection brings a new opportunity.' },
];
export const WELCOME_WORDS: Record<PartOfDay, WelcomeWords[]> = {
  morning: [
    { hello: 'Good morning, {name}!', line: 'New day, new connections. Say hello to someone.' },
    { hello: 'Rise and shine, {name}!', line: 'Your people are here. Let’s make today shine.' },
    { hello: 'Good morning, {name}!', line: 'A new day of possibilities awaits.' },
  ],
  afternoon: [
    { hello: 'Good afternoon, {name}!', line: 'Keep going, great things are happening.' },
    { hello: 'Good afternoon, {name}!', line: 'Your people are here. Let’s make today shine.' },
  ],
  evening: [
    { hello: 'Good evening, {name}!', line: 'Time to relax and catch up with your people.' },
    { hello: 'Good evening, {name}!', line: 'Here’s the latest from your people.' },
  ],
  night: [
    { hello: 'Welcome back, {name}!', line: 'Quiet night, close friends. Everything is ready.' },
  ],
};

/** What is known about the person when the greeting appears. */
export interface WelcomeFacts {
  name: string;
  timeZone?: string | null;
  /** Counts up with every welcome on this device: which words come next. */
  turn: number;
  daysAway?: number | null;
  first?: boolean;
  birthday?: boolean;
  achievement?: { id: string; title: string; emoji: string } | null;
  /** From occasionGreeting(): a festival, or a note while one is near. */
  occasion?: { hello: string | null; note: string; emoji: string } | null;
}
export interface WelcomePlan {
  variant: WelcomeVariant;
  part: PartOfDay;
  first: string;
  /** Translation key; `name` fills {name}, and {product} is SampConnect. */
  hello: string;
  line: string;
  /** A small badge under the line: the achievement, or the occasion coming up. */
  chip: { emoji: string; text: string } | null;
}

/**
 * Who gets which welcome, most special first: first sign-in, birthday, a festival's own day, a
 * new achievement, then the time of day with rotating words.
 */
export function welcomePlan(f: WelcomeFacts, at = new Date()): WelcomePlan {
  const first = f.name.trim().split(/\s+/)[0] || f.name;
  const part = partOfDay(f.timeZone, at);
  const near = f.occasion?.note ? { emoji: f.occasion.emoji, text: f.occasion.note } : null;
  const base = { part, first };
  if (f.first)
    return {
      ...base,
      variant: 'first',
      // "Welcome back" (the greeting at night) is not for someone who is new.
      hello: GREETING_TEMPLATES[part === 'night' ? 'evening' : part],
      line: 'Your journey starts here.',
      chip: near,
    };
  if (f.birthday)
    return {
      ...base,
      variant: 'birthday',
      hello: 'Happy Birthday, {name}!',
      line: 'Today is all about celebrating you.',
      chip: null,
    };
  if (f.occasion?.hello)
    return {
      ...base,
      variant: 'occasion',
      hello: `${f.occasion.hello}, {name}!`,
      line: f.occasion.note,
      chip: null,
    };
  if (f.achievement)
    return {
      ...base,
      variant: 'achievement',
      hello: 'Congratulations, {name}!',
      line: 'Your latest achievement deserves a celebration.',
      chip: { emoji: f.achievement.emoji, text: f.achievement.title },
    };
  const back = returningLine(f.daysAway ?? null);
  const own = WELCOME_WORDS[part];
  // Time of day, then an any-time greeting, and so on: neighbours always differ.
  const n = Math.abs(Math.trunc(f.turn)) || 0;
  const words =
    n % 2 && !back ? ANY_TIME[((n - 1) / 2) % ANY_TIME.length]! : own[((n / 2) % own.length) | 0]!;
  return {
    ...base,
    variant: 'returning',
    hello: back ? 'We missed you, {name}!' : words.hello,
    line: back ?? words.line,
    chip: near,
  };
}

/** The greeting as a translated sentence that still holds {name}, for rich text. */
export function welcomeHello(plan: WelcomePlan, t: (key: string) => string): string {
  // Festival greetings are translated without the name ("Happy Diwali").
  return plan.variant === 'occasion'
    ? `${t(plan.hello.replace(/, \{name\}!$/, ''))}, {name}!`
    : t(plan.hello);
}

/** The kinds of streak and reward news worth a welcome of their own. */
const PROUD = ['rank', 'milestone', 'level'];
/** The newest thing to congratulate someone for, from what the app already collects. */
export function proudMoment(
  moments: { id: string; kind: string; title: string; emoji: string; at: string }[],
  achievements: {
    id: string;
    kind: string;
    ruleId: string | null;
    title: string;
    emoji: string;
    createdAt: string;
  }[],
  seen: string[],
  now = Date.now(),
): { id: string; title: string; emoji: string; from: 'streaks' | 'celebrations' } | null {
  const fresh = (at: string) => now - Date.parse(at) < 7 * 86_400_000;
  const m = moments
    .filter((x) => PROUD.includes(x.kind) && fresh(x.at) && !seen.includes(x.id))
    .sort((a, b) => PROUD.indexOf(a.kind) - PROUD.indexOf(b.kind))[0];
  // Years on SampConnect come first: they are once a year.
  const a = achievements.filter((x) => x.ruleId && fresh(x.createdAt) && !seen.includes(x.id));
  const own = a.find((x) => x.ruleId!.startsWith('anniversary')) ?? (m ? undefined : a[0]);
  if (own) return { id: own.id, title: own.title, emoji: own.emoji, from: 'celebrations' };
  return m ? { id: m.id, title: m.title, emoji: m.emoji, from: 'streaks' } : null;
}

export interface WelcomePoint {
  x: number;
  y: number;
}
export interface WelcomeStage {
  /** Size of the picture; the words go under it, so they can never touch. */
  width: number;
  height: number;
  center: WelcomePoint;
  rx: number;
  ry: number;
  logo: number;
  node: number;
  /** Room for a node's name; 0 on screens too short for names. */
  label: number;
  /** One per WELCOME_NODES. */
  nodes: WelcomePoint[];
  /** The person's photo, front and centre, right above their name. */
  you: WelcomePoint;
  photo: number;
  /** Height kept for the words under the picture. */
  words: number;
}

/**
 * Where everything stands on a screen of this size: the logo in the middle of an oval, the nine
 * parts around it and the person's photo at the front. Sized from both width and height, so
 * nothing overlaps or leaves the screen on a phone, a tablet, a wide desktop or on its side.
 */
export function welcomeStage(screenW: number, screenH: number): WelcomeStage {
  const short = screenH < 520;
  // On its side, the picture stays clear of the Skip button in the corner.
  const width = Math.min(short ? screenW - 260 : screenW, 940);
  const node = Math.round(Math.max(28, Math.min(58, screenW * 0.115, screenH * 0.075)));
  const label = short ? 0 : Math.round(Math.min(112, Math.max(66, width * 0.19)));
  const text = short ? 0 : 22;
  const height = Math.round(Math.min(screenH * (short ? 0.52 : 0.54), 520, width * 1.12));
  const photo = Math.round(node * 1.3);
  const rx = Math.round(width / 2 - Math.max(label, node) / 2 - 8);
  const ry = Math.round((height - node / 2 - photo / 2 - 12) / 2);
  const center = { x: width / 2, y: Math.round(node / 2 + 4 + ry) };
  const logo = Math.round(Math.max(48, Math.min(184, (ry - photo / 2) * 1.1, width * 0.32)));
  // Ten places on the oval, evenly spread; the photo has the one at the front.
  const at = (i: number) => {
    const a = Math.PI / 2 + (i * Math.PI * 2) / (WELCOME_NODES.length + 1);
    return {
      x: Math.round(center.x + rx * Math.cos(a)),
      y: Math.round(center.y + ry * Math.sin(a) - (text && Math.sin(a) > 0.3 ? text / 2 : 0)),
    };
  };
  return {
    width,
    height,
    center,
    rx,
    ry,
    logo,
    node,
    label,
    nodes: WELCOME_NODES.map((_, i) => at(i + 1)),
    you: { x: center.x, y: center.y + ry },
    photo,
    words: short ? Math.round(Math.min(150, screenH - height - 8)) : 190,
  };
}

/** A gentle curve from the logo to a node, as SVG path data. */
export function welcomeLink(from: WelcomePoint, to: WelcomePoint): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const bend = 0.16;
  const mx = Math.round(from.x + dx / 2 - dy * bend);
  const my = Math.round(from.y + dy / 2 + dx * bend);
  return `M${from.x} ${from.y} Q${mx} ${my} ${to.x} ${to.y}`;
}

/**
 * Scripts whose letters join or stack (Arabic, Devanagari...) must stay in one piece; only
 * separate-letter scripts are revealed letter by letter.
 */
export const canSplitLetters = (s: string) =>
  /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}\s'’.\-]+$/u.test(s) &&
  !/\p{M}/u.test(s);
