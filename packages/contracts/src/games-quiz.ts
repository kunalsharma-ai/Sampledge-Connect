/**
 * Quiz arena (docs/games-hub.md → Quiz arena): one home for every quiz. Pick a format and a
 * topic; the rules id is `quiz/<format>.<topic>`. Classic and Rapid fire reuse the trivia rules;
 * Survival is its own game: lives, a streak multiplier and one 50/50 lifeline.
 *
 * The old quiz cards (trivia-<topic>, rapidfire, trivia-workplace, teamquiz) are retired from the
 * hub lists but their ids keep working (links, resume, rewards, Brain Arena's knowledge area).
 */
import {
  TRIVIA,
  TRIVIA_CATEGORIES,
  TRIVIA_CATEGORY_NAMES,
  triviaPool,
  type TriviaCategory,
} from './games-hub-content.js';
import { seededRandom, shuffle } from './games-rules.js';
import { SCENE, type Scene } from './games-scene.js';
import { triviaSolo } from './games-solo-quick.js';
import { byLevel, clone, fail, isInt, tOf, type Difficulty, type SoloRules } from './games-solo.js';

export const QUIZ_FORMATS = [
  {
    id: 'classic',
    title: 'Classic',
    emoji: '🎯',
    blurb: '10 questions. Faster answers score more.',
  },
  { id: 'rapid', title: 'Rapid fire', emoji: '⏱️', blurb: 'As many as you can in 60 seconds.' },
  {
    id: 'survival',
    title: 'Survival',
    emoji: '❤️',
    blurb: 'Keep going until your lives run out. Streaks multiply your points.',
    /** Played alone only. */
    solo: true,
  },
] as const;
export type QuizFormat = (typeof QUIZ_FORMATS)[number]['id'];

export const QUIZ_TOPICS: readonly {
  id: TriviaCategory | 'mixed';
  title: string;
  emoji: string;
}[] = [
  { id: 'mixed', title: 'Everything', emoji: '🎲' },
  ...TRIVIA_CATEGORIES.map((c) => ({
    id: c,
    title: TRIVIA_CATEGORY_NAMES[c],
    emoji:
      (
        {
          general: '🌍',
          science: '🔬',
          business: '💼',
          technology: '💻',
          sports: '🏏',
          history: '🏛️',
          workplace: '🏢',
        } as Record<string, string>
      )[c] ?? '❓',
  })),
];
export type QuizTopic = (typeof QUIZ_TOPICS)[number]['id'];

/** Every format × topic pair as a hub variant (`<format>.<topic>`); the first is the default. */
export const QUIZ_VARIANTS = QUIZ_FORMATS.flatMap((f) =>
  QUIZ_TOPICS.map((t) => ({
    id: `${f.id}.${t.id}`,
    title: `${f.title} · ${t.title}`,
    emoji: f.emoji,
    blurb: f.blurb,
  })),
);

/** Format and topic of a variant id, or null when it isn't one. */
export function quizVariant(v: string): { format: QuizFormat; topic: QuizTopic } | null {
  const [f, t] = v.split('.');
  if (!QUIZ_FORMATS.some((x) => x.id === f) || !QUIZ_TOPICS.some((x) => x.id === t)) return null;
  return { format: f as QuizFormat, topic: t as QuizTopic };
}

/** Room settings for a quiz played together (group or teams). */
export function quizRoomSettings(format: QuizFormat, topic: QuizTopic) {
  return format === 'rapid'
    ? { category: topic, count: 15, seconds: 8 }
    : { category: topic, count: 12, seconds: 20 };
}

// ---------------------------------------------------------------- Survival

export interface SurvivalState {
  topic: QuizTopic;
  qs: number[];
  orders: number[][];
  i: number;
  qStart: number;
  /** Seconds per question (0 = no limit). */
  limit: number;
  lives: number;
  maxLives: number;
  streak: number;
  best: number;
  /** The 50/50 lifeline: still to use, or the two options it took away on this question. */
  fifty: 'ready' | 'used' | 'none';
  hidden: number[];
  picked: number | null;
  correct: number;
  wrong: number;
  score: number;
  lastT: number;
  over: boolean;
}

/** Points multiplier for a streak: ×1, then one more every 3 right in a row, up to ×4. */
export const survivalMultiplier = (streak: number) => Math.min(4, 1 + Math.floor(streak / 3));

export function survivalSolo(topic: QuizTopic): SoloRules<SurvivalState> {
  return {
    create(seed, difficulty: Difficulty) {
      const rand = seededRandom(seed);
      const qs = shuffle(triviaPool(topic), rand);
      const lives = byLevel(difficulty, 5, 4, 3, 3, 2, 1);
      return {
        topic,
        qs,
        orders: qs.map(() => shuffle([0, 1, 2, 3], rand)),
        i: 0,
        qStart: 0,
        limit: byLevel(difficulty, 0, 20, 15, 12, 9, 6),
        lives,
        maxLives: lives,
        streak: 0,
        best: 0,
        // Impossible: no lifeline, one life, six seconds.
        fifty: difficulty === 'impossible' ? 'none' : 'ready',
        hidden: [],
        picked: null,
        correct: 0,
        wrong: 0,
        score: 0,
        lastT: 0,
        over: false,
      };
    },
    apply(s, a) {
      if (s.over) fail('The game is over');
      const t = tOf(a);
      if (t < s.lastT) fail('Out of order');
      const n = clone(s);
      n.lastT = t;
      const q = TRIVIA[n.qs[n.i]!]!;
      const order = n.orders[n.i]!;
      if (a?.next) {
        if (n.picked === null) fail('Answer first');
        n.picked = null;
        n.hidden = [];
        if (n.lives <= 0 || n.i + 1 >= n.qs.length) {
          n.over = true;
          return n;
        }
        n.i += 1;
        n.qStart = t;
        return n;
      }
      if (n.picked !== null) fail('Already answered');
      if (a?.fifty) {
        if (n.fifty !== 'ready') fail('The 50/50 is used up');
        // Take away two wrong answers (always the same two for this game).
        n.hidden = order
          .map((real, i) => (real === q.a ? -1 : i))
          .filter((i) => i >= 0)
          .slice(0, 2);
        n.fifty = 'used';
        return n;
      }
      const miss = () => {
        n.wrong += 1;
        n.lives -= 1;
        n.streak = 0;
      };
      if (a?.timeout) {
        if (!n.limit || t - n.qStart < n.limit * 1000 - 250) fail('There is still time');
        n.picked = -1;
        miss();
        return n;
      }
      const k = isInt(a?.answer, 0, 3) ? a.answer : fail('Pick an answer');
      if (n.hidden.includes(k)) fail('That answer was taken away');
      if (n.limit && t - n.qStart > n.limit * 1000 + 1500) fail('Time ran out');
      n.picked = k;
      if (order[k] === q.a) {
        n.correct += 1;
        n.streak += 1;
        n.best = Math.max(n.best, n.streak);
        const quick = n.limit ? Math.max(0, n.limit * 1000 - (t - n.qStart)) / (n.limit * 1000) : 0;
        n.score += (100 + Math.round(quick * 50)) * survivalMultiplier(n.streak - 1);
      } else miss();
      return n;
    },
    status(s) {
      return {
        done: s.over,
        won: s.correct >= 10,
        score: s.score,
        summary: `${s.correct} right · best streak ${s.best}`,
      };
    },
    scene(s, t): Scene {
      if (s.over) return { status: 'Done!' };
      const q = TRIVIA[s.qs[s.i]!]!;
      const order = s.orders[s.i]!;
      const right = s.picked === null ? null : order.indexOf(q.a);
      const left = s.limit && s.picked === null ? s.limit * 1000 - (t - s.qStart) : null;
      const mult = survivalMultiplier(s.streak);
      const good = s.picked !== null && s.picked >= 0 && order[s.picked] === q.a;
      return {
        promptLabel: `Survival · question ${s.i + 1} · ${TRIVIA_CATEGORY_NAMES[q.cat]}`,
        prompt: q.q,
        status:
          s.picked === null
            ? mult > 1
              ? `Streak ×${mult}: keep it going`
              : 'Pick an answer'
            : good
              ? 'Right!'
              : s.lives > 0
                ? `The answer is ${q.options[q.a]}. One life lost`
                : `The answer is ${q.options[q.a]}. Out of lives`,
        statusTone: s.picked === null ? (mult > 1 ? 'warn' : 'info') : good ? 'good' : 'bad',
        stats: [
          {
            label: 'Lives',
            value:
              '❤️'.repeat(Math.max(0, s.lives)) + '🤍'.repeat(s.maxLives - Math.max(0, s.lives)),
          },
          { label: 'Score', value: String(s.score) },
          {
            label: 'Streak',
            value: `${s.streak} (×${mult})`,
            color: mult > 1 ? SCENE.warn : undefined,
          },
          ...(left !== null
            ? [
                {
                  label: 'Time',
                  value: `${Math.max(0, Math.ceil(left / 1000))}s`,
                  color: left < 4000 ? SCENE.bad : undefined,
                },
              ]
            : []),
        ],
        clock: left !== null,
        buttons: order.map((real, i) => ({
          label: s.hidden.includes(i) ? '—' : q.options[real]!,
          action: { answer: i },
          disabled: s.picked !== null || s.hidden.includes(i),
          tone:
            s.picked === null
              ? undefined
              : i === right
                ? ('good' as const)
                : i === s.picked
                  ? ('bad' as const)
                  : undefined,
        })),
        buttonLayout: 'grid',
        keys: { '1': { answer: 0 }, '2': { answer: 1 }, '3': { answer: 2 }, '4': { answer: 3 } },
        controls:
          s.picked !== null
            ? [
                {
                  label: s.lives <= 0 || s.i + 1 >= s.qs.length ? 'See score' : 'Next question',
                  action: { next: true },
                  tone: 'primary',
                },
              ]
            : s.fifty === 'ready'
              ? [{ label: '50/50 (once)', action: { fifty: true } }]
              : [],
        tickMs: left !== null ? Math.max(0, left) : undefined,
        tickAction: left !== null ? { timeout: true } : undefined,
      };
    },
  };
}

/** Rules for `quiz/<format>.<topic>`. */
export const QUIZ_RULES: Record<string, SoloRules> = Object.fromEntries(
  QUIZ_VARIANTS.map((v) => {
    const { format, topic } = quizVariant(v.id)!;
    const rules =
      format === 'survival' ? survivalSolo(topic) : triviaSolo(topic, format === 'rapid');
    return [`quiz/${v.id}`, rules as SoloRules];
  }),
);
