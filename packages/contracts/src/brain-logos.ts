/**
 * Logo Challenge (docs/brain-logos.md): which company does this logo belong to? Seven ways to
 * play and thirteen kinds of business, all on the arena's one question engine (brain-kit.ts), so
 * the server replays every run. The drawings are files of the web app (`/logos/<slug>.svg`).
 */
import type { BrainGame, BrainRules } from './brain-arena.js';
import { LOGO_ART, LOGO_SIDE } from './brain-logo-art.js';
import { LOGO_BRANDS, LOGO_DECOYS, LOGO_TOPICS, type LogoBrand } from './brain-logo-data.js';
import {
  byLevel,
  difficultyRank,
  fromPool,
  puzzleRules,
  shuffle,
  type Difficulty,
  type PuzzleItem,
} from './brain-kit.js';
import type { SceneMark } from './games-scene.js';

export const LOGO_MODES = [
  { id: 'mixed', title: 'Logo mix', emoji: '🎲', blurb: 'Whole, hidden, broken and described logos, one after another.' }, // prettier-ignore
  { id: 'pick', title: 'Pick the company', emoji: '🔘', blurb: 'See the logo, choose the name.' },
  { id: 'type', title: 'Type the name', emoji: '⌨️', blurb: 'No choices. Small typing slips are fine.' }, // prettier-ignore
  { id: 'hidden', title: 'Partly hidden', emoji: '🧱', blurb: 'Most of the logo is behind tiles.' },
  { id: 'missing', title: 'Missing pieces', emoji: '🫥', blurb: 'Parts of the logo are rubbed out.' }, // prettier-ignore
  { id: 'clues', title: 'Clues only', emoji: '🕵️', blurb: 'The logo in words and one fact.' },
  { id: 'sprint', title: 'Logo sprint', emoji: '⚡', blurb: 'As many as you can on one clock.' },
] as const;
export type LogoMode = (typeof LOGO_MODES)[number]['id'];
type Look = 'whole' | 'hidden' | 'missing' | 'clues';

/** Pale logos sit on a dark card, the rest on white. */
export function logoCard(hex: string): string {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
  return r * 0.299 + g * 0.587 + b * 0.114 > 175 ? '#0F172A' : '#FFFFFF';
}

const inkOf = (slug: string) => [...LOGO_ART[slug]!.slice(6)].map(Number);

export function logoMark(slug: string, gray = false): SceneMark {
  const hex = LOGO_ART[slug]!.slice(0, 6);
  return {
    src: `/logos/${slug}.svg`,
    color: gray ? '#334155' : `#${hex}`,
    bg: gray ? '#FFFFFF' : logoCard(hex),
    alt: 'Company logo',
  };
}

/** Covers tiles until only `share` of the drawing shows. */
function hide(rand: () => number, b: LogoBrand, d: Difficulty): SceneMark['cover'] {
  const ink = inkOf(b.slug);
  const total = ink.reduce((a, x) => a + x, 0);
  const share = byLevel(d, 0.65, 0.55, 0.45, 0.35, 0.28, 0.2);
  const open = new Set<number>();
  let seen = 0;
  for (const i of shuffle([...ink.keys()], rand)) {
    if (seen >= total * share) break;
    if (!ink[i]) continue;
    open.add(i);
    seen += ink[i];
  }
  return { side: LOGO_SIDE, cells: [...ink.keys()].filter((i) => !open.has(i)) };
}

/** Rubs round pieces out of the drawing, never two next to each other. */
function rub(rand: () => number, b: LogoBrand, d: Difficulty): SceneMark['gaps'] {
  const ink = inkOf(b.slug);
  const r = byLevel(d, 0.1, 0.11, 0.12, 0.13, 0.135, 0.14);
  const gaps: NonNullable<SceneMark['gaps']> = [];
  const want = byLevel(d, 2, 3, 4, 5, 6, 7);
  // Full tiles first; thin logos have few of them.
  const tiles = shuffle([...ink.keys()], rand).filter((i) => ink[i]);
  for (const i of [...tiles.filter((k) => ink[k]! >= 3), ...tiles.filter((k) => ink[k]! < 3)]) {
    if (gaps.length >= want) break;
    const x = ((i % LOGO_SIDE) + 0.5) / LOGO_SIDE;
    const y = (Math.floor(i / LOGO_SIDE) + 0.5) / LOGO_SIDE;
    if (gaps.every((g) => Math.hypot(g.x - x, g.y - y) > r * 1.7)) gaps.push({ x, y, r });
  }
  return gaps;
}

function item(
  rand: () => number,
  b: LogoBrand,
  d: Difficulty,
  look: Look,
  typed: boolean,
): PuzzleItem {
  const topic = LOGO_TOPICS.find((t) => t.id === b.topic)!;
  const gray = difficultyRank(d) >= 4;
  const whole = logoMark(b.slug);
  const seen = logoMark(b.slug, gray);
  const view: PuzzleItem['view'] =
    look === 'clues'
      ? { prompt: 'Whose logo is this?', lines: [`🖼️ ${b.look}.`, `💡 ${b.fact}.`] }
      : {
          prompt: typed ? 'Type the name of this company or brand' : 'Whose logo is this?',
          mark: {
            ...seen,
            ...(look === 'hidden' ? { cover: hide(rand, b, d) } : {}),
            ...(look === 'missing' ? { gaps: rub(rand, b, d) } : {}),
          },
        };
  const base = {
    label: `${topic.emoji} ${topic.title}`,
    view,
    revealMark: whole,
    explain: `${b.name}. ${b.fact}.`,
    // Harder brands are worth more, and so is a logo you can't fully see.
    weight: (b.fame === 3 ? 1.25 : 1) * (look === 'whole' ? 1 : 1.2) * (typed ? 1.3 : 1),
  };
  if (typed)
    return {
      ...base,
      kind: 'text',
      answer: b.accepts,
      typos: d !== 'impossible',
      placeholder: 'Company or brand',
      limitMs: byLevel(d, 0, 0, 40_000, 30_000, 24_000, 18_000),
    };
  // Easy levels mix in other kinds of business; harder ones offer only rivals.
  const rivals = [
    ...LOGO_BRANDS.filter((x) => x.topic === b.topic && x.slug !== b.slug).map((x) => x.name),
    ...LOGO_DECOYS[b.topic],
  ];
  const others = LOGO_BRANDS.filter((x) => x.topic !== b.topic && x.fame === 1).map((x) => x.name);
  const wrong = byLevel(d, 2, 3, 3, 4, 5, 5);
  const near = byLevel(d, 1, 2, 3, 4, 5, 5);
  const picked = shuffle(rivals, rand).slice(0, near);
  const rest = shuffle(others, rand).filter((n) => !picked.includes(n));
  const names = shuffle([b.name, ...picked, ...rest.slice(0, wrong - near)], rand);
  return {
    ...base,
    kind: 'choice',
    options: names.map((label) => ({ label })),
    answer: names.indexOf(b.name),
  };
}

const LOOKS: Look[] = ['whole', 'hidden', 'missing', 'clues'];

function logoRules(game: string, mode: LogoMode, topic: string | null): BrainRules {
  return puzzleRules(game, (rand, d) => {
    const pool = LOGO_BRANDS.filter((b) => !topic || b.topic === topic).map((b) => ({
      ...b,
      tier: b.fame,
    }));
    const sprint = mode === 'sprint';
    const count = sprint ? 60 : Math.min(pool.length, byLevel(d, 8, 10, 12, 12, 15, 15));
    const items = shuffle(fromPool(rand, pool, d, count), rand).map((b, i) =>
      item(
        rand,
        b,
        d,
        mode === 'mixed'
          ? LOOKS[i % LOOKS.length]!
          : mode === 'hidden' || mode === 'missing' || mode === 'clues'
            ? mode
            : 'whole',
        mode === 'type',
      ),
    );
    return {
      items,
      cfg: sprint
        ? {
            limitMs: 0,
            suddenDeath: false,
            totalMs: byLevel(d, 90, 75, 60, 60, 50, 45) * 1000,
          }
        : {},
    };
  }) as unknown as BrainRules;
}

const RIGHTS =
  'Logos belong to their owners. They are shown only to ask whose they are; none of the companies is a partner of SampConnect.';

const common = {
  category: 'trivia' as const,
  modes: ['solo' as const],
  players: { min: 1, max: 1 },
  difficulty: true,
  genres: ['trivia' as const, 'brain' as const],
  resumable: true,
  addedAt: '2026-12-27',
  arena: 'logos' as const,
};

export const LOGO_BRAIN_GAMES: BrainGame[] = [
  {
    ...common,
    id: 'brain-logo',
    title: 'Logo Challenge',
    emoji: '🏷️',
    blurb: `Whose logo is it? ${LOGO_BRANDS.length} famous brands and seven ways to play.`,
    minutes: '3',
    colors: ['#0F172A', '#F59E0B'],
    howTo: [
      'Look at the logo and choose or type the company or brand it belongs to.',
      'Hard and up offer only rivals as answers. Expert and Impossible take the colour away.',
      'Impossible ends at the first mistake, and typed names must be exact.',
      RIGHTS,
    ],
    tags: ['logo', 'logos', 'brand', 'company', 'quiz'],
    skills: ['Observation', 'General knowledge'],
    solo: 'brain-logo',
    also: ['knowledge', 'attention'],
    featured: true,
    daily: true,
    variants: LOGO_MODES.map((m) => ({ ...m })),
  },
  {
    ...common,
    id: 'brain-logo-topic',
    title: 'Logos by Industry',
    emoji: '🏭',
    blurb: 'Pick a kind of business: cars, banks, apps, airlines and more.',
    minutes: '3',
    colors: ['#1E3A8A', '#22D3EE'],
    howTo: [
      'Choose a kind of business, then name each logo.',
      'Every question mixes whole, hidden and broken logos of that business.',
      'Wrong answers cost points, so do not guess wildly.',
      RIGHTS,
    ],
    tags: ['logo', 'logos', 'brand', 'company', 'industry'],
    skills: ['Observation', 'General knowledge'],
    solo: 'brain-logo-topic',
    also: ['knowledge'],
    variants: LOGO_TOPICS.map((t) => ({
      id: t.id,
      title: t.title,
      emoji: t.emoji,
      blurb: `${LOGO_BRANDS.filter((b) => b.topic === t.id).length} logos.`,
    })),
  },
];

/** Rules by id; without a variant the first one plays. */
export const LOGO_BRAIN_RULES: Readonly<Record<string, BrainRules>> = Object.fromEntries([
  ['brain-logo', logoRules('brain-logo', 'mixed', null)],
  ...LOGO_MODES.map((m) => [`brain-logo/${m.id}`, logoRules('brain-logo', m.id, null)]),
  ['brain-logo-topic', logoRules('brain-logo-topic', 'mixed', LOGO_TOPICS[0].id)],
  ...LOGO_TOPICS.map((t) => [
    `brain-logo-topic/${t.id}`,
    logoRules('brain-logo-topic', 'mixed', t.id),
  ]),
]);
