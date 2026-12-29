'use client';
import * as React from 'react';
import { NonRedeemable } from '../rewards/policy';
import {
  ArrowRight, CalendarCheck, CalendarRange, Check, Coins, Flag as FlagIcon, FlaskConical, Hourglass, Landmark,
  Languages, Lightbulb, MapPinned, Moon, Orbit, Rocket, Ruler, Shapes, Shuffle, Utensils, X,
  type LucideIcon,
} from 'lucide-react'; // prettier-ignore
import {
  LEARN_BADGES,
  LEARN_CLASSIC_QUIZZES,
  LEARN_LEVELS,
  LEARN_PASS,
  LEARN_QUIZZES,
  LEARN_SUBJECTS,
  isLearnSubject,
  learnLevelOf,
  learnRound,
  learnRoundSize,
  learnWeekOf,
  type LearnBank,
  type LearnLevel,
  type LearnMarked,
  type LearnMarkedQuestion,
  type LearnQuestion,
  type LearnQuizId,
  type LearnRoundView,
  type LearnSubjectId,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { localDay } from '@/lib/games-hub';
import { loadBank } from '@/lib/learning';
import { Flag } from '../brain/geo/geo-visuals';
import { Shape } from './country-page';
import {
  Cheer,
  LearnPage,
  Press,
  Reveal,
  Ring,
  Section,
  Tabs,
  Tint,
  paletteVars,
  useCategory,
  useKit,
} from './kit';
import { MODULE_ICON } from './learn-ui';
import { Pic } from './library';
import { useMine } from './me';
import { Globe } from './solar/parts';
import { SubjectArt } from './subject-art';
import { CertificateButton } from './subjects';

/**
 * Daily Challenges (docs/learning-hub.md → Quizzes). Signed in, the server asks and marks; the
 * browser never holds an answer before it was given. Without an account it is practice on this
 * device, and says so.
 */
export const QUIZ_ICON: Record<LearnQuizId, LucideIcon> = {
  ...(Object.fromEntries(LEARN_SUBJECTS.map((s) => [s.id, MODULE_ICON[s.id]])) as Record<LearnSubjectId, LucideIcon>),
  weekly: CalendarRange,
  mixed: Shuffle, flags: FlagIcon, capitals: MapPinned, shapes: Shapes, money: Coins,
  languages: Languages, heritage: Landmark, food: Utensils, history: Hourglass, makers: Lightbulb,
  science: FlaskConical, planets: Orbit, moons: Moon, distances: Ruler, cosmos: Rocket,
}; // prettier-ignore

export interface RoundAsk {
  quiz: LearnQuizId;
  level: LearnLevel;
  daily?: boolean;
  path?: string;
  lesson?: string;
}
interface Playing {
  view: LearnRoundView;
  /** Practice on this device: the marked questions. */
  key?: LearnMarkedQuestion[];
}

function Picture({ q }: { q: LearnQuestion }) {
  if (q.flag)
    return (
      <Flag code={q.flag} alt="A flag" className="lh-flag mx-auto w-full max-w-64 shadow-xl" />
    );
  if (q.shape) return <Shape code={q.shape} className="lh-text mx-auto h-48 max-w-full" />;
  if (q.body)
    return (
      <span className="flex h-44 items-center justify-center">
        <Globe id={q.body} size={q.body === 'saturn' ? 88 : 150} turn />
      </span>
    );
  if (q.pic) return <QuizPic q={q.pic} />;
  return null;
}
/** Only a real photo helps with a question; without one the words are enough. */
function QuizPic({ q }: { q: string }) {
  return (
    <Pic q={q} kind="page" only className="mx-auto aspect-[3/2] w-full max-w-72 rounded-2xl" />
  );
}

export function Round({ ask, onLeave }: { ask: RoundAsk; onLeave: () => void }) {
  const mine = useMine();
  const { call, reload } = mine;
  const c = useCategory(isLearnSubject(ask.quiz) ? ask.quiz : 'daily');
  const [play, setPlay] = React.useState<Playing | null>(null);
  const [error, setError] = React.useState('');
  const [at, setAt] = React.useState(0);
  const [choice, setChoice] = React.useState<number | null>(null);
  const [marked, setMarked] = React.useState<LearnMarked | null>(null);
  const [log, setLog] = React.useState<boolean[]>([]);
  const [done, setDone] = React.useState<NonNullable<LearnMarked['result']> | null>(null);
  const [again, setAgain] = React.useState(0);
  const next = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    let live = true;
    setPlay(null);
    setError('');
    setAt(0);
    setChoice(null);
    setMarked(null);
    setLog([]);
    setDone(null);
    const start = async (): Promise<Playing> => {
      if (call)
        return { view: await call<LearnRoundView>('POST', '/v1/learning/rounds', { ...ask, day: localDay() }) }; // prettier-ignore
      const bank: LearnBank = await loadBank();
      const daily = !!ask.daily;
      const quiz = daily ? 'mixed' : ask.quiz;
      const level = daily ? 'intermediate' : learnLevelOf(quiz, ask.level);
      const seed = daily ? `daily ${localDay()}` : quiz === 'weekly' ? `weekly ${learnWeekOf(localDay())}` : String(Math.random()); // prettier-ignore
      const key = learnRound(bank, quiz, level, seed);
      return { view: { id: '', quiz, level, daily, questions: key }, key };
    };
    start().then(
      (p) => {
        if (!live) return;
        // A challenge that was left goes on where it stopped.
        const done = p.view.done ?? [];
        setLog(done);
        setAt(Math.min(done.length, p.view.questions.length - 1));
        setPlay(p);
      },
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [ask, call, again]);
  React.useEffect(() => {
    if (marked) next.current?.focus({ preventScroll: true });
  }, [marked]);

  const answer = async (i: number) => {
    if (!play || choice !== null) return;
    setChoice(i);
    setError('');
    try {
      const k = play.key?.[at];
      const m: LearnMarked = k
        ? { ok: k.right === i, right: k.right, why: k.why }
        : await call!<LearnMarked>('POST', `/v1/learning/rounds/${play.view.id}/answers`, {
            at,
            choice: i,
          });
      setMarked(m);
      setLog((l) => [...l, m.ok]);
    } catch (e) {
      setChoice(null);
      setError((e as Error).message);
    }
  };
  const go = () => {
    if (!play || !marked) return;
    if (at + 1 < play.view.questions.length) {
      setAt(at + 1);
      setChoice(null);
      setMarked(null);
      return;
    }
    const right = log.filter(Boolean).length;
    setDone(marked.result ?? { right, total: log.length, points: 0, badges: [], lesson: false });
    if (call) reload();
  };

  const total = play?.view.questions.length ?? learnRoundSize(ask.quiz);
  const oneLevel = ask.daily || ask.quiz === 'weekly' || isLearnSubject(ask.quiz);
  const q = play?.view.questions[at];
  return (
    <Tint
      palette={c.palette}
      className="lh-page mx-auto w-full max-w-3xl space-y-4 p-4 md:p-6"
      data-testid="learn-round"
    >
      <header className="lh-hero rounded-3xl p-5">
        <span aria-hidden className="lh-hero-light" />
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-h2 text-white">
              {ask.daily
                ? 'Today’s challenge'
                : isLearnSubject(ask.quiz)
                  ? c.label
                  : LEARN_QUIZZES[play?.view.quiz ?? ask.quiz].label}
            </h1>
            <p className="text-label font-normal text-white/90">
              {oneLevel ? `${total} questions` : LEARN_LEVELS[play?.view.level ?? ask.level].label}
              {call ? '' : ' · Practice on this device, not counted'}
            </p>
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={onLeave}
            className="border border-white/35 text-white hover:bg-white/15 hover:text-white"
          >
            <X aria-hidden /> Leave
          </Button>
        </div>
        <ol className="mt-4 flex gap-1.5" aria-label={`Question ${at + 1} of ${total}`}>
          {Array.from({ length: total }, (_, i) => (
            <li
              key={i}
              className={cn(
                'h-2 flex-1 rounded-full transition-colors duration-500',
                i < log.length
                  ? log[i]
                    ? 'bg-[#4ade80]'
                    : 'bg-[#fda4af]'
                  : i === at
                    ? 'bg-white'
                    : 'bg-white/25',
              )}
            />
          ))}
        </ol>
      </header>

      {done ? (
        <Result
          done={done}
          ask={ask}
          log={log}
          onAgain={ask.daily || ask.quiz === 'weekly' ? undefined : () => setAgain((n) => n + 1)}
          onLeave={onLeave}
        />
      ) : error && !q ? (
        <div className="lh-card space-y-3 p-6 text-center">
          <p className="text-body text-text">{error}</p>
          <Button onClick={() => setAgain((n) => n + 1)}>Try again</Button>
        </div>
      ) : !q ? (
        <div className="lh-wait h-96" role="status" aria-label="Preparing the questions" />
      ) : (
        <div key={at} className="lh-card lh-page p-5 md:p-7">
          {isLearnSubject(ask.quiz) ? (
            <SubjectArt
              id={ask.quiz}
              className="lh-soft mx-auto h-24 rounded-2xl px-4 [filter:saturate(.9)]"
            />
          ) : (
            <Picture q={q} />
          )}
          <h2 className="mt-5 text-center text-h2 text-text" data-testid="learn-question">
            {q.ask}
          </h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {q.options.map((o, i) => {
              const isRight = marked?.right === i;
              const isWrong = marked && choice === i && !marked.ok;
              return (
                <button
                  key={o}
                  type="button"
                  disabled={choice !== null}
                  onClick={() => void answer(i)}
                  data-testid="learn-option"
                  className={cn(
                    'flex min-h-14 items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left text-body font-semibold transition-colors',
                    isRight
                      ? 'lh-right border-[#15803d] bg-[#15803d] text-white'
                      : isWrong
                        ? 'lh-wrong border-[#be123c] bg-[#be123c] text-white'
                        : marked
                          ? 'border-border bg-surface text-text-muted'
                          : choice === i
                            ? 'border-[var(--lh-accent)] bg-surface text-text'
                            : 'border-border bg-surface text-text hover:border-[var(--lh-accent)] hover:bg-surface-raised',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'flex size-7 shrink-0 items-center justify-center rounded-full text-label',
                      isRight || isWrong ? 'bg-white/25' : 'lh-soft lh-text',
                    )}
                  >
                    {isRight ? (
                      <Check className="size-4" />
                    ) : isWrong ? (
                      <X className="size-4" />
                    ) : (
                      'ABCD'[i]
                    )}
                  </span>
                  <span className="min-w-0">{o}</span>
                </button>
              );
            })}
          </div>
          {/* Its room is kept, so nothing moves when the answer comes. */}
          <div
            className="mt-5 flex min-h-20 flex-col items-center justify-between gap-4 sm:flex-row"
            aria-live="polite"
          >
            {marked ? (
              <>
                <p className="text-body text-text">
                  <strong>{marked.ok ? 'Right. ' : 'Not this time. '}</strong>
                  {marked.why}
                </p>
                <Button
                  ref={next}
                  onClick={go}
                  className="lh-fill w-full shrink-0 hover:opacity-90 sm:w-auto"
                  data-testid="learn-next"
                >
                  {at + 1 < total ? 'Next question' : 'See the result'} <ArrowRight aria-hidden />
                </Button>
              </>
            ) : error ? (
              <p className="text-body text-danger">{error} Choose again.</p>
            ) : null}
          </div>
        </div>
      )}
    </Tint>
  );
}

function Result({
  done,
  ask,
  log,
  onAgain,
  onLeave,
}: {
  done: NonNullable<LearnMarked['result']>;
  ask: RoundAsk;
  log: boolean[];
  onAgain?: () => void;
  onLeave: () => void;
}) {
  const c = useCategory(isLearnSubject(ask.quiz) ? ask.quiz : 'daily');
  const { call, me } = useMine();
  const part = done.right / done.total;
  const badges = LEARN_BADGES.filter((b) => done.badges.includes(b.id));
  return (
    <div
      className="lh-card relative overflow-hidden p-6 text-center md:p-10"
      data-testid="learn-result"
      role="status"
    >
      {part >= 0.7 || badges.length ? <Cheer palette={c.palette} /> : null}
      <Ring part={part} size={150} label={`${done.right} of ${done.total} right`}>
        <span className="text-display">{done.right}</span>
        <span className="text-label font-normal text-text-muted"> of {done.total}</span>
      </Ring>
      <h2 className="mt-4 text-h1 text-text">
        {part === 1
          ? 'Every single one!'
          : part >= 0.7
            ? 'Very well done'
            : part >= 0.4
              ? 'Good practice'
              : 'Every try teaches something'}
      </h2>
      {call ? (
        <p className="mt-1 text-body text-text-muted">
          {done.points} {done.points === 1 ? 'point' : 'points'} earned{' '}
          <NonRedeemable about="all" className="ms-1" />
        </p>
      ) : (
        <p className="mt-1 text-body text-text-muted">
          Practice rounds aren’t counted. Sign in to keep your results.
        </p>
      )}
      {ask.path ? (
        <p className="mt-2 text-body text-text">
          {done.lesson
            ? 'This step of your journey is done.'
            : `You need ${LEARN_PASS} right answers for this step. Have another go.`}
        </p>
      ) : null}
      {ask.path && done.lesson && me.finished[ask.path] ? (
        <div className="mt-4">
          <p className="mb-2 text-h3 text-text">You walked the whole journey.</p>
          <CertificateButton id={ask.path} />
        </div>
      ) : null}
      {badges.length ? (
        <ul className="mt-5 flex flex-wrap justify-center gap-3">
          {badges.map((b) => (
            <li key={b.id} className="lh-fill lh-pop rounded-2xl px-4 py-3">
              <span className="block text-label">New badge</span>
              <span className="block text-body font-semibold">{b.label}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="sr-only">
        {log.map((ok, i) => `Question ${i + 1}: ${ok ? 'right' : 'wrong'}.`).join(' ')}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {onAgain ? (
          <Button onClick={onAgain} className="lh-fill hover:opacity-90">
            Play again
          </Button>
        ) : null}
        <Button variant="secondary" onClick={onLeave}>
          Done
        </Button>
      </div>
    </div>
  );
}

/** Choose a quiz and a level. */
export function QuizPage({
  onBack,
  onRound,
}: {
  onBack: () => void;
  onRound: (r: RoundAsk) => void;
}) {
  const { me, call } = useMine();
  const [level, setLevel] = React.useState<LearnLevel>('beginner');
  const { categories } = useKit();
  const today = localDay();
  const did = !!me.dailyDone && me.dailyDone >= today;
  const didWeek = !!me.weeklyDone && me.weeklyDone >= learnWeekOf(today);
  const [n] = me.days[today] ?? [0, 0];
  const best = (id: LearnQuizId) =>
    Math.max(0, ...me.results.filter((r) => r.quiz === id && (r.level === level || isLearnSubject(id))).map((r) => r.right)); // prettier-ignore
  return (
    <LearnPage
      category="daily"
      onBack={onBack}
      text="From black holes to break-even points. Every answer is explained, and every subject has a quiz of its own."
      art={
        <div className="flex flex-wrap items-center justify-center gap-6 rounded-3xl bg-white/12 p-5 lg:justify-start">
          <CalendarCheck aria-hidden className="size-16 shrink-0" strokeWidth={1.3} />
          <div className="min-w-0 flex-1">
            <p className="text-h3 text-white">Today’s challenge</p>
            <p className="mt-1 text-label font-normal text-white/90">
              {did
                ? 'Done for today. A new one starts tomorrow.'
                : 'The same ten questions for everybody, once a day.'}
            </p>
            <Button
              className="mt-3 bg-white text-[var(--lh-deep)] hover:bg-white/90"
              disabled={did}
              onClick={() => onRound({ quiz: 'mixed', level: 'intermediate', daily: true })}
              data-testid="learn-daily"
            >
              {did ? 'Done' : 'Start'}
            </Button>
          </div>
        </div>
      }
    >
      <Reveal>
        <div
          className="lh-hero flex flex-wrap items-center gap-5 rounded-3xl p-6"
          style={paletteVars('plum')}
        >
          <span aria-hidden className="lh-hero-light" />
          <CalendarRange aria-hidden className="size-14 shrink-0" strokeWidth={1.3} />
          <div className="min-w-0 flex-1 basis-60">
            <p className="text-h2 text-white">This week’s challenge</p>
            <p className="mt-1 text-body text-white/95">
              {didWeek
                ? 'You have done it. A new one starts on Monday.'
                : 'One question from each of the 18 subjects. You can stop and go on later.'}
            </p>
          </div>
          <Button
            size="lg"
            disabled={didWeek}
            data-testid="learn-weekly"
            onClick={() => onRound({ quiz: 'weekly', level: 'intermediate' })}
            className="bg-white text-[var(--lh-deep)] hover:bg-white/90"
          >
            {didWeek ? 'Done' : 'Start'}
          </Button>
        </div>
      </Reveal>
      <Section
        title="Quizzes by subject"
        text="Ten questions each. A right answer is worth 2 points."
      >
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {categories
            .filter((k) => k.on && k.group === 'subjects')
            .map((k, i) => {
              const id = k.id as LearnSubjectId;
              const top = best(id);
              return (
                <Reveal as="li" key={id} i={i % 6} className="flex">
                  <Tint palette={k.palette} className="flex w-full">
                    <Press
                      tilt
                      onClick={() =>
                        onRound({ quiz: id, level: 'intermediate', path: id, lesson: 'quiz' })
                      }
                      data-testid={`learn-quiz-${id}`}
                    >
                      <span className="lh-hero flex h-24 items-center justify-center">
                        <SubjectArt id={id} className="h-20" />
                      </span>
                      <span className="flex flex-1 flex-col p-3">
                        <span className="text-label text-text">{k.label}</span>
                        <span className="lh-text mt-auto pt-1 text-meta">
                          {top ? `Best ${top} of 10` : 'Not played yet'}
                        </span>
                      </span>
                    </Press>
                  </Tint>
                </Reveal>
              );
            })}
        </ul>
      </Section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          label="Level"
          value={level}
          onChange={setLevel}
          tabs={(Object.keys(LEARN_LEVELS) as LearnLevel[]).map((id) => ({
            id,
            label: LEARN_LEVELS[id].label,
          }))}
        />
        <p className="text-label font-normal text-text-muted">
          {call
            ? me.prefs.goal
              ? `${n} of ${me.prefs.goal} questions today`
              : `${n} questions today`
            : 'You are practising. Sign in to keep your results.'}
        </p>
      </div>
      <Section
        title="Places and things"
        text={`Each right answer on this level is worth ${LEARN_LEVELS[level].points} ${LEARN_LEVELS[level].points === 1 ? 'point' : 'points'}`}
      >
        <ul className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
          {LEARN_CLASSIC_QUIZZES.map((id, i) => {
            const Icon = QUIZ_ICON[id];
            const top = best(id);
            return (
              <Reveal as="li" key={id} i={i % 4} className={cn('flex', !i && 'lg:col-span-2')}>
                <Press
                  tilt
                  onClick={() => onRound({ quiz: id, level })}
                  data-testid={`learn-quiz-${id}`}
                  className={cn('p-5', !i && 'lh-fill !border-transparent')}
                >
                  <span className="flex items-start justify-between gap-3">
                    <span
                      className={cn(
                        'flex size-12 items-center justify-center rounded-2xl',
                        i ? 'lh-soft lh-text' : 'bg-white/15',
                      )}
                    >
                      <Icon aria-hidden className="lh-wag size-6" />
                    </span>
                    {top ? (
                      <span className={cn('text-label', i ? 'lh-text' : 'text-white')}>
                        Best {top} of 10
                      </span>
                    ) : null}
                  </span>
                  <span className={cn('mt-4 block text-h3', i ? 'text-text' : 'text-white')}>
                    {LEARN_QUIZZES[id].label}
                  </span>
                  <span
                    className={cn(
                      'block text-label font-normal',
                      i ? 'text-text-muted' : 'text-white/90',
                    )}
                  >
                    {LEARN_QUIZZES[id].text}
                  </span>
                </Press>
              </Reveal>
            );
          })}
        </ul>
      </Section>
    </LearnPage>
  );
}
