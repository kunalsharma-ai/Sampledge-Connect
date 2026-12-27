'use client';
import * as React from 'react';
import { Check, Delete, X, Lightbulb } from 'lucide-react';
import {
  MIN_ANSWER_MS,
  checkMathAnswer,
  isMathKey,
  mathStats,
  mathTable,
  mathTyped,
  type MathQuestion,
  type MathRoundState,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { useBrainRun } from '@/lib/brain';
import type { BrainBoardProps } from '../registry';
import { LookSwitch, useGameLook } from '../../games/look-picker';
import { SceneView } from '../../games/scene-view';
import { RunFrame, StatTile } from '../run-frame';

/** Format a question's right answer for people (choices by label, fractions as written). */
export function answerText(q: MathQuestion): string {
  if (q.kind === 'choice') return q.choices?.[q.answer] ?? String(q.answer);
  if (q.kind === 'fraction') return q.choices?.[0] ?? String(q.answer);
  if (q.kind === 'expr') return q.solution ?? `= ${q.answer}`;
  return Number.isInteger(q.answer) ? q.answer.toLocaleString('en-US') : String(q.answer);
}

function useTicker(on: boolean, ms = 100) {
  const [, setN] = React.useState(0);
  React.useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => setN((n) => n + 1), ms);
    return () => window.clearInterval(id);
  }, [on, ms]);
}

/** All nine maths games share this board; each question kind gets its own input. */
export default function MathBoard({ game, difficulty, variant, onExit, onAgain }: BrainBoardProps) {
  const run = useBrainRun<MathRoundState>({ game: game.id, difficulty, variant });
  const s = run.state;
  const playing = run.phase === 'playing';
  useTicker(playing);
  const t = playing ? run.now() : 0;
  const q = s && !s.done ? s.qs[s.i] : null;
  const [feedback, setFeedback] = React.useState<{
    ok: boolean;
    q: MathQuestion;
    given: string | null;
    n: number;
  } | null>(null);
  const [note, setNote] = React.useState<string | null>(null);

  // Clocks: the sprint's round clock, or this question's clock (after Chain's steps).
  const sinceQ = s ? t - s.qT - s.showMs : 0;
  const qLeft = s?.perQMs != null ? Math.max(0, s.perQMs - sinceQ) : null;
  const roundLeft = s?.roundMs != null ? Math.max(0, s.roundMs - t) : null;
  React.useEffect(() => {
    if (!playing || !s || s.done) return;
    if (s.roundMs !== null && t >= s.roundMs) run.act({ end: 1 }, s.roundMs);
    else if (s.perQMs !== null && sinceQ >= s.perQMs) {
      const prev = s.qs[s.i]!;
      if (!run.act({ skip: 1 })) setFeedback({ ok: false, q: prev, given: null, n: s.i });
    }
  });

  const answer = (a: unknown) => {
    if (!s || !q) return;
    if (sinceQ < MIN_ANSWER_MS + 50) return;
    const idx = s.i;
    const late = s.perQMs !== null && sinceQ > s.perQMs + 1500;
    const err = run.act({ a });
    if (err) {
      setNote(err);
      return;
    }
    setNote(null);
    const ok = !late && checkMathAnswer(q, a);
    setFeedback({ ok, q, given: String(a), n: idx });
  };

  const clock =
    roundLeft !== null
      ? `${Math.ceil(roundLeft / 1000)}s`
      : qLeft !== null
        ? `${Math.ceil(qLeft / 1000)}s`
        : null;

  return (
    <RunFrame
      game={game}
      difficulty={difficulty}
      run={run}
      onExit={onExit}
      onAgain={onAgain}
      clock={clock}
      result={s ? <MathResult state={s} /> : null}
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-5">
        {s ? (
          <div className="grid grid-cols-3 gap-2">
            <StatTile label="Right" value={s.right} tone="good" />
            <StatTile label="Wrong" value={s.wrong} tone={s.wrong ? 'bad' : undefined} />
            <StatTile
              label={s.roundMs !== null ? 'Answered' : 'Question'}
              value={
                s.roundMs !== null
                  ? s.right + s.wrong
                  : `${Math.min(s.i + 1, s.qs.length)} / ${s.qs.length}`
              }
            />
          </div>
        ) : null}
        {s && (qLeft !== null || roundLeft !== null) ? (
          <div className="h-2 overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
            <div
              className={cn(
                'h-full rounded-full transition-[width] duration-100',
                (qLeft ?? roundLeft ?? 0) < 3000
                  ? 'bg-danger'
                  : 'bg-gradient-to-r from-amber-400 to-orange-500',
              )}
              style={{
                width: `${Math.max(0, Math.min(100, roundLeft !== null ? (roundLeft / s.roundMs!) * 100 : sinceQ < 0 ? 100 : (qLeft! / s.perQMs!) * 100))}%`,
              }}
            />
          </div>
        ) : null}
        {q && s ? (
          <QuestionCard
            key={s.i}
            game={game.id}
            q={q}
            sinceQ={sinceQ}
            stepMs={q.steps ? s.showMs / q.steps.length : 0}
            onAnswer={answer}
            disabled={!playing}
            flash={feedback && feedback.n === s.i - 1 ? feedback.ok : null}
          />
        ) : null}
        {note ? (
          <p className="text-center text-meta text-danger" role="alert">
            {note}
          </p>
        ) : null}
        {feedback && !feedback.ok ? (
          <div
            className="sc-brain-rise flex gap-3 rounded-xl border border-amber-400/40 bg-amber-400/10 p-3"
            role="status"
            data-testid="math-explain"
          >
            <Lightbulb className="mt-0.5 size-5 shrink-0 text-amber-500" />
            <div className="text-meta">
              <div className="font-semibold">
                {feedback.q.prompt}
                {feedback.q.numbers ? ` (${feedback.q.numbers.join(', ')})` : ''}: the answer is{' '}
                {answerText(feedback.q)}
                {feedback.given === null ? ' (time ran out)' : ` (you said ${feedback.given})`}
              </div>
              <div className="text-text-muted">{feedback.q.explain}</div>
            </div>
          </div>
        ) : feedback?.ok ? (
          <p className="text-center text-meta font-semibold text-success">Right!</p>
        ) : null}
      </div>
    </RunFrame>
  );
}

function QuestionCard({
  game,
  q,
  sinceQ,
  stepMs,
  onAnswer,
  disabled,
  flash,
}: {
  game: string;
  q: MathQuestion;
  sinceQ: number;
  stepMs: number;
  onAnswer: (a: unknown) => void;
  disabled: boolean;
  /** How the previous answer went (card animates). */
  flash: boolean | null;
}) {
  const [value, setValue] = React.useState('');
  const input = React.useRef<HTMLInputElement>(null);
  const deep = useGameLook().view === '3d';
  const showing = q.steps && sinceQ < 0;
  React.useEffect(() => {
    if (!showing && !disabled) input.current?.focus();
  }, [showing, disabled]);
  const submit = () => {
    if (!value.trim()) return;
    onAnswer(value.trim());
  };

  // Chain: one step at a time, nothing left on screen.
  const total = (q.steps?.length ?? 0) * stepMs;
  const k = Math.min((q.steps?.length ?? 1) - 1, Math.floor((sinceQ + total) / stepMs));
  const step = q.steps && showing ? q.steps[k]! : null;
  const table = React.useMemo(() => mathTable(q, value, step), [q, value, step]);
  if (deep)
    return (
      <div
        className={cn(
          'rounded-3xl',
          flash === true && 'sc-math-good',
          flash === false && 'sc-math-bad',
        )}
        data-testid="math-table"
      >
        {step !== null ? (
          <p className="text-center text-meta text-text-muted">
            Step {k + 1} of {q.steps!.length}: keep the total in your head
          </p>
        ) : null}
        <SceneView
          game={game}
          scene={table}
          disabled={disabled}
          onAction={(a) => {
            if (isMathKey(a)) setValue((v) => mathTyped(v, a.mathKey));
            else onAnswer((a as { a: unknown }).a);
          }}
        />
      </div>
    );
  if (q.steps && showing) {
    return (
      <div className="flex flex-col gap-2">
        <LookSwitch className="self-end" />
        <div
          className="flex h-72 flex-col items-center justify-center rounded-3xl bg-gradient-to-br from-orange-500 to-purple-700 text-white shadow-xl"
          data-testid="math-chain"
        >
          <div className="text-meta opacity-80">
            Step {k + 1} of {q.steps.length}: keep the total in your head
          </div>
          <div
            key={k}
            className="sc-chain-step text-[5rem] font-black"
            style={{ ['--step-ms' as string]: `${stepMs}ms` }}
          >
            {q.steps[k]}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex flex-col items-center gap-5 rounded-3xl border border-border bg-surface px-4 py-8 shadow-sm',
        flash === true && 'sc-math-good',
        flash === false && 'sc-math-bad',
      )}
      data-testid="math-question"
    >
      <LookSwitch className="-my-4 self-end" />
      <div className="text-meta font-semibold uppercase tracking-wide text-text-muted">
        {q.label}
      </div>
      <div
        className="text-center text-[2.6rem] font-black leading-tight tabular-nums sm:text-[3.2rem]"
        data-testid="math-prompt"
      >
        {q.steps ? 'What is the result?' : q.prompt}
      </div>
      {q.numbers ? (
        <div className="flex flex-wrap justify-center gap-2" aria-label="Numbers to use">
          {q.numbers.map((n, i) => (
            <button
              key={i}
              type="button"
              className="size-14 rounded-2xl bg-gradient-to-br from-amber-400 to-pink-600 text-h3 font-black text-white shadow-md hover:scale-105"
              onClick={() => setValue((v) => `${v}${v && /\d$/.test(v) ? ' + ' : ''}${n}`)}
            >
              {n}
            </button>
          ))}
        </div>
      ) : null}
      {q.kind === 'choice' ? (
        <div
          className={cn(
            'grid w-full max-w-lg gap-3',
            q.choices!.length === 3 ? 'grid-cols-3' : 'grid-cols-2',
          )}
        >
          {q.choices!.map((c, i) => (
            <Button
              key={i}
              size="lg"
              variant="secondary"
              className="h-16 text-h3 font-bold"
              disabled={disabled}
              onClick={() => onAnswer(i)}
              data-testid={`math-choice-${i}`}
            >
              {c}
            </Button>
          ))}
        </div>
      ) : (
        <form
          className="flex w-full max-w-md flex-col items-center gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input
            ref={input}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            disabled={disabled}
            inputMode={q.kind === 'expr' || q.kind === 'fraction' ? 'text' : 'decimal'}
            placeholder={
              q.kind === 'expr' ? 'e.g. (3 + 5) × 2' : q.kind === 'fraction' ? 'a/b' : 'Your answer'
            }
            aria-label="Your answer"
            data-testid="math-input"
            autoComplete="off"
            className="h-16 w-full rounded-2xl border-2 border-border bg-bg text-center text-h2 font-bold tabular-nums outline-none focus:border-accent"
          />
          <Keypad
            expr={q.kind === 'expr'}
            frac={q.kind === 'fraction'}
            onKey={(k) => setValue((v) => (k === 'del' ? v.slice(0, -1) : v + k))}
            onEnter={submit}
          />
        </form>
      )}
    </div>
  );
}

function Keypad({
  expr,
  frac,
  onKey,
  onEnter,
}: {
  expr: boolean;
  frac: boolean;
  onKey: (k: string) => void;
  onEnter: () => void;
}) {
  const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '-', '0', '.'];
  const extra = expr ? ['+', '−', '×', '÷', '(', ')'] : frac ? ['/'] : [];
  return (
    <div className="grid w-full grid-cols-3 gap-2" aria-label="Keypad">
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          className="h-12 rounded-xl bg-surface-raised text-h3 font-semibold hover:bg-accent/15"
          onClick={() => onKey(k === '-' ? '-' : k)}
        >
          {k === '-' ? '±' : k}
        </button>
      ))}
      {extra.map((k) => (
        <button
          key={k}
          type="button"
          className="h-12 rounded-xl bg-accent/10 text-h3 font-semibold text-accent hover:bg-accent/20"
          onClick={() => onKey(k === '−' ? '-' : k)}
        >
          {k}
        </button>
      ))}
      <button
        type="button"
        aria-label="Delete"
        className="flex h-12 items-center justify-center rounded-xl bg-surface-raised hover:bg-danger/15"
        onClick={() => onKey('del')}
      >
        <Delete />
      </button>
      <button
        type="button"
        className="col-span-2 flex h-12 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 font-semibold text-white shadow-md hover:brightness-110"
        onClick={onEnter}
        data-testid="math-submit"
      >
        <Check /> Enter
      </button>
    </div>
  );
}

function MathResult({ state }: { state: MathRoundState }) {
  const st = mathStats(state);
  const asked = state.answers.map((a, i) => ({ a, q: state.qs[i]! }));
  const missed = asked.filter((x) => !x.a.ok);
  return (
    <div className="flex flex-col gap-4" data-testid="math-result">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatTile label="Correct answers" value={st.right} tone="good" />
        <StatTile label="Incorrect answers" value={st.wrong} tone={st.wrong ? 'bad' : undefined} />
        <StatTile label="Accuracy" value={`${st.accuracy}%`} />
        <StatTile label="Average response" value={`${((st.avgMs ?? 0) / 1000).toFixed(1)}s`} />
        <StatTile
          label="Fastest right answer"
          value={st.fastestMs ? `${(st.fastestMs / 1000).toFixed(1)}s` : '–'}
        />
        <StatTile label="Score" value={state.score.toLocaleString('en-US')} />
      </div>
      {missed.length ? (
        <div className="rounded-2xl border border-border bg-surface p-4">
          <h3 className="mb-2 text-label font-semibold">Learn from the ones you missed</h3>
          <ul className="flex flex-col gap-2">
            {missed.map(({ a, q }, i) => (
              <li key={i} className="flex gap-2 rounded-xl bg-surface-raised p-3 text-meta">
                <X className="mt-0.5 size-4 shrink-0 text-danger" />
                <div>
                  <div className="font-semibold">
                    {q.prompt}
                    {q.numbers ? ` (${q.numbers.join(', ')})` : ''} → {answerText(q)}
                    <span className="font-normal text-text-muted">
                      {a.given === null ? ' · time ran out' : ` · you said ${a.given}`}
                    </span>
                  </div>
                  <div className="text-text-muted">{q.explain}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-center text-label font-semibold text-success">
          Every answer right. Try the next level!
        </p>
      )}
    </div>
  );
}
