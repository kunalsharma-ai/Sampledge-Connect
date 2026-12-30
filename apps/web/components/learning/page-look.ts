import {
  LEARN_TONES,
  isLearnBaseGenre,
  learnCover,
  learnTonePale,
  type LearnBaseGenre,
  type LearnBook,
  type LearnFace,
  type LearnScene,
  type LearnTone,
} from '@sampledge/contracts';

/**
 * How the pages of a book look (docs/learning-hub.md → Books → Pages). A book's colours, scene and
 * letters come from its cover and its pattern from its genre, so every book has a design of its own
 * without anybody choosing one, whatever day it came in. Contrast is worked out here, not by eye.
 */

/** Name, paper, ink, quiet ink, lines. */
export const LOOKS = {
  classic: ['Classic', '#faf6ec', '#14110d', '#4f4a41', '#ddd5c3'],
  light: ['Light', '#ffffff', '#1c1917', '#57534e', '#e7e5e4'],
  warm: ['Warm', '#fffaf0', '#221a14', '#5c5045', '#eee2cc'],
  sepia: ['Sepia', '#f6ecd6', '#3b2a1a', '#6b543b', '#dccba6'],
  dark: ['Dark', '#14161b', '#e7e5e4', '#a8a29e', '#33363d'],
} as const;
export type Look = keyof typeof LOOKS;

// ─── patterns ───────────────────────────────────────────────────────────────

/** A tile of 80 by 80 for the room around the page, and a mark of 60 by 28 for a break in the text. */
const MOTIFS = {
  lotus: [
    `<path d='M40 14c6 8 6 18 0 26c-6-8-6-18 0-26zM22 22c9 2 15 9 17 18c-10 0-17-8-17-18zM58 22c-9 2-15 9-17 18c10 0 17-8 17-18z'/><circle cx='0' cy='70' r='4'/><circle cx='80' cy='70' r='4'/>`,
    `<path d='M30 4c5 6 5 13 0 19c-5-6-5-13 0-19zM16 9c7 2 11 7 13 14c-8 0-13-6-13-14zM44 9c-7 2-11 7-13 14c8 0 13-6 13-14zM5 17c8-1 14 1 20 7c-8 3-16 0-20-7zM55 17c-8-1-14 1-20 7c8 3 16 0 20-7z'/>`,
  ],
  leaf: [
    `<path d='M40 48C24 48 14 38 12 22c16 0 26 10 28 26zM44 70c0-14 8-22 22-24c0 14-8 22-22 24z'/>`,
    `<path d='M30 25C18 25 10 18 8 6c12 0 20 7 22 19zM30 25c12 0 20-7 22-19c-12 0-20 7-22 19z'/>`,
  ],
  star: [
    `<path d='M20 8l4 10 10 4-10 4-4 10-4-10-10-4 10-4zM60 44l3 8 8 3-8 3-3 8-3-8-8-3 8-3z'/><circle cx='62' cy='14' r='3'/><circle cx='18' cy='62' r='3'/>`,
    `<path d='M30 2l4 9 9 3-9 3-4 9-4-9-9-3 9-3zM10 10l2 4 4 1-4 1-2 4-2-4-4-1 4-1zM50 10l2 4 4 1-4 1-2 4-2-4-4-1 4-1z'/>`,
  ],
  diamond: [
    `<path d='M0 40L40 0L80 40L40 80zM10 40L40 70L70 40L40 10z' fill-rule='evenodd'/><circle cx='40' cy='40' r='5'/>`,
    `<path d='M30 3l11 11-11 11-11-11zM10 9l5 5-5 5-5-5zM50 9l5 5-5 5-5-5z'/>`,
  ],
  wave: [
    `<path d='M0 20q20-16 40 0t40 0v5q-20 16-40 0t-40 0zM0 60q20-16 40 0t40 0v5q-20 16-40 0t-40 0z'/>`,
    `<path d='M2 14c7-9 14-9 21 0s14 9 21 0c5-6 9-8 14-6v5c-4-1-7 0-10 4c-9 10-19 10-28 0c-5-6-9-6-14 0z'/>`,
  ],
  grid: [
    `<path d='M0 38h28v4H0zM52 38h28v4H52zM38 0h4v28h-4zM38 52h4v28h-4z'/><path d='M40 28a12 12 0 1 1 0 24a12 12 0 0 1 0-24zM40 33a7 7 0 1 0 0 14a7 7 0 0 0 0-14z' fill-rule='evenodd'/>`,
    `<path d='M4 12h16v4H4zM40 12h16v4H40z'/><path d='M30 4a10 10 0 1 1 0 20a10 10 0 0 1 0-20zM30 9a5 5 0 1 0 0 10a5 5 0 0 0 0-10z' fill-rule='evenodd'/>`,
  ],
  bars: [
    `<path d='M10 42h8v20h-8zM22 30h8v32h-8zM34 18h8v44h-8zM60 8h10v10H60zM56 66h16v4H56z'/>`,
    `<path d='M14 16h6v9h-6zM23 11h6v14h-6zM32 6h6v19h-6zM41 1h6v24h-6z'/>`,
  ],
  scroll: [
    `<path d='M8 24c12-14 26-14 32 0c6-14 20-14 32 0c-12-6-24-4-32 10c-8-14-20-16-32-10z'/><circle cx='40' cy='62' r='4'/><circle cx='26' cy='62' r='2.5'/><circle cx='54' cy='62' r='2.5'/>`,
    `<path d='M4 12c10-11 21-10 26 2c5-12 16-13 26-2c-10-4-19-2-26 9c-7-11-16-13-26-9z'/>`,
  ],
  drop: [
    `<circle cx='20' cy='20' r='9'/><circle cx='60' cy='60' r='9'/><circle cx='60' cy='18' r='4'/><circle cx='20' cy='60' r='4'/>`,
    `<circle cx='30' cy='14' r='7'/><circle cx='13' cy='14' r='4'/><circle cx='47' cy='14' r='4'/>`,
  ],
} as const;
export type Motif = keyof typeof MOTIFS;
const GENRE: Record<LearnBaseGenre, Motif> = {
  classics: 'scroll', fiction: 'leaf', mystery: 'diamond', adventure: 'wave', fantasy: 'star', poetry: 'lotus',
  children: 'star', folktales: 'leaf', mythology: 'lotus', comics: 'star', biography: 'scroll', history: 'scroll',
  geography: 'wave', culture: 'diamond', philosophy: 'lotus', psychology: 'drop', growth: 'leaf', business: 'bars',
  marketing: 'bars', finance: 'bars', technology: 'grid', ai: 'grid', engineering: 'grid', science: 'grid',
  maths: 'diamond', health: 'drop', environment: 'leaf', politics: 'diamond', education: 'star', language: 'drop',
  reference: 'scroll', arts: 'wave', hobbies: 'drop',
}; // prettier-ignore
const picture = (w: number, h: number, inside: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}'>${inside}</svg>`)}")`;

// ─── designs ────────────────────────────────────────────────────────────────

/** `book`: the book's own. The others are the same for every book, for people who prefer one. */
export const DESIGNS = {
  book: { name: 'This book' },
  garden: { name: 'Garden', tone: 'pine', scene: 'leaves', motif: 'leaf' },
  ocean: { name: 'Ocean', tone: 'sapphire', scene: 'ocean', motif: 'wave' },
  sunset: { name: 'Sunset', tone: 'sunset', scene: 'hills', motif: 'star' },
  royal: { name: 'Royal', tone: 'royal', scene: 'arch', motif: 'diamond' },
  paper: { name: 'Old paper', tone: 'cocoa', scene: 'paper', motif: 'scroll' },
  starry: { name: 'Starry', tone: 'midnight', scene: 'night', motif: 'star' },
  plain: { name: 'Plain' },
} as const satisfies Record<
  string,
  { name: string; tone?: LearnTone; scene?: LearnScene; motif?: Motif }
>;
export type Design = keyof typeof DESIGNS;

// ─── colours ────────────────────────────────────────────────────────────────

type Rgb = readonly [number, number, number];
const rgb = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as unknown as Rgb; // prettier-ignore
/** `p` of the first colour, the rest of the second. */
export function mix(a: string, b: string, p: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round(v * p + y[i]! * (1 - p)).toString(16).padStart(2, '0')).join('')}`; // prettier-ignore
}
const light = (h: string) => {
  const [r, g, b] = rgb(h).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/** The colour itself, or as little of `to` as it takes to be read on `on`. */
const readable = (c: string, on: string, to: string, least: number) => {
  for (let p = 1; p > 0; p -= 0.05) {
    const m = mix(c, to, p);
    if (contrast(m, on) >= least) return m;
  }
  return to;
};
/** The three colours of a tone by what they do; a pale tone keeps its dark one last. */
export const toneOf = (t: LearnTone) => {
  const [a, b, c] = LEARN_TONES[t];
  return learnTonePale(t) ? { deep: c, mid: a, glow: b } : { deep: a, mid: b, glow: c };
};
export function pageColours(tone: LearnTone | null, look: Look) {
  const [, base, ink, quiet, line] = LOOKS[look];
  if (!tone) return { paper: base, room: base, ink, soft: quiet, edge: line, strong: ink, on: base, card: base, tint: line, deep: ink, mid: quiet, glow: base }; // prettier-ignore
  const { deep, mid, glow } = toneOf(tone);
  const dark = look === 'dark';
  const paper = dark ? mix(deep, base, 0.38) : mix(mid, base, look === 'light' ? 0.02 : 0.05);
  const card = dark ? mix('#ffffff', paper, 0.06) : mix('#ffffff', paper, 0.65);
  const tint = mix(mid, paper, dark ? 0.16 : 0.18);
  const strong = readable(mix(deep, mid, dark ? 0.1 : 0.72), tint, dark ? '#ffffff' : '#000000', 5);
  return {
    paper,
    room: dark ? mix(deep, '#07080b', 0.6) : mix(mid, base, look === 'light' ? 0.16 : 0.26),
    ink,
    soft: readable(quiet, tint, ink, 4.8),
    edge: mix(mid, paper, dark ? 0.26 : 0.34),
    strong,
    /** Letters on `strong`. */
    on: contrast(strong, '#ffffff') > contrast(strong, '#14110f') ? '#ffffff' : '#14110f',
    card,
    tint,
    deep,
    mid,
    glow,
  };
}

/** `cover.css` has the faces; Indian and other letters fall through to what the device has. */
export const FACES: Record<LearnFace, string> = {
  classic: "'cv-classic', Georgia, 'Noto Serif', serif",
  elegant: "'cv-elegant', Georgia, 'Noto Serif', serif",
  roman: "'cv-roman', Georgia, 'Noto Serif', serif",
  bold: "'cv-bold', 'Arial Narrow', 'Noto Sans', sans-serif",
  modern: "'cv-modern', 'Noto Sans', sans-serif",
  playful: "'cv-playful', 'Noto Sans', sans-serif",
};

export type PageBook = Pick<LearnBook, 'id' | 'title' | 'text' | 'genres'> &
  Partial<Pick<LearnBook, 'look'>>;
export function pageDesign(b: PageBook, design: Design) {
  const c = learnCover(b);
  const genre = b.look ?? b.genres.find(isLearnBaseGenre) ?? 'reference';
  const own = { tone: c.tone, scene: c.scene, motif: GENRE[genre] };
  const d = DESIGNS[design];
  if (design === 'plain') return { plain: true, face: c.face, ...own };
  return { plain: false, face: c.face, ...own, ...('tone' in d ? { tone: d.tone, scene: d.scene, motif: d.motif } : {}) }; // prettier-ignore
}
/** Everything the style sheet needs, on the reader's outermost element. */
export function pageVars(b: PageBook, design: Design, look: Look) {
  const d = pageDesign(b, design);
  const c = pageColours(d.plain ? null : d.tone, look);
  return {
    '--rd-paper': c.paper,
    '--rd-room': c.room,
    '--rd-ink': c.ink,
    '--rd-soft': c.soft,
    '--rd-edge': c.edge,
    '--rd-strong': c.strong,
    '--rd-on': c.on,
    '--rd-card': c.card,
    '--rd-tint': c.tint,
    '--rd-glow': c.glow,
    '--cv-d': c.deep,
    '--cv-l': c.mid,
    '--cv-a': c.glow,
    '--cv-scene': `url(/learning/covers/scenes/${d.scene}.webp)`,
    '--rd-face': FACES[d.face],
    '--rd-tile': picture(80, 80, MOTIFS[d.motif][0]),
    '--rd-mark': picture(60, 28, MOTIFS[d.motif][1]),
  } as Record<string, string>;
}
/** A big first letter suits scripts whose letters stand alone. */
export const dropsCap = (text: string) =>
  text.length > 140 && /^[\s\p{P}]{0,2}(\p{Script=Latin}|\p{Script=Greek}|\p{Script=Cyrillic})/u.test(text); // prettier-ignore

/** Chapters get a small picture in every long stretch of text: which paragraphs, by letters. */
export function pictureSpots(blocks: readonly { t: string; s: readonly string[] }[]): number[] {
  const out: number[] = [];
  let since = 1400;
  blocks.forEach((b, i) => {
    const n = b.s.join('').length;
    // The first ones stand under the chapter's own picture; the last has the end beside it.
    if (b.t === 'p' && n > 420 && since > 3600 && i < blocks.length - 1) {
      out.push(i);
      since = 0;
    }
    since += n;
  });
  return out;
}
