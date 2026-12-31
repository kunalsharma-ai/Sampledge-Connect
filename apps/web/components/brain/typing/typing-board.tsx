'use client';
import * as React from 'react';
import {
  TYPING_LANGUAGES,
  TYPING_MODES,
  TYPING_TARGETS,
  IMPOSSIBLE_STRIKES,
  applyTyping,
  customTypingState,
  parseTypingVariant,
  typingNumbers,
  typingStats,
  typingStrikes,
  typingTimeline,
  GameMoveError,
  type Difficulty,
  type TypingState,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { RotateCcw } from 'lucide-react';
import { useBrainApi, useBrainRun } from '@/lib/brain';
import type { BrainBoardProps } from '../registry';
import { LineChart, RunFrame, StatTile } from '../run-frame';
import { useFullView } from '../../games/play-view';
import { Keyboard } from './keyboard';

/**
 * The typing surface shared by scored tests and own-text practice: shows the text with the
 * caret, captures keys through a hidden field (so accents and dead keys work), refuses paste,
 * and draws the live numbers and keyboard.
 */
function TypingSurface({
  state,
  elapsed,
  onKey,
  onBackspace,
  active,
}: {
  state: TypingState;
  elapsed: number;
  onKey: (ch: string) => string | null;
  onBackspace: () => string | null;
  active: boolean;
}) {
  const field = React.useRef<HTMLTextAreaElement>(null);
  const [flash, setFlash] = React.useState<{ key: string; ok: boolean; at: number } | null>(null);
  const [note, setNote] = React.useState<string | null>(null);
  const caret = React.useRef<HTMLSpanElement>(null);
  const box = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (active) field.current?.focus();
  }, [active]);
  // Keep the caret's line in view (two lines above it stay visible).
  React.useLayoutEffect(() => {
    const c = caret.current;
    const b = box.current;
    if (!c || !b) return;
    const lineH = parseFloat(getComputedStyle(b).lineHeight) || 40;
    const top = c.offsetTop - b.offsetTop;
    b.scrollTop = Math.max(0, top - lineH);
  }, [state.typed.length]);

  const press = (ch: string) => {
    const want = state.text[state.typed.length];
    const err = onKey(ch);
    if (err) setNote(err);
    else {
      setNote(null);
      setFlash({ key: ch, ok: ch === want, at: performance.now() });
    }
  };

  const n = typingNumbers(state, elapsed);
  const left = Math.max(0, Math.ceil(state.secs - elapsed / 1000));
  const pos = state.typed.length;
  // Render a window round the caret (texts are long: a 10-minute test is ~2,000 words).
  const from = Math.max(0, state.text.lastIndexOf(' ', Math.max(0, pos - 240)) + 1);
  const to = Math.min(state.text.length, pos + 420);
  const goal = TYPING_TARGETS[state.level];

  return (
    <div className="flex flex-col gap-4" onClick={() => field.current?.focus()}>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6" data-testid="typing-live">
        <StatTile label="WPM" value={state.startT === null ? '–' : n.wpm} />
        <StatTile label="CPM" value={state.startT === null ? '–' : n.cpm} />
        <StatTile
          label="Accuracy"
          value={`${n.accuracy}%`}
          tone={n.accuracy >= goal.accuracy ? 'good' : 'bad'}
        />
        <StatTile label="Errors" value={state.wrong} tone={state.wrong ? 'bad' : undefined} />
        <StatTile label="Words" value={n.words} />
        <StatTile
          label={state.level === 'impossible' ? `Strikes (of ${IMPOSSIBLE_STRIKES})` : 'Time left'}
          value={state.level === 'impossible' ? typingStrikes(state) : `${left}s`}
        />
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
        <div
          className="h-full rounded-full bg-gradient-to-r from-teal-400 to-blue-500 transition-[width] duration-200"
          style={{ width: `${Math.min(100, (elapsed / (state.secs * 1000)) * 100)}%` }}
        />
      </div>
      <div
        ref={box}
        className="relative h-[10.5rem] overflow-hidden rounded-2xl bg-slate-950 px-5 py-3 font-mono text-[1.45rem] leading-[2.5rem] tracking-wide text-slate-500 shadow-inner"
        data-testid="typing-text"
        aria-label="Text to type"
      >
        {from > 0 ? <span className="text-slate-700">… </span> : null}
        {[...state.text.slice(from, to)].map((ch, j) => {
          const i = from + j;
          const typed = state.typed[i];
          const cls = i < pos ? (typed === ch ? 'sc-type-ok' : 'sc-type-bad') : 'sc-type-todo';
          return (
            <span
              key={i}
              ref={i === pos ? caret : undefined}
              className={cn(cls, i === pos && active && 'sc-type-caret')}
            >
              {i < pos && typed !== ch && ch === ' ' ? '·' : ch}
            </span>
          );
        })}
        <textarea
          ref={field}
          aria-label="Type here"
          data-testid="typing-input"
          className="absolute inset-0 size-full cursor-text resize-none opacity-0"
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          disabled={!active}
          value=""
          onPaste={(e) => {
            e.preventDefault();
            setNote('Pasting isn’t allowed: type the text yourself.');
          }}
          onDrop={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key === 'Backspace') {
              e.preventDefault();
              const err = onBackspace();
              setNote(err);
            } else if (e.key === 'Enter' || e.key === 'Tab') e.preventDefault();
          }}
          onChange={(e) => {
            // Composed characters (accents, dead keys) arrive here one at a time.
            for (const ch of [...e.target.value]) press(ch);
            e.target.value = '';
          }}
        />
      </div>
      <p className="min-h-5 text-center text-meta text-text-muted" role="status">
        {note ??
          (state.startT === null
            ? 'Start typing: the clock starts with your first key.'
            : `Pass ${state.level}: ${goal.wpm} WPM at ${goal.accuracy}% accuracy.`)}
      </p>
      <Keyboard next={state.text[pos]} flash={flash} />
    </div>
  );
}

/** Ticks while a test runs, so live numbers and the clock move between keys. */
function useTicker(on: boolean, ms = 200) {
  const [, setN] = React.useState(0);
  React.useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => setN((n) => n + 1), ms);
    return () => window.clearInterval(id);
  }, [on, ms]);
}

export default function TypingBoard({
  game,
  difficulty,
  variant,
  onExit,
  onAgain,
}: BrainBoardProps) {
  const run = useBrainRun<TypingState>({ game: game.id, difficulty, variant });
  const v = parseTypingVariant(variant);
  const s = run.state;
  const playing = run.phase === 'playing';
  useTicker(playing);
  const elapsed = playing ? run.now() : s?.done ? s.secs * 1000 : 0;

  // The clock ends the test: one "end" action stamped at the limit.
  React.useEffect(() => {
    if (!playing || !s || s.startT === null) return;
    const id = window.setInterval(() => {
      if (run.now() >= s.startT! + s.secs * 1000) run.act({ end: 1 }, s.startT! + s.secs * 1000);
    }, 100);
    return () => window.clearInterval(id);
  }, [playing, s, run]);

  const key = (ch: string) => {
    if (run.phase === 'ready') {
      run.begin();
      return run.act({ k: ch }, 0);
    }
    return run.act({ k: ch });
  };

  const lang = TYPING_LANGUAGES.find((l) => l.id === v.lang)!;
  const mode = TYPING_MODES.find((m) => m.id === v.mode)!;
  return (
    <RunFrame
      game={game}
      difficulty={difficulty}
      run={run}
      onExit={onExit}
      onAgain={onAgain}
      countdown={false}
      clock={s ? `${Math.max(0, Math.ceil(s.secs - elapsed / 1000))}s` : null}
      result={s ? <TypingResult state={s} game={game.id} variant={variant} /> : null}
    >
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 px-4 py-4">
        <div className="flex flex-wrap items-center gap-2 text-meta text-text-muted">
          <span>
            {lang.flag} {lang.title}
          </span>
          <span>·</span>
          <span>
            {mode.emoji} {mode.title}
          </span>
          <span>·</span>
          <span>{fmtSecs(v.secs)}</span>
          {difficulty === 'expert' ? <span>· Corrections only in the current word</span> : null}
          {difficulty === 'impossible' ? (
            <span className="font-semibold text-danger">
              · No backspace · {IMPOSSIBLE_STRIKES} mistakes end the test
            </span>
          ) : null}
        </div>
        {s ? (
          <TypingSurface
            state={s}
            elapsed={elapsed}
            active={run.phase === 'ready' || playing}
            onKey={key}
            onBackspace={() => (playing ? run.act({ b: 1 }) : null)}
          />
        ) : null}
      </div>
    </RunFrame>
  );
}

export const fmtSecs = (s: number) =>
  s % 60 === 0
    ? `${s / 60} minute${s === 60 ? '' : 's'}`
    : s > 60
      ? `${Math.floor(s / 60)}m ${s % 60}s`
      : `${s} seconds`;

function TypingResult({
  state,
  game,
  variant,
}: {
  state: TypingState;
  game: string;
  variant: string | null;
}) {
  const st = typingStats(state) as Record<string, number> & { wpm: number };
  const api = useBrainApi();
  const [history, setHistory] = React.useState<number[]>([]);
  React.useEffect(() => {
    void api
      .history(game, variant)
      .then((h) => setHistory(h.map((x) => x.stats.wpm ?? x.score / 10)))
      .catch(() => setHistory([]));
  }, [api, game, variant]);
  const best: number = history.length ? Math.max(...history) : st.wpm;
  return (
    <div className="flex flex-col gap-4" data-testid="typing-result">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatTile
          label="Words per minute"
          value={st.wpm}
          hint={best > st.wpm ? `Best ${best}` : 'Personal best!'}
          tone="good"
        />
        <StatTile label="Characters per minute" value={st.cpm} />
        <StatTile label="Accuracy" value={`${st.accuracy}%`} />
        <StatTile label="Raw WPM" value={st.raw} hint="every typed key" />
        <StatTile label="Correct characters" value={st.correct} tone="good" />
        <StatTile
          label="Incorrect key presses"
          value={st.errors}
          tone={st.errors ? 'bad' : undefined}
        />
        <StatTile label="Words typed right" value={st.words} />
        <StatTile label="Mistakes" value={`${st.mistakePct}%`} />
      </div>
      <div className="rounded-2xl border border-border bg-surface p-4">
        <LineChart
          points={typingTimeline(state).map((p) => p.wpm)}
          label="Your speed through the test (WPM each second)"
          unit=" WPM"
        />
      </div>
      {history.length >= 2 ? (
        <div className="rounded-2xl border border-border bg-surface p-4">
          <LineChart
            points={history}
            color="#a78bfa"
            label="Your improvement: WPM in your last tests of this kind"
            unit=" WPM"
          />
        </div>
      ) : null}
    </div>
  );
}

/**
 * Practice with your own text. Runs on this device only: the server can't check text it didn't
 * pick, so it is never scored, ranked or rewarded (said on screen).
 */
export function TypingPractice({ level, onExit }: { level: Difficulty; onExit: () => void }) {
  const [text, setText] = React.useState('');
  const [secs, setSecs] = React.useState(60);
  const [state, setState] = React.useState<TypingState | null>(null);
  const t0 = React.useRef<number | null>(null);
  const playing = !!state && state.startT !== null && !state.done;
  useTicker(playing);
  const now = () => (t0.current === null ? 0 : Math.round(performance.now() - t0.current));
  React.useEffect(() => {
    if (!playing || !state) return;
    const id = window.setInterval(() => {
      if (now() >= state.secs * 1000)
        setState((s) => (s && !s.done ? applyTyping(s, { t: s.secs * 1000, end: 1 }) : s));
    }, 100);
    return () => window.clearInterval(id);
  }, [playing, state]);
  const apply = (a: Record<string, unknown>) => {
    if (!state) return null;
    try {
      setState(applyTyping(state, { ...a, t: now() }));
      return null;
    } catch (e) {
      if (e instanceof GameMoveError) return e.message;
      throw e;
    }
  };
  if (!state)
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 py-6">
        <h2 className="text-h3 font-bold">Practise with your own text</h2>
        <p className="text-meta text-text-muted">
          Paste or write any text (notes, a speech, code comments). Practice stays on this device
          and isn’t scored or ranked.
        </p>
        <textarea
          className="min-h-40 rounded-xl border border-border bg-surface p-3 text-body"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Your text…"
          maxLength={20000}
          data-testid="typing-custom-text"
        />
        <div className="flex flex-wrap items-center gap-2">
          {[30, 60, 120, 300].map((x) => (
            <Button
              key={x}
              size="sm"
              variant={secs === x ? 'primary' : 'secondary'}
              onClick={() => setSecs(x)}
            >
              {fmtSecs(x)}
            </Button>
          ))}
          <div className="ml-auto flex gap-2">
            <Button variant="ghost" onClick={onExit}>
              Back
            </Button>
            <Button
              disabled={text.trim().length < 5}
              onClick={() => {
                t0.current = null;
                setState(customTypingState(text, secs, level === 'impossible' ? 'expert' : level));
              }}
            >
              Start practice
            </Button>
          </div>
        </div>
      </div>
    );
  const elapsed = playing ? now() : state.done ? state.secs * 1000 : 0;
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 px-4 py-4">
      {state.done ? (
        <div className="flex flex-col items-center gap-3">
          <h2 className="text-h3 font-bold">Practice finished: {typingNumbers(state).wpm} WPM</h2>
          <TypingSummary state={state} />
          <div className="flex gap-2">
            <Button onClick={() => setState(null)}>
              <RotateCcw /> New practice
            </Button>
            <Button variant="secondary" onClick={onExit}>
              Back
            </Button>
          </div>
        </div>
      ) : (
        <PracticeView onBack={() => setState(null)}>
          <TypingSurface
            state={state}
            elapsed={elapsed}
            active
            onKey={(ch) => {
              if (t0.current === null) t0.current = performance.now();
              return apply({ k: ch });
            }}
            onBackspace={() => apply({ b: 1 })}
          />
        </PracticeView>
      )}
    </div>
  );
}

/** The bar over your own text, with the way into full view. */
function PracticeView({ onBack, children }: { onBack: () => void; children: React.ReactNode }) {
  const view = useFullView('page');
  return (
    <div
      {...view.surfaceProps}
      className={cn('flex flex-col gap-3', view.surfaceProps.className)}
      data-testid="typing-practice"
    >
      <div className="flex items-center gap-3 rounded-xl bg-slate-800 px-3 py-1.5 text-white">
        <span className="min-w-0 flex-1 truncate text-label">Practice, your own text</span>
        <Button
          size="sm"
          variant="ghost"
          className="text-white hover:bg-white/20 hover:text-white"
          onClick={onBack}
        >
          Stop
        </Button>
        {view.button}
      </div>
      {children}
    </div>
  );
}

function TypingSummary({ state }: { state: TypingState }) {
  const st = typingStats(state);
  return (
    <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4">
      <StatTile label="WPM" value={st.wpm} />
      <StatTile label="CPM" value={st.cpm} />
      <StatTile label="Accuracy" value={`${st.accuracy}%`} />
      <StatTile label="Errors" value={st.errors} />
    </div>
  );
}
