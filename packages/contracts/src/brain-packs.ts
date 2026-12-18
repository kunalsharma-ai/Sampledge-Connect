/**
 * Content packs (docs/brain-arena.md → Content packs): the workspace owner (or an admin they
 * allow) writes their own quiz questions or typing passages for the Brain Arena.
 *
 * - Every pack starts as a draft. Only a person pressing Publish makes it playable, so content
 *   from any source (typed, imported, or drafted by an AI assistant) is never published on its
 *   own. `source` records where a draft came from and is shown to reviewers.
 * - Publishing freezes a numbered version. Runs are scored against that exact version: the rules
 *   id is `brain-orgquiz/<packId>-v<version>`, and the server loads the version from its own
 *   workspace before replaying a run (a pack id from another workspace is refused).
 * - The rules are the same pure engines as the maths games (choice questions with clocks and
 *   explanations) and Typing Master (WPM, accuracy, paste and speed checks).
 */
import { z } from 'zod';
import type { BrainGame, BrainOverview, BrainRules } from './brain-arena.js';
import { fixedQuestionRules, type MathQuestion, type MathRoundState } from './brain-math.js';
import { customTypingState, typingRules, type TypingState } from './brain-typing.js';
import { seededRandom, shuffle } from './games-rules.js';
import { byLevel, type Difficulty } from './games-solo.js';

export const PACK_KINDS = ['quiz', 'typing'] as const;
export type PackKind = (typeof PACK_KINDS)[number];
export const PACK_SOURCES = ['manual', 'import', 'ai'] as const;
export type PackSource = (typeof PACK_SOURCES)[number];

export const PackQuizItemSchema = z
  .object({
    q: z.string().trim().min(3).max(300),
    choices: z.array(z.string().trim().min(1).max(120)).min(2).max(6),
    answer: z.number().int().min(0),
    explain: z.string().trim().max(400).default(''),
  })
  .refine((x) => x.answer < x.choices.length, { message: 'Pick the right answer' })
  .refine((x) => new Set(x.choices.map((c) => c.toLowerCase())).size === x.choices.length, {
    message: 'Answers must be different',
  });
export type PackQuizItem = z.infer<typeof PackQuizItemSchema>;
export const PackTypingItemSchema = z.object({ text: z.string().trim().min(20).max(1500) });
export type PackTypingItem = z.infer<typeof PackTypingItemSchema>;

export const SavePackRequestSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('quiz'),
    title: z.string().trim().min(2).max(80),
    description: z.string().trim().max(300).default(''),
    source: z.enum(PACK_SOURCES).default('manual'),
    items: z.array(PackQuizItemSchema).max(200),
  }),
  z.object({
    kind: z.literal('typing'),
    title: z.string().trim().min(2).max(80),
    description: z.string().trim().max(300).default(''),
    source: z.enum(PACK_SOURCES).default('manual'),
    /** Test length in seconds. */
    secs: z.number().int().min(15).max(600).default(60),
    items: z.array(PackTypingItemSchema).max(100),
  }),
]);
export type SavePackRequest = z.infer<typeof SavePackRequestSchema>;

/** Fewest items a pack needs before it can be published. */
export const PACK_MIN_ITEMS: Record<PackKind, number> = { quiz: 5, typing: 1 };

export type PackStatus = 'draft' | 'published' | 'archived';
/** What players get: one frozen version. */
export interface PublishedPack {
  id: string;
  version: number;
  kind: PackKind;
  title: string;
  description: string;
  secs: number;
  items: PackQuizItem[] | PackTypingItem[];
}
/** What the content screen shows owners. */
export interface PackSummary {
  id: string;
  kind: PackKind;
  title: string;
  description: string;
  source: PackSource;
  status: PackStatus;
  /** The draft differs from the published version. */
  changed: boolean;
  items: number;
  version: number | null;
  publishedAt: string | null;
  publishedBy: string | null;
  updatedAt: string;
  plays: number;
}
export interface PackDetail extends PackSummary {
  draft: SavePackRequest;
}

export const PACK_GAME = { quiz: 'brain-orgquiz', typing: 'brain-orgtyping' } as const;
export const PACK_VARIANT_PATTERN = '[0-9a-f]{24}-v\\d{1,4}';
export const packVariant = (id: string, version: number) => `${id}-v${version}`;
export function parsePackVariant(v: string | null): { id: string; version: number } | null {
  const m = /^([0-9a-f]{24})-v(\d{1,4})$/.exec(v ?? '');
  return m ? { id: m[1]!, version: Number(m[2]) } : null;
}

/**
 * Published packs loaded on this device or server, by variant. The server loads a pack from its
 * workspace right before it starts or replays a run, so a stale entry can never be used there.
 */
const packs = new Map<string, PublishedPack>();
export function registerBrainPack(p: PublishedPack) {
  packs.set(packVariant(p.id, p.version), p);
  if (packs.size > 500) packs.delete(packs.keys().next().value!);
}
export const brainPackOf = (variant: string | null) => packs.get(variant ?? '') ?? null;

/** Quiz questions for one run: a seeded selection, choices shuffled per question. */
function quizQuestions(p: PublishedPack, seed: number, d: Difficulty): MathQuestion[] {
  const r = seededRandom(seed);
  const items = shuffle([...(p.items as PackQuizItem[])], r);
  const n = Math.min(items.length, byLevel(d, 5, 8, 10, 12, 15, 15));
  return items.slice(0, n).map((x) => {
    const order = shuffle(
      x.choices.map((_, i) => i),
      r,
    );
    return {
      kind: 'choice',
      prompt: x.q,
      label: p.title,
      choices: order.map((i) => x.choices[i]!),
      answer: order.indexOf(x.answer),
      explain: x.explain || `The answer is ${x.choices[x.answer]}.`,
    };
  });
}

const ruleCache = new Map<string, BrainRules>();
/** Rules for a pack game's variant, when that pack version is loaded here. */
export function packRules(game: string, variant: string | null): BrainRules | null {
  if (game !== PACK_GAME.quiz && game !== PACK_GAME.typing) return null;
  const p = brainPackOf(variant);
  if (!p || PACK_GAME[p.kind] !== game) return null;
  const key = `${game}/${variant}`;
  let r = ruleCache.get(key);
  if (!r) {
    if (p.kind === 'quiz') {
      r = fixedQuestionRules(
        game,
        variant!,
        (d) => byLevel(d, 40, 30, 25, 20, 15, 10),
        (seed, d) => quizQuestions(p, seed, d),
      ) as BrainRules<MathRoundState> as BrainRules;
    } else {
      const base = typingRules(null);
      r = {
        ...base,
        create: (seed, d): TypingState => {
          const r2 = seededRandom(seed);
          const texts = shuffle(
            (p.items as PackTypingItem[]).map((x) => x.text),
            r2,
          );
          // Enough text for a very fast typist over the whole test.
          let text = texts.join(' ');
          while (text.length < p.secs * 22) text += ` ${texts.join(' ')}`;
          return { ...customTypingState(text, p.secs, d), custom: false };
        },
      } as BrainRules;
    }
    ruleCache.set(key, r);
  }
  return r;
}

const packGame = (x: Partial<BrainGame> & Pick<BrainGame, 'id' | 'title' | 'emoji'>): BrainGame =>
  ({
    category: 'brain',
    modes: ['solo'],
    players: { min: 1, max: 1 },
    difficulty: true,
    tags: ['company', 'custom'],
    solo: x.id,
    variantPattern: PACK_VARIANT_PATTERN,
    ...x,
  }) as BrainGame;

/** The two games that play published packs (listed only when a pack is published). */
export const PACK_BRAIN_GAMES: BrainGame[] = [
  packGame({
    id: PACK_GAME.quiz,
    title: 'Company Quiz',
    emoji: '🏢',
    blurb: 'Questions written by your workspace: products, policies, culture and more.',
    arena: 'knowledge',
    skills: ['Company knowledge'],
    minutes: '2-5',
    colors: ['#0EA5E9', '#6366F1'],
    howTo: [
      'Pick one of the quizzes your workspace published.',
      'Choose the right answer before each question’s clock runs out.',
      'Wrong answers show the explanation your workspace wrote.',
      'Impossible: one wrong answer ends the round.',
    ],
  }),
  packGame({
    id: PACK_GAME.typing,
    title: 'Company Typing Test',
    emoji: '📝',
    blurb: 'Typing tests on passages your workspace wrote, scored like Typing Master.',
    arena: 'typing',
    skills: ['Speed', 'Accuracy'],
    minutes: '1-10',
    colors: ['#0F766E', '#7C3AED'],
    howTo: [
      'Pick one of the passages your workspace published.',
      'The clock starts with your first key. Type the highlighted text.',
      'Net WPM counts only correct characters; pasting isn’t counted.',
    ],
  }),
];

/** Arena games hidden for a person: switched off by the owner, or a pack game with no pack yet. */
export function arenaHiddenGames(
  data: Pick<BrainOverview, 'disabledGames' | 'packs'>,
): Set<string> {
  const out = new Set(data.disabledGames);
  for (const kind of PACK_KINDS)
    if (!data.packs.some((p) => p.kind === kind)) out.add(PACK_GAME[kind]);
  return out;
}

/** The published packs a pack game can play (as variants), or null for other games. */
export function arenaPackChoices(data: Pick<BrainOverview, 'packs'>, gameId: string) {
  const kind = PACK_KINDS.find((k) => PACK_GAME[k] === gameId);
  if (!kind) return null;
  return data.packs
    .filter((p) => p.kind === kind)
    .map((p) => ({ ...p, variant: packVariant(p.id, p.version) }));
}
