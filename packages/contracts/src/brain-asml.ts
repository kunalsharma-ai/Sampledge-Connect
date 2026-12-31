/**
 * Brain & Skills Arena, sections 5-8 of Kunal's brief (Attention, Logic & Tricky questions,
 * Memory, Language & Knowledge): the catalogue and the rules by id. The arena shell
 * (brain-registry.ts) lists these; docs/brain-arena-games.md.
 */
import { ATTENTION_RULES } from './brain-attention.js';
import { MEMORY_RULES } from './brain-memory.js';
import { LOGIC_CATALOGUE, LOGIC_RULES } from './brain-logic.js';
import { LANGUAGE_CATALOGUE, LANGUAGE_RULES } from './brain-language.js';
import { CENTER_KIT_CATALOGUE, CENTER_KIT_RULES } from './brain-center.js';
import { MIND_CATALOGUE, MIND_RULES } from './brain-mind.js';
import type { BrainCategoryId, BrainGame } from './brain-arena.js';
import type { SoloRules } from './games-solo.js';
export type { PuzzleState } from './brain-kit.js';

type AsmlArena = BrainCategoryId;
type AsmlGame = BrainGame;

export const BRAIN_ASML_RULES = {
  ...ATTENTION_RULES,
  ...MEMORY_RULES,
  ...LOGIC_RULES,
  ...LANGUAGE_RULES,
  ...MIND_RULES,
  ...CENTER_KIT_RULES,
} satisfies Record<string, SoloRules & { stats(s: unknown): Record<string, number> }>;

const ONE = { min: 1, max: 1 };
const ADDED = '2026-12-18';
const game = (
  arena: AsmlArena,
  id: keyof typeof BRAIN_ASML_RULES,
  title: string,
  emoji: string,
  blurb: string,
  colors: [string, string],
  howTo: string[],
  skills: string[],
  extra: Partial<AsmlGame> = {},
): AsmlGame => ({
  id,
  title,
  emoji,
  blurb,
  category: arena === 'language' || arena === 'knowledge' ? 'trivia' : 'brain',
  modes: ['solo'],
  players: ONE,
  minutes: '2-4',
  difficulty: true,
  colors,
  howTo,
  tags: [arena, ...skills],
  solo: id,
  resumable: true,
  addedAt: ADDED,
  genres:
    arena === 'language' || arena === 'knowledge'
      ? ['word', 'trivia']
      : arena === 'memory'
        ? ['memory', 'brain']
        : ['brain'],
  arena,
  skills,
  ...extra,
});

export const BRAIN_ASML_GAMES: AsmlGame[] = [
  // ---------------------------------------------------------------- 5. Attention & observation
  game(
    'attention',
    'brain-differences',
    'Find the difference',
    '🔍',
    'Two pictures, a few changes. Spot them all.',
    ['#0EA5E9', '#22D3EE'],
    [
      'Compare the right picture with the original.',
      'Tap every square that changed.',
      'Slips are limited; on Impossible there are none.',
    ],
    ['observation', 'focus'],
    { featured: true },
  ),
  game(
    'attention',
    'brain-hidden',
    'Spot the hidden object',
    '🕵️',
    'Find every hidden object in a busy scene.',
    ['#0F766E', '#14B8A6'],
    ['Find all the objects named at the top.', 'From Hard on, lookalikes try to fool you.'],
    ['observation', 'scanning'],
  ),
  game(
    'attention',
    'brain-numfinder',
    'Number finder',
    '🔢',
    'Tap the numbers in order as fast as you can.',
    ['#2563EB', '#7C3AED'],
    ['Find 1, then 2, then 3… in the grid.', 'Impossible: 7 × 7 and backwards.'],
    ['visual search', 'speed'],
  ),
  game(
    'attention',
    'brain-stroop',
    'Colour attention',
    '🎨',
    'The word says one colour, the ink shows another.',
    ['#DB2777', '#F59E0B'],
    [
      'Answer what is asked: the INK colour or what the word SAYS.',
      'From Hard the question switches.',
    ],
    ['inhibition', 'focus'],
    { minutes: '1-2' },
  ),
  game(
    'attention',
    'brain-focus',
    'Focus master',
    '🎯',
    'Count one picture in a fast stream of flashes.',
    ['#7C2D12', '#EA580C'],
    ['Watch the flashes.', 'Count how often the target appears.'],
    ['sustained attention'],
  ),
  game(
    'attention',
    'brain-nextpattern',
    'Pattern recognition',
    '🔮',
    'What comes next in the sequence?',
    ['#4F46E5', '#06B6D4'],
    ['Find the rule behind the row.', 'Pick the next shape, arrow or colour.'],
    ['patterns', 'reasoning'],
  ),
  game(
    'attention',
    'brain-counting',
    'Object counting',
    '🧮',
    'Count one kind of object among many.',
    ['#65A30D', '#16A34A'],
    [
      'Count the kind asked for.',
      'Expert asks for differences; Impossible hides the picture after 4 s.',
    ],
    ['counting', 'observation'],
  ),
  game(
    'attention',
    'brain-visualmem',
    'Visual memory test',
    '📸',
    'Remember a scene, then spot what changed.',
    ['#9333EA', '#C026D3'],
    ['Study the picture.', 'Tap the one square that changed.'],
    ['visual memory', 'observation'],
  ),
  game(
    'reaction',
    'brain-gonogo',
    'Reaction & attention',
    '🚦',
    'Tap only on green. Ignore everything else.',
    ['#15803D', '#DC2626'],
    ['Tap (or press Space) when 🟢 shows.', 'Wrong taps cost points.'],
    ['reaction', 'impulse control'],
    { minutes: '1' },
  ),
  game(
    'attention',
    'brain-flanker',
    'Distraction control',
    '🧭',
    'Which way does the middle arrow point?',
    ['#0369A1', '#F97316'],
    ['Ignore the arrows around it.', 'Expert and up: an orange card means answer the opposite.'],
    ['selective attention', 'inhibition'],
    { minutes: '1-2' },
  ),

  // ---------------------------------------------------------------- 7. Memory & intelligence
  game(
    'memory',
    'brain-digits',
    'Number memory',
    '🔟',
    'Remember longer and longer numbers.',
    ['#1E3A8A', '#6366F1'],
    ['A number shows for a moment.', 'Type it. Each round adds a digit.'],
    ['working memory'],
    { featured: true },
  ),
  game(
    'memory',
    'brain-picmem',
    'Picture memory',
    '🖼️',
    'Which pictures were there?',
    ['#BE185D', '#F472B6'],
    ['Study a row of pictures.', 'Say which one was (or wasn’t) in it.'],
    ['recognition'],
  ),
  game(
    'memory',
    'brain-wordrecall',
    'Word recall',
    '📝',
    'Remember a list of words, then find them.',
    ['#A16207', '#FACC15'],
    ['Read the list.', 'Tap all the words you saw among the new ones.'],
    ['verbal memory'],
  ),
  game(
    'memory',
    'brain-patternmem',
    'Pattern memory',
    '🟪',
    'Remember which squares lit up.',
    ['#5B21B6', '#A78BFA'],
    ['Squares light up for a moment.', 'Tap the same squares.'],
    ['visual memory'],
  ),
  game(
    'memory',
    'brain-spatial',
    'Spatial memory',
    '🧱',
    'Remember the order squares light up.',
    ['#0F172A', '#475569'],
    ['Watch the squares flash one by one.', 'Tap them in the same order.'],
    ['spatial memory'],
  ),
  game(
    'memory',
    'brain-sound',
    'Sound recognition',
    '🎵',
    'Two tunes: the same or different?',
    ['#312E81', '#7C3AED'],
    [
      'Listen to a short tune.',
      'Then say whether the second one is the same.',
      'Turn your sound on.',
    ],
    ['auditory memory'],
  ),
  game(
    'memory',
    'brain-arrange',
    'Object arrangement',
    '🧸',
    'Put the objects back in their order.',
    ['#C2410C', '#FB923C'],
    ['Remember the row.', 'Tap the mixed objects in the original order.'],
    ['sequence memory'],
  ),
  game(
    'memory',
    'brain-reverse',
    'Reverse sequence',
    '🔁',
    'Remember it, then say it backwards.',
    ['#047857', '#34D399'],
    ['Numbers (and later letters) flash one by one.', 'Type them backwards.'],
    ['working memory'],
  ),
  game(
    'memory',
    'brain-position',
    'Remember the position',
    '📍',
    'Where was it?',
    ['#B91C1C', '#F87171'],
    ['Study where everything is.', 'Tap where the asked object was.'],
    ['spatial memory'],
  ),
  game(
    'memory',
    'brain-rapid',
    'Rapid recall',
    '⚡',
    'A flash, then pick what you saw.',
    ['#CA8A04', '#F97316'],
    ['A picture and a number flash.', 'Pick the exact pair.'],
    ['speed', 'recognition'],
    { minutes: '1-2' },
  ),

  ...[...LOGIC_CATALOGUE, ...LANGUAGE_CATALOGUE, ...MIND_CATALOGUE, ...CENTER_KIT_CATALOGUE].map(
    (row) =>
      game(
        row[0] as AsmlArena,
        row[1] as keyof typeof BRAIN_ASML_RULES,
        row[2],
        row[3],
        row[4],
        row[5],
        row[6],
        row[7],
        row[8] as Partial<AsmlGame>,
      ),
  ),
];

/** Games that already exist in the Games hub and also belong in these arena sections (no copies). */
export const BRAIN_ASML_REUSED: readonly { arena: AsmlArena; id: string }[] = [
  { arena: 'memory', id: 'sequence' },
  { arena: 'memory', id: 'memory' },
  { arena: 'attention', id: 'oddone' },
  { arena: 'language', id: 'vocab' },
  { arena: 'language', id: 'scramble' },
  { arena: 'knowledge', id: 'trivia-general' },
  { arena: 'knowledge', id: 'trivia-science' },
  { arena: 'knowledge', id: 'trivia-history' },
  { arena: 'knowledge', id: 'trivia-technology' },
  { arena: 'knowledge', id: 'trivia-business' },
];
