/**
 * Brain & Skills Arena: Language, Vocabulary & Knowledge (Kunal's brief section 8). Eight new
 * games; Vocabulary builder (Word power), Word scramble and the General knowledge, Science,
 * History, Technology and Business quizzes already exist in the Games hub and are listed in the
 * arena as they are. English only for now. docs/brain-arena-games.md.
 */
import {
  puzzleRules,
  byLevel,
  choices,
  difficultyRank,
  fromPool,
  pickOne,
  randInt,
  shuffle,
  type AsmlRow,
  type PuzzleItem,
} from './brain-kit.js';
import {
  ASSOCIATIONS,
  GRAMMAR,
  SENTENCES,
  SPELLINGS,
  VOCAB_BANK,
  type ChoiceQ,
} from './brain-language-content.js';
import { RECALL_WORDS } from './brain-memory.js';
import { commonWords } from './games-words.js';

const fromChoice = (
  label: string,
  x: ChoiceQ,
  rand: () => number,
  prompt?: string,
): PuzzleItem => ({
  label,
  view: { prompt: prompt ?? x.q, lines: prompt ? [x.q] : undefined },
  kind: 'choice',
  ...choices(rand, x.a, x.w),
  explain: x.why,
  weight: 0.8 + x.tier * 0.15,
});

// ------------------------------------------------------------------ Word finder

const wordfinder = puzzleRules('brain-wordfinder', (rand, d) => {
  const r = difficultyRank(d);
  const items = fromPool(rand, VOCAB_BANK, d, 10).map((v): PuzzleItem => {
    const w = v.word.toUpperCase();
    // Fewer letters shown on harder levels; Impossible shows only the length.
    const show = new Set<number>(r >= 5 ? [] : r >= 3 ? [0] : [0, w.length - 1]);
    if (r <= 1) show.add(Math.floor(w.length / 2));
    const pattern = [...w].map((c, i) => (show.has(i) ? c : '_')).join(' ');
    return {
      label: 'Word finder',
      view: {
        prompt: `Find the word: “${v.def}”`,
        hero: { text: pattern, bg: '#FFFBEB', fg: '#78350F' },
        lines: [`${w.length} letters`],
      },
      kind: 'text',
      answer: [v.word],
      placeholder: 'Type the word',
      explain: `${v.word}: ${v.def}. “${v.ex}”`,
    };
  });
  return { items, cfg: { limitMs: byLevel(d, 0, 0, 45_000, 35_000, 30_000, 25_000) } };
});

// ------------------------------------------------------------------ Spell check (right or wrong?)

const spellcheck = puzzleRules('brain-spellcheck', (rand, d) => {
  const items = fromPool(rand, SPELLINGS, d, 14).map((s): PuzzleItem => {
    const ok = rand() < 0.5;
    const shown = ok ? s.ok : pickOne(rand, s.bad);
    return {
      label: 'Spell check',
      view: {
        prompt: 'Is this spelled correctly?',
        hero: { text: shown, bg: '#F0F9FF', fg: '#0C4A6E' },
      },
      kind: 'choice',
      options: [{ label: '✓ Correct' }, { label: '✗ Wrong' }],
      answer: ok ? 0 : 1,
      explain: ok ? `Yes: ${s.ok}. ${s.tip}` : `It’s spelled ${s.ok}. ${s.tip}`,
    };
  });
  return { items, cfg: { limitMs: byLevel(d, 0, 8000, 6000, 5000, 4000, 3000), winShare: 0.75 } };
});

// ------------------------------------------------------------------ Correct spelling finder

const spelling = puzzleRules('brain-spelling', (rand, d) => ({
  items: fromPool(rand, SPELLINGS, d, 10).map((s): PuzzleItem => ({
    label: 'Correct spelling',
    view: { prompt: 'Which one is spelled correctly?' },
    kind: 'choice',
    ...choices(rand, s.ok, s.bad),
    explain: `${s.ok}. ${s.tip}`,
  })),
}));

// ------------------------------------------------------------------ Synonyms and antonyms

const synonyms = puzzleRules('brain-synonyms', (rand, d) => {
  const pool = fromPool(
    rand,
    VOCAB_BANK.filter((v) => v.ant),
    d,
    12,
  );
  const items = pool.map((v, k): PuzzleItem => {
    const same = k % 2 === 0;
    const right = same ? v.syn : v.ant!;
    // Decoys: words from other entries that are not related to this one.
    const related = new Set([v.word, v.syn, v.ant]);
    const others = shuffle(
      VOCAB_BANK.filter(
        (o) => !related.has(o.word) && !related.has(o.syn) && !related.has(o.ant ?? ''),
      ).flatMap((o) => [o.syn, o.word]),
      rand,
    );
    const decoys = same ? [v.ant!, ...others] : [v.syn, ...others];
    return {
      label: same ? 'Synonym' : 'Antonym',
      view: {
        prompt: same
          ? `Which word means the SAME as “${v.word}”?`
          : `Which word means the OPPOSITE of “${v.word}”?`,
      },
      kind: 'choice',
      ...choices(
        rand,
        right,
        decoys.filter((x) => x !== right),
      ),
      explain: `${v.word} (${v.def}): same as ${v.syn}, opposite of ${v.ant}.`,
    };
  });
  return { items };
});

// ------------------------------------------------------------------ Missing letters

/** Words whose blanks have exactly one answer in the common-word list. */
export function missingItem(rand: () => number, r: number): PuzzleItem {
  for (let tries = 0; tries < 500; tries++) {
    const word = pickOne(rand, RECALL_WORDS).toUpperCase();
    if (word.length > 7 || word.length < 4) continue;
    const blanks = Math.min(word.length - 2, r <= 1 ? 1 : r <= 3 ? 2 : 3);
    const spots = shuffle(
      [...word].map((_, i) => i),
      rand,
    ).slice(0, blanks);
    const pattern = [...word].map((c, i) => (spots.includes(i) ? '_' : c));
    const re = new RegExp(`^${pattern.map((c) => (c === '_' ? '[A-Z]' : c)).join('')}$`);
    const fits = commonWords(word.length).filter((w) => re.test(w));
    if (fits.length !== 1 || fits[0] !== word) continue;
    return {
      label: 'Missing letters',
      view: {
        prompt: `Fill in the missing letter${blanks > 1 ? 's' : ''}`,
        hero: { text: pattern.join(' '), bg: '#F5F3FF', fg: '#4C1D95' },
      },
      kind: 'text',
      answer: [word],
      placeholder: 'Type the whole word',
      explain: `${word}: the only common word that fits.`,
    };
  }
  throw new Error('No missing-letter word found');
}
const missing = puzzleRules('brain-missingletters', (rand, d) => ({
  items: Array.from({ length: 10 }, () => missingItem(rand, difficultyRank(d))),
  cfg: { limitMs: byLevel(d, 0, 0, 30_000, 25_000, 20_000, 15_000) },
}));

// ------------------------------------------------------------------ Written ones

const sentences = puzzleRules('brain-sentences', (rand, d) => ({
  items: fromPool(rand, SENTENCES, d, 10).map((x) =>
    fromChoice('Sentence completion', x, rand, 'Pick the word that fits best'),
  ),
}));
const grammar = puzzleRules('brain-grammar', (rand, d) => ({
  items: fromPool(rand, GRAMMAR, d, 10).map((x) => fromChoice('Grammar', x, rand)),
  cfg: { limitMs: byLevel(d, 0, 0, 40_000, 30_000, 25_000, 20_000) },
}));
const association = puzzleRules('brain-association', (rand, d) => ({
  items: fromPool(rand, ASSOCIATIONS, d, 10).map((x) =>
    fromChoice('Word association', x, rand, 'Which word joins all three?'),
  ),
}));

void randInt;

export const LANGUAGE_RULES = {
  'brain-wordfinder': wordfinder,
  'brain-spellcheck': spellcheck,
  'brain-spelling': spelling,
  'brain-synonyms': synonyms,
  'brain-missingletters': missing,
  'brain-sentences': sentences,
  'brain-grammar': grammar,
  'brain-association': association,
};

export const LANGUAGE_CATALOGUE: AsmlRow[] = [
  [
    'language',
    'brain-wordfinder',
    'Word finder',
    '🔎',
    'Find the word from its meaning.',
    ['#B45309', '#F59E0B'],
    ['Read the meaning and the letter pattern.', 'Type the word.'],
    ['vocabulary'],
    { featured: true },
  ],
  [
    'language',
    'brain-spellcheck',
    'Spell check challenge',
    '✅',
    'Right or wrong? Decide fast.',
    ['#0369A1', '#38BDF8'],
    ['A word appears.', 'Say whether it is spelled correctly.'],
    ['spelling'],
    { minutes: '1-2 min' },
  ],
  [
    'language',
    'brain-spelling',
    'Correct spelling finder',
    '🖊️',
    'Pick the one correct spelling.',
    ['#1E40AF', '#818CF8'],
    ['Four spellings, one is right.'],
    ['spelling'],
  ],
  [
    'language',
    'brain-synonyms',
    'Synonyms & antonyms',
    '🔄',
    'Same meaning or opposite?',
    ['#065F46', '#2DD4BF'],
    ['Read whether you need the SAME or the OPPOSITE.', 'Pick the word.'],
    ['vocabulary'],
  ],
  [
    'language',
    'brain-missingletters',
    'Missing letters',
    '🔡',
    'Fill the gaps to make the word.',
    ['#5B21B6', '#C084FC'],
    ['Some letters are missing.', 'Type the whole word: only one common word fits.'],
    ['spelling', 'vocabulary'],
  ],
  [
    'language',
    'brain-sentences',
    'Sentence completion',
    '✍️',
    'Pick the word that fits the sentence.',
    ['#9A3412', '#FB923C'],
    ['Read the whole sentence.', 'Pick the best word.'],
    ['reading', 'vocabulary'],
  ],
  [
    'language',
    'brain-grammar',
    'Grammar challenge',
    '📐',
    'Fix the sentence.',
    ['#334155', '#64748B'],
    ['Pick the correct sentence or word.', 'Each answer explains the rule.'],
    ['grammar'],
  ],
  [
    'language',
    'brain-association',
    'Word association',
    '🔗',
    'One word joins all three.',
    ['#BE123C', '#FB7185'],
    ['Find the word that makes a new word with each of the three.'],
    ['wordplay'],
  ],
];
