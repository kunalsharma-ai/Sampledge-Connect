/**
 * Brain & Skills Arena kit (docs/brain-arena-games.md). Most attention, memory, logic and
 * language games are a run of "items": something to study (optional), then a question to answer
 * by tapping a button, typing, tapping cells in a board (in order or as a set), or tapping a
 * stream of signals. One engine plays them all, so every game shares the same fair scoring,
 * clocks, explanations and Impossible rules, and the server can replay any of them
 * (`replaySolo`) before a score counts. Each game only writes its own item generator.
 */
import { GameMoveError, seededRandom, shuffle } from './games-rules.js';
import {
  SCENE,
  type Scene,
  type SceneCell,
  type SceneGrid,
  type SceneMark,
} from './games-scene.js';
import {
  byLevel,
  clone,
  difficultyRank,
  fail,
  isInt,
  tOf,
  type Difficulty,
  type SoloRules,
} from './games-solo.js';

export { byLevel, difficultyRank, seededRandom, shuffle, GameMoveError, type Difficulty };

export interface PuzzleCell {
  text?: string;
  bg?: string;
  fg?: string;
  round?: boolean;
  bold?: boolean;
}
export interface PuzzleBoard {
  cols: number;
  rows: number;
  cells: PuzzleCell[];
  fontScale?: number;
  bg?: string;
  label?: string;
  gap?: number;
  /** Larger cells, for whole words. */
  big?: boolean;
}
export interface PuzzleView {
  prompt?: string;
  boards?: PuzzleBoard[];
  /** The boards after the first are the answers: tap a picture instead of a letter. */
  pickBoard?: boolean;
  hero?: { text: string; bg?: string; fg?: string };
  lines?: string[];
  mark?: SceneMark;
  /** A tune played once on the device (Sound recognition). */
  sound?: Scene['sound'];
}
/** Frames shown one after another (flashes, RSVP streams). */
export interface PuzzleFrames {
  frames: { text: string; bg?: string; fg?: string; cell?: number }[];
  frameMs: number;
  /** Blank gap after each frame, so repeats are visible. */
  gapMs?: number;
}

export type PuzzleKind = 'choice' | 'text' | 'tap' | 'set' | 'stream';

export interface PuzzleItem {
  /** Kind of question ("Riddle", "Matchstick"). */
  label: string;
  view: PuzzleView;
  /** Shown first; the question appears after `ms` or when the player is ready. */
  study?: PuzzleView & { ms: number; flash?: PuzzleFrames };
  kind: PuzzleKind;
  /** choice: the buttons. */
  options?: { label: string; color?: string; hint?: string }[];
  /** choice: right option. text: accepted answers. tap: cells in order. set: cells in any order. */
  answer: number | string[] | number[];
  /** tap/set: which board is tapped (default 0). */
  tapBoard?: number;
  /** tap/set: wrong taps allowed before the item counts as wrong (default 0). */
  maxMisses?: number;
  /** stream: tap when a target shows, ignore the rest. */
  stream?: PuzzleFrames & { targets: boolean[] };
  /** Shown in the review in place of the question's drawing (the whole logo). */
  revealMark?: SceneMark;
  /** text: small typing mistakes still count (never on Impossible). */
  typos?: boolean;
  /** Shown after answering: why that is the answer. */
  explain: string;
  /** Overrides the game's time per question (0 = no limit). */
  limitMs?: number;
  /** Placeholder for typed answers. */
  placeholder?: string;
  /** Multiplies the points for this item (harder items in a run). */
  weight?: number;
}

export interface PuzzleConfig {
  /** Seconds per question (0 = none). */
  limitMs: number;
  /** One wrong answer ends the run (Impossible). */
  suddenDeath: boolean;
  /** A clock for the whole run (Beat the clock); 0 = none. */
  totalMs: number;
  /** Points for a right answer before speed bonus. */
  points: number;
  /** Share of a run that must be right to count as a win. */
  winShare: number;
  /** Take points off for wrong answers (multiple choice, to stop guessing). */
  penalty: boolean;
}

export const PUZZLE_POINTS = (d: Difficulty) => byLevel(d, 60, 80, 100, 130, 170, 220);

export const baseConfig = (d: Difficulty, over: Partial<PuzzleConfig> = {}): PuzzleConfig => ({
  limitMs: byLevel(d, 0, 0, 30_000, 20_000, 15_000, 10_000),
  suddenDeath: d === 'impossible',
  totalMs: 0,
  points: PUZZLE_POINTS(d),
  winShare: 0.7,
  penalty: true,
  ...over,
});

export interface PuzzleState {
  game: string;
  items: PuzzleItem[];
  cfg: PuzzleConfig;
  i: number;
  phase: 'study' | 'ask' | 'review' | 'over';
  /** When the current phase began (play ms). */
  qStart: number;
  picked: number | null;
  typed: string | null;
  /** tap/set: cells found so far; stream: frames tapped. */
  taps: number[];
  missTaps: number[];
  /** The last item's result. */
  result: 'right' | 'wrong' | 'timeout' | 'partial' | null;
  right: number;
  wrong: number;
  score: number;
  streak: number;
  bestStreak: number;
  /** Total answering time of items answered (ms), for the average. */
  answerMs: number;
  answered: number;
  lastT: number;
}

const norm = (v: string) =>
  v
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]/g, '');

/** One slip from 5 letters, two from 10 (a letter wrong, missing or too many). */
export function nearly(want: string, got: string): boolean {
  const room = want.length < 5 ? 0 : want.length < 10 ? 1 : 2;
  if (!room || Math.abs(want.length - got.length) > room) return false;
  let row = Array.from({ length: got.length + 1 }, (_, i) => i);
  for (let i = 1; i <= want.length; i++) {
    const next = [i];
    for (let j = 1; j <= got.length; j++)
      next[j] = Math.min(
        row[j]! + 1,
        next[j - 1]! + 1,
        row[j - 1]! + (want[i - 1] === got[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return row[got.length]! <= room;
}

const streamLength = (f: PuzzleFrames) => f.frames.length * (f.frameMs + (f.gapMs ?? 0));
/** Which frame shows at `ms` into the stream, or -1 in a gap / after it. */
export function frameAt(f: PuzzleFrames, ms: number): number {
  if (ms < 0) return -1;
  const step = f.frameMs + (f.gapMs ?? 0);
  const k = Math.floor(ms / step);
  if (k >= f.frames.length) return -1;
  return ms - k * step < f.frameMs ? k : -1;
}

function begin(n: PuzzleState, t: number) {
  n.qStart = t;
  n.picked = null;
  n.typed = null;
  n.taps = [];
  n.missTaps = [];
  n.result = null;
  const it = n.items[n.i];
  n.phase = !it ? 'over' : it.study ? 'study' : 'ask';
}

function limitOf(s: PuzzleState, it: PuzzleItem) {
  return it.limitMs ?? s.cfg.limitMs;
}

function settle(n: PuzzleState, it: PuzzleItem, ok: boolean | 'partial', t: number, share = 1) {
  const limit = limitOf(n, it);
  const took = Math.max(0, t - n.qStart);
  n.answerMs += took;
  n.answered += 1;
  const base = Math.round(n.cfg.points * (it.weight ?? 1) * (ok === true ? share : 1));
  if (ok === true) {
    n.right += 1;
    n.streak += 1;
    n.bestStreak = Math.max(n.bestStreak, n.streak);
    const quick = limit ? Math.max(0, limit - took) / limit : 0;
    // Streak bonus is small (max +30%) so accuracy matters more than luck.
    n.score +=
      base + Math.round(base * 0.5 * quick) + Math.round(base * Math.min(0.3, n.streak * 0.05));
    n.result = 'right';
  } else if (ok === 'partial') {
    n.score += Math.max(0, Math.round(base * share));
    if (share >= 0.999) {
      n.right += 1;
      n.streak += 1;
      n.bestStreak = Math.max(n.bestStreak, n.streak);
      n.result = 'right';
    } else {
      n.wrong += 1;
      n.streak = 0;
      n.result = 'partial';
    }
  } else {
    n.wrong += 1;
    n.streak = 0;
    if (n.cfg.penalty && it.kind === 'choice')
      n.score = Math.max(0, n.score - Math.round(base * 0.25));
    n.result = 'wrong';
  }
  n.phase = 'review';
}

/** The engine: wraps a generator of items into rules the hub can play and replay. */
export function puzzleRules(
  game: string,
  make: (
    rand: () => number,
    d: Difficulty,
    seed: number,
  ) => { items: PuzzleItem[]; cfg?: Partial<PuzzleConfig> },
): SoloRules<PuzzleState> & { stats(s: PuzzleState): Record<string, number> } {
  return {
    create(seed, difficulty) {
      const rand = seededRandom(seed ^ 0x5bd1e995);
      const made = make(rand, difficulty, seed);
      const s: PuzzleState = {
        game,
        items: made.items,
        cfg: baseConfig(difficulty, made.cfg),
        i: 0,
        phase: 'ask',
        qStart: 0,
        picked: null,
        typed: null,
        taps: [],
        missTaps: [],
        result: null,
        right: 0,
        wrong: 0,
        score: 0,
        streak: 0,
        bestStreak: 0,
        answerMs: 0,
        answered: 0,
        lastT: 0,
      };
      begin(s, 0);
      return s;
    },
    apply(s, a) {
      if (s.phase === 'over') fail('This run is over');
      const t = tOf(a);
      if (t + 5 < s.lastT) fail('Out of order');
      const n = clone(s);
      n.lastT = Math.max(n.lastT, t);
      // Whole-run clock (Beat the clock).
      if (n.cfg.totalMs && (a?.end || t >= n.cfg.totalMs)) {
        if (t < n.cfg.totalMs - 250) fail('There is still time');
        n.phase = 'over';
        return n;
      }
      const it = n.items[n.i]!;
      if (a?.quit) {
        n.phase = 'over';
        return n;
      }
      if (n.phase === 'review') {
        if (!a?.next) fail('Press Next');
        const failed = n.result !== 'right';
        n.i += 1;
        if (n.cfg.suddenDeath && failed) n.phase = 'over';
        else begin(n, t);
        return n;
      }
      if (n.phase === 'study') {
        if (a?.ready) {
          // Flashes can't be skipped: they are the question.
          if (it.study!.flash && t - n.qStart < streamLength(it.study!.flash) - 250)
            fail('Watch to the end');
          n.phase = 'ask';
          n.qStart = t;
          return n;
        }
        fail('Study first');
      }
      // ask
      const limit = limitOf(n, it);
      const elapsed = t - n.qStart;
      if (it.kind === 'stream') {
        const st = it.stream!;
        const len = streamLength(st);
        if (a?.done) {
          if (elapsed < len - 250) fail('The stream is still running');
          const targets = st.targets.filter(Boolean).length;
          const hits = n.taps.filter((k) => st.targets[k]).length;
          const fa = n.missTaps.length;
          const share = targets ? Math.max(0, (hits - fa) / targets) : fa ? 0 : 1;
          settle(n, it, 'partial', t, share);
          return n;
        }
        if (!a?.tap) fail('Tap the signal');
        if (elapsed > len + 1000) fail('The stream is over');
        // The frame on screen when the tap happened (a little grace for the frame before).
        let k = frameAt(st, elapsed);
        if (k < 0) k = frameAt(st, elapsed - (st.gapMs ?? 0) - 1);
        if (k < 0) {
          n.missTaps.push(-1);
          return n;
        }
        if (n.taps.includes(k) || n.missTaps.includes(k)) fail('Already tapped');
        if (st.targets[k]) n.taps.push(k);
        else n.missTaps.push(k);
        return n;
      }
      if (a?.timeout) {
        if (!limit || elapsed < limit - 250) fail('There is still time');
        settle(n, it, false, t);
        n.result = 'timeout';
        return n;
      }
      if (limit && elapsed > limit + 1500) fail('Time ran out');
      if (a?.skip) {
        settle(n, it, false, t);
        return n;
      }
      if (it.kind === 'choice') {
        const k = isInt(a?.answer, 0, (it.options?.length ?? 1) - 1)
          ? a.answer
          : fail('Pick an answer');
        n.picked = k;
        settle(n, it, k === it.answer, t);
        return n;
      }
      if (it.kind === 'text') {
        if (typeof a?.text !== 'string' || !a.text.trim()) fail('Type your answer');
        const got = norm(String(a.text).slice(0, 80));
        n.typed = String(a.text).slice(0, 80);
        settle(
          n,
          it,
          (it.answer as string[]).some(
            (x) => norm(x) === got || (!!it.typos && nearly(norm(x), got)),
          ),
          t,
        );
        return n;
      }
      // tap / set
      const board = (it.view.boards ?? [])[it.tapBoard ?? 0];
      const cell =
        board && isInt(a?.cell, 0, board.cells.length - 1) ? a.cell : fail('Tap a square');
      const want = it.answer as number[];
      if (n.taps.includes(cell) || n.missTaps.includes(cell)) fail('Already tapped');
      const ok = it.kind === 'tap' ? want[n.taps.length] === cell : want.includes(cell);
      if (ok) n.taps.push(cell);
      else n.missTaps.push(cell);
      if (n.missTaps.length > (it.maxMisses ?? 0)) settle(n, it, false, t);
      else if (n.taps.length === want.length) {
        // Finished within the slips allowed: right, with fewer points per slip.
        settle(n, it, true, t, 1 - n.missTaps.length / (want.length + 1));
      }
      return n;
    },
    status(s) {
      const total = s.items.length;
      const done = s.phase === 'over';
      const won = s.cfg.suddenDeath
        ? s.right >= total
        : s.cfg.totalMs
          ? s.right >= 8 && s.right >= s.wrong * 2
          : s.right >= Math.ceil(total * s.cfg.winShare);
      const avg = s.answered ? (s.answerMs / s.answered / 1000).toFixed(1) : '0';
      return {
        done,
        won,
        score: s.score,
        summary: s.cfg.totalMs
          ? `${s.right} right, ${s.wrong} wrong · avg ${avg}s`
          : `${s.right} of ${total} right · avg ${avg}s`,
      };
    },
    scene: puzzleScene,
    stats: puzzleStats,
  };
}

/** Result-screen numbers for any kit game. */
export function puzzleStats(s: PuzzleState) {
  const answered = s.right + s.wrong;
  return {
    right: s.right,
    wrong: s.wrong,
    accuracy: answered ? Math.round((s.right / answered) * 100) : 0,
    avgSeconds: s.answered ? Math.round(s.answerMs / s.answered / 100) / 10 : 0,
    bestStreak: s.bestStreak,
    score: s.score,
  };
}

const gridOf = (b: PuzzleBoard, cell: (c: PuzzleCell, i: number) => SceneCell): SceneGrid => ({
  cols: b.cols,
  rows: b.rows,
  gap: b.gap ?? 4,
  fontScale: b.fontScale ?? 0.55,
  bg: b.bg ?? '#F8FAFC',
  label: b.label,
  ...(b.big ? { big: true } : {}),
  cells: b.cells.map(cell),
});

const plain = (c: PuzzleCell): SceneCell => ({
  text: c.text,
  bg: c.bg ?? '#FFFFFF',
  fg: c.fg ?? SCENE.ink,
  round: c.round,
  bold: c.bold,
});

function answerText(it: PuzzleItem): string {
  if (it.kind === 'choice') return it.options![it.answer as number]!.label;
  if (it.kind === 'text') return (it.answer as string[])[0]!;
  return '';
}

export function puzzleScene(s: PuzzleState, t: number): Scene {
  if (s.phase === 'over') return { status: 'Done!' };
  const it = s.items[s.i]!;
  const total = s.items.length;
  const limit = limitOf(s, it);
  const elapsed = t - s.qStart;
  const runLeft = s.cfg.totalMs ? s.cfg.totalMs - t : null;
  const qLeft = s.phase === 'ask' && limit && it.kind !== 'stream' ? limit - elapsed : null;
  const stats: Scene['stats'] = [
    { label: 'Score', value: String(s.score) },
    { label: 'Right', value: `${s.right}`, color: SCENE.good },
    { label: 'Wrong', value: `${s.wrong}`, color: s.wrong ? SCENE.bad : undefined },
  ];
  if (s.streak >= 2) stats.push({ label: 'Streak', value: `🔥${s.streak}` });
  const left = runLeft ?? qLeft;
  if (left !== null)
    stats.push({
      label: 'Time',
      value: `${Math.max(0, Math.ceil(left / 1000))}s`,
      color: left < 5000 ? SCENE.bad : undefined,
    });
  const promptLabel = s.cfg.totalMs
    ? `${it.label} · question ${s.i + 1}`
    : `${it.label} · ${s.i + 1} of ${total}${s.cfg.suddenDeath ? ' · one mistake ends it' : ''}`;
  const run: Pick<Scene, 'tickMs' | 'tickAction'> =
    runLeft !== null ? { tickMs: Math.max(0, runLeft), tickAction: { end: true } } : {};

  if (s.phase === 'study') {
    const st = it.study!;
    if (st.flash) {
      const len = streamLength(st.flash);
      const k = frameAt(st.flash, elapsed);
      const f = k >= 0 ? st.flash.frames[k]! : null;
      const boards = st.boards?.map((b, bi) =>
        gridOf(b, (c, ci) =>
          bi === 0 && f?.cell === ci
            ? { ...plain(c), bg: f.bg ?? SCENE.accent, text: f.text }
            : plain(c),
        ),
      );
      return {
        promptLabel,
        prompt: st.prompt,
        status: 'Watch closely…',
        statusTone: 'warn',
        stats,
        clock: true,
        hero: boards
          ? undefined
          : { text: f?.text ?? ' ', bg: f?.bg ?? SCENE.board, fg: f?.fg ?? SCENE.white },
        grids: boards,
        tickMs: Math.max(0, len - elapsed),
        tickAction: { ready: true },
      };
    }
    const left2 = st.ms - elapsed;
    return {
      promptLabel,
      prompt: st.prompt,
      status: `Memorise · ${Math.max(0, Math.ceil(left2 / 1000))}s`,
      statusTone: 'warn',
      stats,
      clock: true,
      hero: st.hero,
      sound: st.sound,
      grids: st.boards?.map((b) => gridOf(b, plain)),
      clues: st.lines,
      controls: [{ label: 'I’m ready', action: { ready: true }, tone: 'primary' }],
      keys: { Enter: { ready: true } },
      tickMs: Math.max(0, left2),
      tickAction: { ready: true },
    };
  }

  if (s.phase === 'ask' && it.kind === 'stream') {
    const st = it.stream!;
    const len = streamLength(st);
    const k = frameAt(st, elapsed);
    const f = k >= 0 ? st.frames[k]! : null;
    return {
      promptLabel,
      prompt: it.view.prompt,
      status: elapsed < 0 ? 'Get ready' : 'Tap only on the target',
      stats: [...stats, { label: 'Hits', value: String(s.taps.length) }],
      clock: true,
      hero: {
        text: f?.text ?? ' ',
        bg: f?.bg ?? SCENE.board,
        fg: f?.fg ?? SCENE.white,
        action: { tap: true },
        caption: 'Tap or press Space',
      },
      keys: { ' ': { tap: true } },
      tickMs: Math.max(0, len - elapsed),
      tickAction: { done: true },
    };
  }

  const review = s.phase === 'review';
  const found = new Set(s.taps);
  const missed = new Set(s.missTaps);
  const want = it.kind === 'tap' || it.kind === 'set' ? new Set(it.answer as number[]) : null;
  const tapIdx = it.tapBoard ?? 0;
  const pickBoard = it.kind === 'choice' && it.view.pickBoard;
  const pickOf = (i: number): SceneGrid['choice'] =>
    !review
      ? { action: { answer: i } }
      : { tone: i === it.answer ? 'good' : i === s.picked ? 'bad' : undefined };
  const grids = it.view.boards?.map((b, bi) => ({
    ...(pickBoard && bi > 0 ? { choice: pickOf(bi - 1) } : {}),
    ...gridOf(b, (c, ci) => {
      const base = plain(c);
      if (!want || bi !== tapIdx) return base;
      if (found.has(ci))
        return {
          ...base,
          ring: SCENE.good,
          bg: '#DCFCE7',
          corner: it.kind === 'tap' ? String(s.taps.indexOf(ci) + 1) : '✓',
        };
      if (missed.has(ci)) return { ...base, ring: SCENE.bad, bg: '#FEE2E2' };
      if (review && want.has(ci)) return { ...base, ring: SCENE.warn };
      return review ? base : { ...base, action: { cell: ci } };
    }),
  }));

  const right = it.kind === 'choice' ? (it.answer as number) : -1;
  const side = (grids?.length ?? 0) === 2 ? { gridsSideBySide: true } : {};
  const buttons =
    it.kind === 'choice' && !pickBoard
      ? it.options!.map((o, i) => ({
          label: o.label,
          hint: o.hint,
          color: o.color,
          action: { answer: i },
          disabled: review,
          tone: !review
            ? undefined
            : i === right
              ? ('good' as const)
              : i === s.picked
                ? ('bad' as const)
                : undefined,
        }))
      : undefined;

  if (review) {
    const good = s.result === 'right';
    const head =
      s.result === 'timeout'
        ? 'Time’s up'
        : good
          ? 'Right!'
          : s.result === 'partial'
            ? 'Partly right'
            : 'Not quite';
    const ans = answerText(it);
    const last = s.i + 1 >= total || (s.cfg.suddenDeath && !good);
    return {
      promptLabel,
      prompt: it.view.prompt,
      clues: it.view.lines,
      hero: it.view.hero,
      mark: it.revealMark ?? it.view.mark,
      grids,
      ...side,
      buttons,
      buttonLayout: it.options && it.options.some((o) => o.label.length > 28) ? 'list' : 'grid',
      status: ans && !good ? `${head} · Answer: ${ans}` : head,
      statusTone: good ? 'good' : 'bad',
      stats,
      lines: [
        ...(it.kind === 'text' && s.typed && !good
          ? [{ text: `You typed: ${s.typed}`, tone: 'muted' as const }]
          : []),
        { text: `💡 ${it.explain}`, tone: 'info' as const },
      ],
      controls: [{ label: last ? 'See results' : 'Next', action: { next: true }, tone: 'primary' }],
      keys: { Enter: { next: true }, ' ': { next: true } },
      ...run,
    };
  }

  const keys: Record<string, unknown> = {};
  if (it.kind === 'choice')
    it.options!.forEach((_, i) => i < 9 && (keys[String(i + 1)] = { answer: i }));
  const tick = qLeft !== null ? { tickMs: Math.max(0, qLeft), tickAction: { timeout: true } } : run;
  return {
    promptLabel,
    prompt: it.view.prompt,
    hero: it.view.hero,
    mark: it.view.mark,
    sound: it.view.sound,
    grids,
    ...side,
    clues: it.view.lines,
    status:
      it.kind === 'tap'
        ? `Tap in order · ${s.taps.length}/${(it.answer as number[]).length}`
        : it.kind === 'set'
          ? `Found ${s.taps.length} of ${(it.answer as number[]).length}${it.maxMisses ? ` · ${it.maxMisses - s.missTaps.length} slips left` : ''}`
          : it.kind === 'text'
            ? 'Type your answer'
            : 'Pick an answer',
    stats,
    clock: left !== null,
    buttons,
    buttonLayout: it.options && it.options.some((o) => o.label.length > 28) ? 'list' : 'grid',
    input:
      it.kind === 'text'
        ? {
            placeholder: it.placeholder ?? 'Your answer',
            key: 'text',
            maxLength: 40,
            submitLabel: 'Check',
          }
        : undefined,
    controls: [{ label: 'Skip', action: { skip: true }, tone: 'plain' }],
    keys,
    ...tick,
  };
}

// ------------------------------------------------------------------ helpers for generators

export const pickOne = <T>(rand: () => number, xs: readonly T[]): T =>
  xs[Math.floor(rand() * xs.length)]!;
export const randInt = (rand: () => number, lo: number, hi: number) =>
  lo + Math.floor(rand() * (hi - lo + 1));

/** Shuffles the right answer in with the decoys; returns options and the right index. */
export function choices(
  rand: () => number,
  right: string,
  decoys: readonly string[],
  extra: Partial<{ color: string }>[] = [],
): { options: { label: string; color?: string }[]; answer: number } {
  const uniq = [...new Set(decoys.filter((d) => d !== right))].slice(0, 3);
  const all = shuffle([right, ...uniq], rand);
  return {
    options: all.map((label, i) => ({ label, ...(extra[i] ?? {}) })),
    answer: all.indexOf(right),
  };
}

/** Picks `count` items from a content pool by level: tiers 1-3, harder levels lean on harder tiers. */
export function fromPool<T extends { tier: 1 | 2 | 3 }>(
  rand: () => number,
  pool: readonly T[],
  d: Difficulty,
  count: number,
): T[] {
  const r = difficultyRank(d);
  const want: (1 | 2 | 3)[] = r <= 1 ? [1, 2] : r === 2 ? [1, 2, 3] : r === 3 ? [2, 3] : [3, 2];
  const primary = shuffle(
    pool.filter((p) => want.includes(p.tier)),
    rand,
  ).sort((a, b) => (r >= 4 ? b.tier - a.tier : 0));
  const rest = shuffle(
    pool.filter((p) => !want.includes(p.tier)),
    rand,
  );
  return [...primary, ...rest].slice(0, count);
}

/** One catalogue line: arena, id, title, emoji, blurb, colours, how to play, skills, extras. */
export type AsmlRow = [
  string,
  string,
  string,
  string,
  string,
  [string, string],
  string[],
  string[],
  Record<string, unknown>?,
];
