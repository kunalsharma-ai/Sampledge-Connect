/**
 * Typing Master (Brain & Skills Arena → Typing, docs/brain-arena.md).
 *
 * Variant = `<language>-<mode>-<seconds>` (e.g. `en-words-60`): 8 languages, 5 modes, 15 s to
 * 10 min. Each key press is one logged action `{t, k}` (one character) or `{t, b: 1}`
 * (backspace); the clock starts at the first key. The server replays the keys with these rules,
 * so WPM and accuracy are measured, never reported. Pasted text (many keys at once) and speeds
 * no person can type are refused.
 *
 * Levels change the text (word length, capitals, punctuation) and the bar to pass. Expert can
 * only correct inside the current word; Impossible has no backspace and ends at the 5th
 * uncorrected mistake.
 */
import { GameMoveError, seededRandom } from './games-rules.js';
import { byLevel, type Difficulty } from './games-solo.js';
import type { Scene } from './games-scene.js';
import type { BrainGame, BrainRules } from './brain-arena.js';
import {
  TYPING_LANGUAGES,
  TYPING_PUNCTUATION,
  TYPING_SENTENCES,
  TYPING_WORDS,
  type TypingLanguage,
} from './brain-typing-content.js';

export const TYPING_MODES = [
  { id: 'words', title: 'Random words', emoji: '🔀' },
  { id: 'sentences', title: 'Sentences', emoji: '💬' },
  { id: 'paragraph', title: 'Paragraph', emoji: '📄' },
  { id: 'numbers', title: 'Numbers', emoji: '🔢' },
  { id: 'punctuation', title: 'Punctuation', emoji: '❗' },
] as const;
export type TypingMode = (typeof TYPING_MODES)[number]['id'];
/** Preset lengths (seconds); any length from 15 s to 10 min is allowed (Custom). */
export const TYPING_DURATIONS = [30, 60, 120, 300] as const;
export const TYPING_MIN_SECS = 15;
export const TYPING_MAX_SECS = 600;

/** Pass mark per level: net words per minute and accuracy %. */
export const TYPING_TARGETS: Record<Difficulty, { wpm: number; accuracy: number }> = {
  beginner: { wpm: 15, accuracy: 85 },
  easy: { wpm: 25, accuracy: 88 },
  medium: { wpm: 35, accuracy: 90 },
  hard: { wpm: 50, accuracy: 93 },
  expert: { wpm: 65, accuracy: 95 },
  impossible: { wpm: 85, accuracy: 97 },
};
/** No person sustains this; a faster run can't be scored. */
export const TYPING_MAX_WPM = 260;
/** Impossible ends at this many uncorrected mistakes. */
export const IMPOSSIBLE_STRIKES = 5;

export interface TypingVariant {
  lang: TypingLanguage;
  mode: TypingMode;
  secs: number;
}
const LANG_IDS = TYPING_LANGUAGES.map((l) => l.id) as readonly string[];
const MODE_IDS = TYPING_MODES.map((m) => m.id) as readonly string[];
export const TYPING_VARIANT_PATTERN = `(?:${LANG_IDS.join('|')})-(?:${MODE_IDS.join('|')})-\\d{2,3}`;

export function parseTypingVariant(v: string | null | undefined): TypingVariant {
  const m = /^([a-z]+)-([a-z]+)-(\d+)$/.exec(v ?? '');
  const lang = (m && LANG_IDS.includes(m[1]!) ? m[1] : 'en') as TypingLanguage;
  const mode = (m && MODE_IDS.includes(m[2]!) ? m[2] : 'words') as TypingMode;
  const n = m ? Number(m[3]) : 60;
  const secs = Math.max(TYPING_MIN_SECS, Math.min(TYPING_MAX_SECS, Number.isFinite(n) ? n : 60));
  return { lang, mode, secs };
}
export const typingVariantId = (v: TypingVariant) => `${v.lang}-${v.mode}-${v.secs}`;

export interface TypingState {
  lang: TypingLanguage;
  mode: TypingMode;
  secs: number;
  level: Difficulty;
  /** The text to type. */
  text: string;
  /** What has been typed so far (same length as the cursor position). */
  typed: string;
  /** Play time of the first key (the clock starts there), null before. */
  startT: number | null;
  lastT: number;
  /** Keys pressed that matched / didn't match the text when pressed. */
  right: number;
  wrong: number;
  backspaces: number;
  /** Correct characters at each whole second since the start (for the speed graph). */
  samples: number[];
  /** Times of the last few keys (paste detection). */
  recent: number[];
  done: boolean;
  /** How it ended: time, text finished, or too many mistakes (Impossible). */
  ended: 'time' | 'text' | 'strikes' | null;
  /** Practice with your own text: never scored. */
  custom?: boolean;
}

// ---------------------------------------------------------------- text

function pick<T>(a: readonly T[], r: () => number): T {
  return a[Math.floor(r() * a.length)]!;
}
function cap(s: string) {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}

/** Words needed so even a 200 WPM typist doesn't run out before the clock. */
const wordsFor = (secs: number) => Math.ceil((secs / 60) * 200) + 20;

function numberToken(r: () => number, level: Difficulty): string {
  const k = Math.floor(r() * byLevel(level, 2, 3, 4, 6, 7, 8));
  switch (k) {
    case 0:
      return String(Math.floor(r() * 100));
    case 1:
      return String(Math.floor(r() * 10_000));
    case 2:
      return `${Math.floor(r() * 900 + 100)}.${String(Math.floor(r() * 100)).padStart(2, '0')}`;
    case 3:
      return `${String(Math.floor(r() * 28) + 1).padStart(2, '0')}/${String(Math.floor(r() * 12) + 1).padStart(2, '0')}/${2000 + Math.floor(r() * 30)}`;
    case 4:
      return `${Math.floor(r() * 90 + 10)}%`;
    case 5:
      return `+${Math.floor(r() * 90 + 10)} ${Math.floor(r() * 90000 + 10000)}`;
    case 6:
      return `${Math.floor(r() * 9 + 1)},${String(Math.floor(r() * 1000)).padStart(3, '0')},${String(Math.floor(r() * 1000)).padStart(3, '0')}`;
    default:
      return `#${Math.floor(r() * 0xffffff)
        .toString(16)
        .padStart(6, '0')
        .toUpperCase()}`;
  }
}

function wordStream(lang: TypingLanguage, level: Difficulty, r: () => number, n: number) {
  const bank = TYPING_WORDS[lang];
  const longShare = byLevel(level, 0, 0.05, 0.2, 0.35, 0.5, 0.65);
  const capShare = byLevel(level, 0, 0, 0.05, 0.12, 0.2, 0.3);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    let x = r() < longShare ? pick(bank.long, r) : pick(bank.short, r);
    // German nouns keep their capital; elsewhere capitals come with the level.
    if (lang !== 'de') x = x.toLowerCase();
    if (r() < capShare) x = cap(x);
    out.push(x);
  }
  return out;
}

function punctuate(words: string[], level: Difficulty, r: () => number) {
  const share = byLevel(level, 0.12, 0.18, 0.25, 0.32, 0.4, 0.5);
  return words.map((x, i) => {
    if (r() >= share) return x;
    const p = pick(TYPING_PUNCTUATION, r);
    if (p === '(' || p === '"') return p === '(' ? `(${x})` : `"${x}"`;
    if (p === "'") return `${x}'s`;
    if (p === '-') return `${x}-${pick(words, r)}`;
    if (p === ')') return x;
    return i === 0 ? cap(x) + p : x + p;
  });
}

/** The text for a test: same seed, level and variant → same text, on every device. */
export function typingText(seed: number, level: Difficulty, v: TypingVariant): string {
  const r = seededRandom(seed);
  const n = wordsFor(v.secs);
  if (v.mode === 'numbers')
    return Array.from({ length: Math.ceil(n * 0.8) }, () => numberToken(r, level)).join(' ');
  if (v.mode === 'sentences' || v.mode === 'paragraph') {
    const all = TYPING_SENTENCES[v.lang];
    const out: string[] = [];
    let words = 0;
    let order: string[] = [];
    while (words < n) {
      if (!order.length) order = [...all].sort(() => r() - 0.5);
      let s = order.pop()!;
      // Beginner sentences without capitals and full stops are gentler.
      if (level === 'beginner') s = s.toLowerCase().replace(/[.,;:!?’'"()]/g, '');
      out.push(s);
      words += s.split(' ').length;
    }
    return v.mode === 'paragraph'
      ? out
          .reduce<string[][]>((acc, s, i) => {
            if (i % 5 === 0) acc.push([]);
            acc[acc.length - 1]!.push(s);
            return acc;
          }, [])
          .map((p) => p.join(' '))
          .join(' ')
      : out.join(' ');
  }
  const words = wordStream(v.lang, level, r, n);
  return (v.mode === 'punctuation' ? punctuate(words, level, r) : words).join(' ');
}

// ---------------------------------------------------------------- numbers

export interface TypingNumbers {
  /** Net words per minute: correct characters / 5 per minute. */
  wpm: number;
  /** Raw words per minute: every typed character / 5 per minute. */
  raw: number;
  /** Correct characters per minute. */
  cpm: number;
  /** Correct key presses / all key presses, 0-100. */
  accuracy: number;
  correctChars: number;
  incorrectChars: number;
  /** Words typed exactly right. */
  words: number;
  mistakePct: number;
  /** Seconds of typing counted. */
  secs: number;
}

/** Live numbers at play time `t` (or at the end when done). */
export function typingNumbers(s: TypingState, t?: number): TypingNumbers {
  let correct = 0;
  for (let i = 0; i < s.typed.length; i++) if (s.typed[i] === s.text[i]) correct++;
  const incorrectNow = s.typed.length - correct;
  let words = 0;
  const parts = s.text.slice(0, s.typed.length).split(' ');
  let at = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!;
    const complete = i < parts.length - 1 || s.typed.length === s.text.length;
    if (complete && s.typed.slice(at, at + p.length) === p) words++;
    at += p.length + 1;
  }
  const endT = s.done ? Math.min(s.lastT, (s.startT ?? 0) + s.secs * 1000) : (t ?? s.lastT);
  const ms = s.startT === null ? 0 : Math.max(1, endT - s.startT);
  const min = ms / 60_000;
  const keys = s.right + s.wrong;
  const r1 = (x: number) => Math.round(x * 10) / 10;
  return {
    wpm: min ? r1(correct / 5 / min) : 0,
    raw: min ? r1(s.typed.length / 5 / min) : 0,
    cpm: min ? Math.round(correct / min) : 0,
    accuracy: keys ? r1((s.right / keys) * 100) : 100,
    correctChars: correct,
    incorrectChars: Math.max(s.wrong, incorrectNow),
    words,
    mistakePct: keys ? r1((s.wrong / keys) * 100) : 0,
    secs: Math.round(ms / 100) / 10,
  };
}

/** Net WPM per second of the test, for the speed graph. */
export function typingTimeline(s: TypingState): { sec: number; wpm: number }[] {
  return s.samples.map((c, i) => ({
    sec: i + 1,
    wpm: Math.round((c / 5 / ((i + 1) / 60)) * 10) / 10,
  }));
}

/** Index where the current word starts (Expert can only correct inside it). */
const wordStart = (s: TypingState) => s.typed.lastIndexOf(' ') + 1;
/** Uncorrected mistakes in the text so far (Impossible's strikes). */
export const typingStrikes = (s: TypingState) => {
  let n = 0;
  for (let i = 0; i < s.typed.length; i++) if (s.typed[i] !== s.text[i]) n++;
  return n;
};

// ---------------------------------------------------------------- rules

function create(seed: number, level: Difficulty, v: TypingVariant): TypingState {
  return {
    lang: v.lang,
    mode: v.mode,
    secs: v.secs,
    level,
    text: typingText(seed, level, v),
    typed: '',
    startT: null,
    lastT: 0,
    right: 0,
    wrong: 0,
    backspaces: 0,
    samples: [],
    recent: [],
    done: false,
    ended: null,
  };
}

/** A practice test on your own text (on the device only; never sent for scoring). */
export function customTypingState(text: string, secs: number, level: Difficulty): TypingState {
  const clean = text.replace(/\s+/g, ' ').trim().slice(0, 20_000);
  return {
    ...create(0, level, { lang: 'en', mode: 'words', secs }),
    text: clean || 'Type your own text here.',
    custom: true,
  };
}

/** Fill whole seconds up to play time `t` with the correct count so far. */
function sample(s: TypingState, t: number) {
  if (s.startT === null) return;
  const upto = Math.min(s.secs, Math.floor((t - s.startT) / 1000));
  if (s.samples.length >= upto) return;
  const correctNow = typingNumbers(s).correctChars;
  while (s.samples.length < upto) s.samples.push(correctNow);
}

function finishAt(s: TypingState, ended: NonNullable<TypingState['ended']>) {
  s.done = true;
  s.ended = ended;
  if (s.startT !== null) {
    const c = typingNumbers(s).correctChars;
    const total = Math.min(s.secs, Math.ceil((s.lastT - s.startT) / 1000));
    while (s.samples.length < total) s.samples.push(c);
  }
}

export function applyTyping(prev: TypingState, a: unknown): TypingState {
  if (prev.done) throw new GameMoveError('The test is over');
  const act = (a ?? {}) as { t?: unknown; k?: unknown; b?: unknown; end?: unknown };
  const t = typeof act.t === 'number' && Number.isFinite(act.t) && act.t >= 0 ? act.t : NaN;
  if (Number.isNaN(t)) throw new GameMoveError('Missing time');
  if (t + 5 < prev.lastT) throw new GameMoveError('Out of order');
  const s: TypingState = {
    ...prev,
    samples: [...prev.samples],
    recent: prev.recent.slice(-7),
  };
  // Time's up: any action after the clock ends the test (the key itself doesn't count).
  if (s.startT !== null && t >= s.startT + s.secs * 1000) {
    s.lastT = s.startT + s.secs * 1000;
    sample(s, s.lastT);
    finishAt(s, 'time');
    return s;
  }
  if (act.end) {
    if (s.startT === null) throw new GameMoveError('Start typing first');
    // Only the clock ends a test; leaving early is recorded as quitting (abandon).
    throw new GameMoveError('The test is still running');
  }
  s.lastT = Math.max(s.lastT, t);
  if (act.b) {
    if (s.level === 'impossible') throw new GameMoveError('No corrections on Impossible');
    if (!s.typed.length) return s;
    if (s.level === 'expert' && s.typed.length <= wordStart(s))
      throw new GameMoveError('On Expert you can only correct the current word');
    s.typed = s.typed.slice(0, -1);
    s.backspaces++;
    sample(s, t);
    return s;
  }
  if (typeof act.k !== 'string' || [...act.k].length !== 1)
    throw new GameMoveError('One key at a time');
  if (s.startT === null) s.startT = t;
  // Paste check: eight keys inside 40 ms is not typing.
  s.recent.push(t);
  if (s.recent.length >= 8 && t - s.recent[s.recent.length - 8]! < 40)
    throw new GameMoveError('Pasted text isn’t counted');
  const expected = s.text[s.typed.length];
  if (act.k === expected) s.right++;
  else s.wrong++;
  s.typed += act.k;
  sample(s, t);
  if (s.typed.length >= s.text.length) finishAt(s, 'text');
  else if (s.level === 'impossible' && typingStrikes(s) >= IMPOSSIBLE_STRIKES)
    finishAt(s, 'strikes');
  return s;
}

export function typingStatus(s: TypingState) {
  const n = typingNumbers(s);
  if (s.done && n.secs >= 5 && n.wpm > TYPING_MAX_WPM)
    throw new GameMoveError('That speed can’t be scored');
  const goal = TYPING_TARGETS[s.level];
  const won = s.done && s.ended !== 'strikes' && n.wpm >= goal.wpm && n.accuracy >= goal.accuracy;
  return {
    done: s.done,
    won,
    // Net WPM × 10, so 72.4 WPM = 724. Accuracy is in the summary and stats.
    score: Math.round(n.wpm * 10),
    summary: `${n.wpm} WPM · ${n.accuracy}% accuracy`,
  };
}

export function typingStats(s: TypingState): Record<string, number> {
  const n = typingNumbers(s);
  return {
    wpm: n.wpm,
    raw: n.raw,
    cpm: n.cpm,
    accuracy: n.accuracy,
    correct: n.correctChars,
    errors: s.wrong,
    words: n.words,
    mistakePct: n.mistakePct,
    secs: n.secs,
    backspaces: s.backspaces,
  };
}

function scene(s: TypingState, t: number): Scene {
  const n = typingNumbers(s, t);
  const left = s.startT === null ? s.secs : Math.max(0, Math.ceil(s.secs - (t - s.startT) / 1000));
  return {
    status: s.done ? 'Finished' : s.startT === null ? 'Start typing to begin' : `${left}s left`,
    stats: [
      { label: 'WPM', value: String(n.wpm) },
      { label: 'Accuracy', value: `${n.accuracy}%` },
      { label: 'Time', value: `${left}s` },
    ],
    prompt: s.text.slice(s.typed.length, s.typed.length + 80),
    promptLabel: 'Type this',
    clock: true,
  };
}

/** Rules for one variant (cached: the text is generated per seed, rules are stateless). */
const cache = new Map<string, BrainRules<TypingState>>();
export function typingRules(variant: string | null | undefined): BrainRules<TypingState> {
  const v = parseTypingVariant(variant);
  const key = typingVariantId(v);
  let r = cache.get(key);
  if (!r) {
    r = {
      create: (seed, d) => create(seed, d, v),
      apply: applyTyping,
      status: typingStatus,
      scene,
      stats: typingStats,
    };
    cache.set(key, r);
  }
  return r;
}

export const TYPING_BRAIN_GAMES: BrainGame[] = [
  {
    id: 'brain-typing',
    title: 'Typing Master',
    emoji: '⌨️',
    blurb: 'Timed typing tests with a live keyboard, real WPM and accuracy.',
    category: 'brain',
    arena: 'typing',
    skills: ['Speed', 'Accuracy', 'Keyboard fluency'],
    modes: ['solo'],
    players: { min: 1, max: 1 },
    minutes: '1-10',
    difficulty: true,
    colors: ['#0F766E', '#2563EB'],
    howTo: [
      'Pick a language, a kind of text and a length (30 s, 1, 2, 5 minutes or your own).',
      'The clock starts with your first key. Type the highlighted text; mistakes turn red.',
      'Backspace fixes mistakes (Expert: only in the current word; Impossible: none, and 5 mistakes end the test).',
      'Net WPM counts only correct characters (5 characters = 1 word). Accuracy counts every key you pressed.',
      'Pass the level by reaching its speed and accuracy. The server re-checks every key before SampCoins are paid.',
    ],
    tags: ['typing', 'wpm', 'keyboard', 'speed', 'accuracy'],
    solo: 'brain-typing',
    variantPattern: TYPING_VARIANT_PATTERN,
    defaultVariant: 'en-words-60',
    resumable: false,
    featured: true,
  },
];
