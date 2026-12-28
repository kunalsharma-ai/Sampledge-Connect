'use client';
import * as React from 'react';
import {
  ArrowRight,
  Award,
  BookOpenText,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock,
  Hand,
  Play,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  LEARN_PASS,
  LEARN_PATHS,
  LEARN_SUBJECTS,
  learnDice,
  learnNextLesson,
  learnNumber,
  type LearnCertificate,
  type LearnLesson,
  type LearnModuleId,
  type LearnPart,
  type LearnRead,
  type LearnRef,
  type LearnSubject,
  type LearnSubjectFact,
  type LearnSubjectId,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { localDay } from '@/lib/games-hub';
import { loadSubject, useLoaded } from '@/lib/learning';
import { prefersReducedMotion } from '@/lib/motion-pref';
import { LAB_NAMES } from './lab-names';
import {
  Backdrop, Cheer, Count, LearnPage, Press, Reveal, Ring, Section, Tint, Waiting, Words,
  paletteVars, useCategory, useKit,
} from './kit'; // prettier-ignore
import { ModuleTile } from './learn-ui';
import { Out, SaveButton } from './library';
import { useMine } from './me';
import { pathPart } from './paths';
import { ShareCardButton, ShareCardWindow, type ShareCard } from './share-card';
import { SubjectArt } from './subject-art';

/**
 * The 18 subjects (docs/learning-hub.md → Subjects): a page, a reader and a session to tap through.
 * What they say comes from `/learn/data/subjects`, and everything there names its sources.
 */
const SubjectLab = React.lazy(() => import('./labs'));

/** Where the hub has more to look up about a subject. */
const MORE: Record<LearnSubjectId, LearnModuleId[]> = {
  'sub-science': ['science', 'inventions'],
  'sub-space': ['solar', 'space'],
  'sub-geography': ['globe', 'countries', 'atlas'],
  'sub-history': ['history', 'heritage'],
  'sub-ai': ['science', 'people'],
  'sub-body': ['science', 'people'],
  'sub-nature': ['nature', 'atlas'],
  'sub-ocean': ['nature', 'atlas'],
  'sub-mind': ['people', 'facts'],
  'sub-business': ['money', 'inventions'],
  'sub-finance': ['money', 'countries'],
  'sub-maths': ['science', 'people'],
  'sub-cultures': ['culture', 'food', 'languages'],
  'sub-inventions': ['inventions', 'people'],
  'sub-general': ['facts', 'flags', 'time'],
  'sub-future': ['solar', 'science'],
  'sub-environment': ['nature', 'atlas'],
  'sub-growth': ['languages', 'people'],
};
export const subjectPath = (id: LearnSubjectId) => LEARN_PATHS.find((p) => p.id === id)!;
export const subjectOf = (item: string) => item.split(':')[0] as LearnSubjectId;

export const Refs = ({ src, className }: { src: LearnRef[]; className?: string }) => (
  <p className={cn('text-meta font-normal text-text-subtle', className)}>
    {src.length > 1 ? 'Sources' : 'Source'}:{' '}
    {src.map(([name, url], i) => (
      <React.Fragment key={url}>
        {i ? '; ' : null}
        <Out href={url}>{name}</Out>
      </React.Fragment>
    ))}
  </p>
);
export const factCard = (
  f: LearnSubjectFact,
  c: { palette: ShareCard['palette']; label: string },
): ShareCard => ({
  subject: subjectOf(f.id),
  palette: c.palette,
  label: c.label,
  title: f.title,
  text: f.text,
  foot: `Source: ${f.src[0]![0]}`,
});

/** Runs once when most of it has been on screen for a moment. */
function Seen({
  onSeen,
  past,
  children,
}: {
  onSeen: () => void;
  /** Being further down the page counts too: the end of a reading can be jumped over. */
  past?: boolean;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const then = React.useRef(onSeen);
  then.current = onSeen;
  React.useEffect(() => {
    let t = 0;
    const o = new IntersectionObserver(
      ([e]) => {
        clearTimeout(t);
        if (e!.isIntersecting)
          t = window.setTimeout(() => {
            o.disconnect();
            then.current();
          }, 1500);
      },
      {
        threshold: 0.6,
        ...(past && {
          root: ref.current?.closest('[data-testid="learning-hub"]'),
          rootMargin: '99999px 0px 0px 0px',
        }),
      },
    );
    if (ref.current) o.observe(ref.current);
    return () => {
      clearTimeout(t);
      o.disconnect();
    };
  }, [past]);
  return <div ref={ref}>{children}</div>;
}

const Failed = ({ retry, onBack }: { retry: () => void; onBack: () => void }) => (
  <StateView
    state="error"
    title="This subject could not be loaded"
    description="Check your connection and try again."
    action={
      <span className="flex gap-2">
        <Button onClick={retry}>Try again</Button>
        <Button variant="secondary" onClick={onBack}>
          Back
        </Button>
      </span>
    }
  />
);

// ─── a subject's page ───────────────────────────────────────────────────────

type Stop = 'facts' | 'lab' | 'read' | 'chart' | 'cards' | 'quiz';
const STOPS: [Stop, string][] = [
  ['facts', 'Facts'],
  ['lab', 'Try it'],
  ['read', 'Read'],
  ['chart', 'In numbers'],
  ['cards', 'Knowledge cards'],
  ['quiz', 'Quiz'],
];
export function SubjectPage({
  id,
  start,
  canQuiz,
  onBack,
  onSession,
  onRead,
  onQuiz,
  onSubject,
  onCategory,
}: {
  id: LearnSubjectId;
  /** A part of the page (`lab`, `chart`) or a fact to stand first. */
  start?: string;
  canQuiz: boolean;
  onBack: () => void;
  onSession: () => void;
  onRead: (id: string) => void;
  onQuiz: () => void;
  onSubject: (id: LearnSubjectId) => void;
  onCategory: (id: string) => void;
}) {
  const { data: s, error, retry } = useLoaded(loadSubject(id));
  const c = useCategory(id);
  const { categories, motion } = useKit();
  const { me, visit, lesson } = useMine();
  const path = subjectPath(id);
  const done = me.paths[id];
  const next = learnNextLesson(path, done);
  const part = pathPart(path, done);
  const page = React.useRef<HTMLDivElement>(null);
  const to = React.useCallback(
    (stop: string) =>
      page.current?.querySelector(`[data-stop="${stop}"]`)?.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      }),
    [],
  );
  const notes = React.useRef({ visit, label: c.label });
  notes.current = { visit, label: c.label };
  React.useEffect(
    () => notes.current.visit({ kind: 'subject', id, name: notes.current.label, shelf: id }),
    [id],
  );
  React.useEffect(() => {
    if (s && start) {
      // The hub has just put the new page at its top.
      const t = setTimeout(() => to(start.includes(':') ? 'facts' : start), 80);
      return () => clearTimeout(t);
    }
  }, [s, start, to]);
  const open = (l: LearnLesson) => {
    if ('quiz' in l.open) return onQuiz();
    const p = (l.open as { part: LearnPart }).part;
    if (p === 'session') onSession();
    else if (p === 'read-1' || p === 'read-2') onRead(s!.reads[p === 'read-1' ? 0 : 1]!.id);
    else to(p);
  };
  if (error) return <Failed retry={retry} onBack={onBack} />;
  const order = LEARN_SUBJECTS.findIndex((x) => x.id === id);
  const others = [1, 2, 3, 4]
    .map((n) => LEARN_SUBJECTS[(order + n * 5) % LEARN_SUBJECTS.length]!)
    .flatMap((x) => categories.find((k) => k.id === x.id && k.on) ?? []);
  return (
    <div ref={page}>
      <LearnPage
        category={id}
        onBack={onBack}
        art={<SubjectArt id={id} live={motion === 'full'} className="mx-auto max-h-64 w-full" />}
        tools={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="lg"
              onClick={onSession}
              disabled={!s}
              data-testid="learn-session-open"
              className="bg-white text-[var(--lh-deep)] hover:bg-white/90"
            >
              <Play aria-hidden /> Quick session
            </Button>
            <SaveButton onDark item={{ kind: 'subject', id, name: c.label, shelf: id }} />
          </div>
        }
      >
        <Journey path={path} done={done} part={part} next={next} canQuiz={canQuiz} onOpen={s ? open : undefined} /> {/* prettier-ignore */}
        <nav
          aria-label={`Parts of ${c.label}`}
          className="lh-shelf sticky top-0 z-20 !mx-0 !gap-2 rounded-b-2xl bg-bg/95 !px-1 !py-2 backdrop-blur"
        >
          {STOPS.filter(([x]) => canQuiz || x !== 'quiz').map(([x, label]) => (
            <button
              key={x}
              type="button"
              onClick={() => to(x)}
              className="h-10 whitespace-nowrap rounded-full border border-border bg-surface px-4 text-label text-text transition-colors hover:border-[var(--lh-accent)]"
            >
              {label}
            </button>
          ))}
        </nav>
        {s ? (
          <div className="space-y-12 pt-2 [&>*]:scroll-mt-20">
            <Section title="Did you know?" text="Press a card for the story behind it" data-stop="facts">
              <Facts list={s.facts} first={start} />
            </Section>
            <Section title={LAB_NAMES[id][0]} text={LAB_NAMES[id][1]} data-stop="lab">
              <div
                className="lh-card p-4 md:p-6"
                data-testid="learn-lab"
                onClickCapture={() => lesson(id, 'lab')}
                onChangeCapture={() => lesson(id, 'lab')}
              >
                <React.Suspense fallback={<div className="lh-wait h-80" />}>
                  <SubjectLab id={id} />
                </React.Suspense>
              </div>
            </Section>
            <Section title="Short readings" text="About three minutes each" data-stop="read">
              <ul className="grid gap-4 lg:grid-cols-2">
                {s.reads.map((r, i) => (
                  <Reveal as="li" key={r.id} i={i} from={i ? 'right' : 'left'} className="flex">
                    <ReadCard read={r} did={done?.includes(`read-${i + 1}`)} onOpen={() => onRead(r.id)} /> {/* prettier-ignore */}
                  </Reveal>
                ))}
              </ul>
            </Section>
            <Section title="In numbers" data-stop="chart">
              <Seen onSeen={() => lesson(id, 'chart')}>
                <Infographic chart={s.chart} />
              </Seen>
            </Section>
            <Section title="Knowledge cards" text="Say what the word means, then turn the card. The meanings are in our own words." data-stop="cards">
              <ul className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-3">
                {s.terms.map(([word, meaning], i) => (
                  <Reveal as="li" key={word} i={i % 3} from="flip">
                    <Term word={word} meaning={meaning} />
                  </Reveal>
                ))}
              </ul>
            </Section>
            {canQuiz ? (
              <Reveal data-stop="quiz">
                <div className="lh-hero flex flex-wrap items-center gap-5 rounded-3xl p-6 md:p-8">
                  <span aria-hidden className="lh-hero-light" />
                  <Backdrop kind="rays" />
                  <CircleHelp aria-hidden className="size-14 shrink-0" strokeWidth={1.3} />
                  <div className="min-w-0 flex-1 basis-64">
                    <h2 className="text-h1 text-white">What stayed with you?</h2>
                    <p className="mt-1 text-body text-white/95">
                      Ten questions about {c.label}, each with an explanation. {LEARN_PASS} right
                      answers finish the journey’s last step.
                    </p>
                  </div>
                  <Button
                    size="lg"
                    onClick={onQuiz}
                    data-testid="learn-subject-quiz"
                    className="bg-white text-[var(--lh-deep)] hover:bg-white/90"
                  >
                    Take the quiz <ArrowRight aria-hidden />
                  </Button>
                </div>
              </Reveal>
            ) : null}
            <Section title="Keep exploring">
              <ul className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
                {[
                  ...MORE[id].flatMap((m) => categories.find((k) => k.id === m && k.on) ?? []),
                  ...others,
                ]
                  .slice(0, 4)
                  .map((k, i) => (
                    <Reveal as="li" key={k.id} i={i} className="flex">
                      <Tint palette={k.palette} className="flex w-full">
                        <Press
                          tilt
                          className="p-4"
                          onClick={() =>
                            k.group === 'subjects'
                              ? onSubject(k.id as LearnSubjectId)
                              : onCategory(k.id)
                          }
                        >
                          <ModuleTile id={k.id} />
                          <span className="mt-3 block text-body font-semibold text-text">{k.label}</span>
                          <span className="block text-label font-normal text-text-muted">{k.text}</span>
                        </Press>
                      </Tint>
                    </Reveal>
                  ))}
              </ul>
            </Section>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Waiting n={6} className="h-56" />
          </div>
        )}
      </LearnPage>
    </div>
  ); // prettier-ignore
}

/** Six steps with their ticks; the last one is a quiz that the server marks. */
function Journey({
  path,
  done,
  part,
  next,
  canQuiz,
  onOpen,
}: {
  path: (typeof LEARN_PATHS)[number];
  done: string[] | undefined;
  part: number;
  next: LearnLesson | undefined;
  canQuiz: boolean;
  onOpen?: (l: LearnLesson) => void;
}) {
  const { call, me } = useMine();
  const list = path.lessons.filter((l) => canQuiz || !('quiz' in l.open));
  const n = list.filter((l) => done?.includes(l.id)).length;
  return (
    <section aria-label="Your journey" className="lh-card p-4 md:p-6" data-testid="learn-journey">
      <div className="flex flex-wrap items-center gap-4">
        <Ring part={n / list.length} size={64} label={`${n} of ${list.length} steps done`}>
          {n}/{list.length}
        </Ring>
        <div className="min-w-0 flex-1 basis-52">
          <h2 className="text-h3 text-text">
            {next ? (n ? 'Your journey goes on' : 'Your journey in six steps') : 'Journey finished'}
          </h2>
          <p className="text-label font-normal text-text-muted">
            {next
              ? `Next: ${next.label}`
              : 'Every step stays open. Come back to it whenever you like.'}
          </p>
        </div>
        {next ? (
          <Button
            className="lh-fill w-full hover:opacity-90 sm:w-auto"
            disabled={!onOpen || (!canQuiz && 'quiz' in next.open)}
            onClick={() => onOpen?.(next)}
          >
            {part ? 'Continue' : 'Start'} <ArrowRight aria-hidden />
          </Button>
        ) : call && me.finished[path.id] ? (
          <CertificateButton id={path.id} />
        ) : null}
      </div>
      <ol className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {list.map((l, i) => {
          const did = done?.includes(l.id);
          return (
            <li key={l.id}>
              <button
                type="button"
                disabled={!onOpen}
                onClick={() => onOpen?.(l)}
                className={cn(
                  'flex h-full w-full items-center gap-2.5 rounded-xl border p-2.5 text-left transition-colors',
                  l === next
                    ? 'border-[var(--lh-accent)]'
                    : 'border-border hover:border-border-strong',
                )}
              >
                <span
                  className={cn(
                    'flex size-8 shrink-0 items-center justify-center rounded-full text-label',
                    did ? 'lh-fill' : 'lh-soft lh-text',
                  )}
                >
                  {did ? <Check aria-label="Done" className="lh-pop size-4" /> : i + 1}
                </span>
                <span className="text-label text-text">{l.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {call ? null : (
        <p className="mt-3 text-meta font-normal text-text-subtle">
          Without an account your steps stay on this device, and the quiz step can’t be ticked off.
        </p>
      )}
    </section>
  );
}

/** The card of a finished journey, with the name the server knows. */
export function CertificateButton({ id }: { id: string }) {
  const { call } = useMine();
  const path = LEARN_PATHS.find((p) => p.id === id)!;
  const c = useCategory(path.look);
  const [card, setCard] = React.useState<ShareCard | null>(null);
  const [state, setState] = React.useState<'' | 'busy' | 'failed'>('');
  const open = async () => {
    setState('busy');
    try {
      const v = await call!<LearnCertificate>('GET', `/v1/learning/certificates/${id}`);
      const day = new Date(v.at).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' }); // prettier-ignore
      setCard({
        subject: path.look.startsWith('sub-') ? (path.look as LearnSubjectId) : 'sub-general',
        palette: c.palette,
        label: 'Certificate of completion',
        title: v.name || 'A curious mind',
        text: `finished the learning journey “${c.group === 'subjects' ? c.label : v.label}” on ${day}.`,
        foot: 'For personal learning. Not an accredited qualification.',
      });
      setState('');
    } catch {
      setState('failed');
    }
  };
  return (
    <>
      <Button className="lh-fill hover:opacity-90" loading={state === 'busy'} onClick={() => void open()}>
        <Award aria-hidden /> {state === 'failed' ? 'Try the certificate again' : 'Your certificate'}
      </Button>
      <ShareCardWindow card={card} onClose={() => setCard(null)} />
    </>
  ); // prettier-ignore
}

/** One large card and small ones around it. */
function Facts({ list, first }: { list: LearnSubjectFact[]; first?: string }) {
  const shown = React.useMemo(
    () => [...list].sort((a, b) => +(b.id === first) - +(a.id === first)),
    [list, first],
  );
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {shown.map((f, i) => (
        <Reveal
          as="li"
          key={f.id}
          i={i % 4}
          from="flip"
          className={cn(
            // The first is wide, and so are the last ones when the row would stay open.
            (!i || i > shown.length - 1 - ((4 - ((shown.length + 1) % 4)) % 4)) && 'lg:col-span-2',
            !i && 'sm:col-span-2',
          )}
        >
          <SubjectFact fact={f} />
        </Reveal>
      ))}
    </ul>
  );
}
/** Turns to the whole story, with its source and what can be done with it. */
export function SubjectFact({
  fact: f,
  className,
}: {
  fact: LearnSubjectFact;
  className?: string;
}) {
  const [turned, setTurned] = React.useState(false);
  const id = subjectOf(f.id);
  const c = useCategory(id);
  return (
    <Tint palette={c.palette} className={cn('h-80 [perspective:1200px]', className)}>
      <div className="lh-turn relative size-full" data-turned={turned ? 'yes' : 'no'} data-testid="learn-subject-fact">
        <button
          type="button"
          aria-expanded={turned}
          tabIndex={turned ? -1 : 0}
          onClick={() => setTurned(true)}
          className="lh-face lh-hero lh-press absolute inset-0 flex flex-col justify-between rounded-2xl p-5 text-left"
        >
          <span aria-hidden className="lh-hero-light" />
          <SubjectArt id={id} className="-mt-1 ml-auto h-24 opacity-90" />
          <span className="text-h2 text-white">{f.title}</span>
          <span className="flex items-center gap-1.5 text-label text-white/90">
            Turn the card <RefreshCw aria-hidden className="size-4" />
          </span>
        </button>
        <div className="lh-face lh-back lh-card absolute inset-0 flex flex-col p-5" inert={!turned}>
          <button
            type="button"
            onClick={() => setTurned(false)}
            className="flex min-h-0 flex-1 flex-col justify-start overflow-y-auto text-left text-body text-text"
          >
            <span className="lh-text mb-1.5 text-label">{f.title}</span>
            <span className={f.text.length < 170 ? 'sm:text-h3 sm:font-normal' : undefined}>{f.text}</span>
          </button>
          <Refs src={f.src} className="mt-2" />
          <div className="mt-3 flex flex-wrap gap-2">
            <SaveButton item={{ kind: 'fact', id: f.id, name: f.title, shelf: id }} />
            <ShareCardButton card={factCard(f, c)} />
          </div>
        </div>
      </div>
    </Tint>
  ); // prettier-ignore
}

function Term({ word, meaning }: { word: string; meaning: string }) {
  const [turned, setTurned] = React.useState(false);
  return (
    <button
      type="button"
      aria-expanded={turned}
      onClick={() => setTurned(!turned)}
      className="block h-40 w-full text-left [perspective:1000px]"
    >
      <span className="lh-turn relative block size-full" data-turned={turned ? 'yes' : 'no'}>
        <span className="lh-face lh-card absolute inset-0 flex flex-col justify-between p-4">
          <span aria-hidden className="lh-line block h-1.5 w-12 rounded-full" />
          <span className="text-h3 text-text">{word}</span>
          <span className="lh-text text-label">Turn</span>
        </span>
        <span
          aria-hidden={!turned}
          className="lh-face lh-back lh-hero absolute inset-0 flex items-center overflow-y-auto rounded-[1.25rem] p-4 text-label font-normal text-white"
        >
          {meaning}
        </span>
      </span>
    </button>
  );
}

export function ReadCard({
  read: r,
  did,
  onOpen,
}: {
  read: Pick<LearnRead, 'id' | 'title' | 'lead' | 'min'>;
  did?: boolean;
  onOpen: () => void;
}) {
  const c = useCategory(subjectOf(r.id));
  return (
    <Tint palette={c.palette} className="flex w-full">
      <Press tilt onClick={onOpen} className="!flex flex-row items-stretch" data-testid="learn-read-card">
        <span className="lh-hero flex w-28 shrink-0 items-center justify-center sm:w-36">
          <SubjectArt id={subjectOf(r.id)} className="w-24 sm:w-32" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col p-4 md:p-5">
          <span className="lh-text flex items-center gap-1.5 text-label">
            {did ? <Check aria-hidden className="size-4" /> : <Clock aria-hidden className="size-4" />}
            {did ? 'Read' : `${r.min} minutes`}
          </span>
          <span className="mt-1 text-h3 text-text">{r.title}</span>
          <span className="mt-1 text-label font-normal text-text-muted">{r.lead}</span>
        </span>
      </Press>
    </Tint>
  ); // prettier-ignore
}

export function Infographic({ chart: c }: { chart: LearnSubject['chart'] }) {
  if (c.kind === 'time')
    return (
      <figure className="lh-card overflow-hidden p-5 md:p-8">
        <figcaption className="text-h2 text-text">{c.title}</figcaption>
        <ol className="relative mt-6 grid gap-4 before:absolute before:bottom-4 before:left-[1.05rem] before:top-4 before:w-1 before:rounded-full before:bg-border md:grid-cols-2 md:gap-x-10 md:before:hidden">
          {c.rows.map(([when, what], i) => (
            <Reveal as="li" key={when + what} i={i} from="left" className="relative flex gap-4">
              <span className="lh-fill z-10 mt-1 flex size-9 shrink-0 items-center justify-center rounded-full text-label">
                {i + 1}
              </span>
              <span>
                <span className="lh-text block text-h2">{when}</span>
                <span className="block text-body text-text">{what}</span>
              </span>
            </Reveal>
          ))}
        </ol>
        <Refs src={c.src} className="mt-6" />
      </figure>
    );
  const most = Math.max(...c.rows.map((r) => r[1]));
  return (
    <figure className="lh-card p-5 md:p-8">
      <figcaption className="text-h2 text-text">{c.title}</figcaption>
      <Reveal as="div">
        <ul className="mt-6 space-y-5">
          {c.rows.map(([name, v], i) => (
            <li key={name}>
              <span className="flex flex-wrap items-baseline justify-between gap-x-4">
                <span className="text-body text-text">{name}</span>
                <span className="lh-text text-h2 tabular-nums">
                  <Count
                    value={v}
                    show={(n) =>
                      Number.isInteger(v) ? learnNumber(Math.round(n)) : n.toFixed(String(v).split('.')[1]!.length)
                    }
                  />
                  {c.unit}
                </span>
              </span>
              <span className="mt-1.5 block h-4 overflow-hidden rounded-full bg-surface-raised">
                <span
                  className="lh-grow lh-line block h-full rounded-full"
                  style={{ width: `${Math.max(1, (v / most) * 100)}%`, '--i': i * 2 } as React.CSSProperties}
                />
              </span>
            </li>
          ))}
        </ul>
      </Reveal>
      <Refs src={c.src} className="mt-6" />
    </figure>
  ); // prettier-ignore
}

// ─── the reader ─────────────────────────────────────────────────────────────

export function ReadPage({
  id,
  onBack,
  onRead,
  onSubject,
}: {
  id: string;
  onBack: () => void;
  onRead: (id: string) => void;
  onSubject: () => void;
}) {
  const subject = subjectOf(id);
  const { data: s, error, retry } = useLoaded(loadSubject(subject));
  const c = useCategory(subject);
  const { visit, lesson } = useMine();
  const { motion } = useKit();
  const at = s?.reads.findIndex((r) => r.id === id) ?? -1;
  const r = s?.reads[at];
  const other = s?.reads[1 - at];
  const seen = React.useRef(visit);
  seen.current = visit;
  React.useEffect(() => {
    if (r) seen.current({ kind: 'read', id: r.id, name: r.title, shelf: subject });
  }, [r, subject]);
  if (error) return <Failed retry={retry} onBack={onBack} />;
  if (!s) return <Waiting className="m-6 h-96" />;
  if (!r)
    return (
      <StateView
        state="empty"
        title="This reading isn’t there any more"
        action={<Button onClick={onSubject}>Open {c.label}</Button>}
      />
    );
  return (
    <LearnPage
      category={subject}
      title={r.title}
      text={r.lead}
      onBack={onBack}
      art={<SubjectArt id={subject} live={motion === 'full'} className="mx-auto max-h-60 w-full" />}
      tools={
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-2 flex items-center gap-1.5 text-label text-white">
            <Clock aria-hidden className="size-4" /> {r.min} minutes
          </span>
          <SaveButton onDark item={{ kind: 'read', id: r.id, name: r.title, shelf: subject }} />
        </div>
      }
    >
      <article className="mx-auto max-w-3xl space-y-4" data-testid="learn-read">
        {r.parts.map(([head, text], i) => (
          <Reveal key={head} from={i % 2 ? 'right' : 'left'}>
            <section className="lh-card flex gap-4 p-5 md:gap-6 md:p-7">
              <span aria-hidden className="lh-text text-display leading-none opacity-80">
                {i + 1}
              </span>
              <div className="min-w-0">
                <h2 className="text-h2 text-text">{head}</h2>
                <p className="mt-2 text-body leading-relaxed text-text">{text}</p>
              </div>
            </section>
          </Reveal>
        ))}
        <Seen past onSeen={() => lesson(subject, `read-${at + 1}`)}>
          <Refs src={r.src} />
        </Seen>
      </article>
      <div className="mx-auto grid max-w-3xl gap-3 sm:grid-cols-2">
        {other ? <ReadCard read={other} onOpen={() => onRead(other.id)} /> : null}
        <Press onClick={onSubject} className="lh-fill !border-transparent p-5">
          <BookOpenText aria-hidden className="lh-wag size-8" />
          <span className="mt-3 block text-h3 text-white">Back to {c.label}</span>
          <span className="block text-label font-normal text-white/90">
            Facts, something to try, and a quiz
          </span>
        </Press>
      </div>
    </LearnPage>
  );
}

// ─── the quick session ──────────────────────────────────────────────────────

/** Fills the hub and is tapped through, one thought at a time. Nothing moves on by itself. */
export function SessionPage({
  id,
  canQuiz,
  onBack,
  onQuiz,
}: {
  id: LearnSubjectId;
  canQuiz: boolean;
  onBack: () => void;
  onQuiz: () => void;
}) {
  const { data: s, error, retry } = useLoaded(loadSubject(id));
  const c = useCategory(id);
  const { motion } = useKit();
  const { lesson } = useMine();
  const [at, setAt] = React.useState(0);
  const [way, setWay] = React.useState<'next' | 'back'>('next');
  const [open, setOpen] = React.useState(false);
  const box = React.useRef<HTMLDivElement>(null);
  const deck = React.useMemo(() => {
    if (!s) return null;
    // Other cards every day, the same ones when it is opened again.
    const dice = learnDice(`${id} ${localDay()}`);
    const some = <T,>(l: T[], n: number) =>
      l
        .map((x) => ({ x, n: dice() }))
        .sort((a, b) => a.n - b.n)
        .slice(0, n)
        .map((x) => x.x);
    return { facts: some(s.facts, 5), terms: some(s.terms, 2) };
  }, [s, id]);
  const total = deck ? deck.facts.length + deck.terms.length + 1 : 8;
  const last = at === total - 1;
  const go = (d: 1 | -1) => {
    if (at + d < 0 || at + d >= total) return;
    setWay(d > 0 ? 'next' : 'back');
    setOpen(false);
    setAt(at + d);
  };
  const tick = React.useRef(lesson);
  tick.current = lesson;
  React.useEffect(() => {
    if (deck && last) tick.current(id, 'session');
  }, [deck, last, id]);
  React.useEffect(() => box.current?.focus({ preventScroll: true }), [deck]);
  if (error) return <Failed retry={retry} onBack={onBack} />;
  const fact = deck?.facts[at];
  const term = deck && !fact ? deck.terms[at - deck.facts.length] : undefined;
  return (
    <div
      ref={box}
      tabIndex={-1}
      role="region"
      aria-label={`Quick session: ${c.label}`}
      data-testid="learn-session"
      className="lh-hero flex min-h-full flex-col p-4 outline-none md:p-6"
      style={paletteVars(c.palette)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(1);
        else if (e.key === 'ArrowLeft') go(-1);
        else if (e.key === 'Escape') onBack();
      }}
    >
      <span aria-hidden className="lh-hero-light" />
      <Backdrop kind={c.backdrop} />
      <header className="mx-auto w-full max-w-3xl">
        <ol className="flex gap-1.5" aria-hidden>
          {Array.from({ length: total }, (_, i) => (
            <li key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/25">
              <span
                className="lh-slide block h-full origin-left bg-white"
                style={{ transform: `scaleX(${i <= at ? 1 : 0})` }}
              />
            </li>
          ))}
        </ol>
        <div className="mt-3 flex items-center justify-between gap-3">
          <h1 className="text-label text-white">
            {c.label}
            <span className="font-normal text-white/90">
              {' '}
              · {at + 1} of {total}
            </span>
          </h1>
          <Button size="sm" variant="ghost" onClick={onBack} className="border border-white/35 text-white hover:bg-white/15 hover:text-white">
            <X aria-hidden /> Close
          </Button>
        </div>
      </header>
      <div
        key={at}
        aria-live="polite"
        className={cn(
          'mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-5 py-6 text-center',
          way === 'next' ? 'lh-story-next' : 'lh-story-back',
        )}
      >
        {!deck ? (
          <div className="lh-wait h-72 w-full opacity-30" role="status" aria-label="Opening the session" />
        ) : fact ? (
          <>
            <SubjectArt id={id} live={motion === 'full'} className="h-36 md:h-52" />
            <h2 className="text-display text-white">
              <Words text={fact.title} />
            </h2>
            <p className="max-w-2xl text-h3 font-normal leading-relaxed text-white">{fact.text}</p>
            <p className="text-meta font-normal text-white/90">Source: {fact.src.map((x) => x[0]).join('; ')}</p>
            <div className="flex gap-2">
              <SaveButton onDark item={{ kind: 'fact', id: fact.id, name: fact.title, shelf: id }} />
              <ShareCardButton onDark card={factCard(fact, c)} />
            </div>
          </>
        ) : term ? (
          <>
            <p className="text-h3 font-normal text-white/90">Do you know this word?</p>
            <h2 className="text-display-lg text-white">{term[0]}</h2>
            {open ? (
              <p className="lh-pop max-w-xl rounded-3xl bg-white/15 p-6 text-h3 font-normal text-white">{term[1]}</p>
            ) : (
              <Button size="lg" onClick={() => setOpen(true)} className="bg-white text-[var(--lh-deep)] hover:bg-white/90">
                <Hand aria-hidden /> Show the meaning
              </Button>
            )}
          </>
        ) : (
          <>
            <Cheer palette={c.palette} />
            <SubjectArt id={id} live={motion === 'full'} className="h-36 md:h-52" />
            <h2 className="text-display text-white">
              <Words text={`${total - 1} things you didn’t skip`} />
            </h2>
            <p className="max-w-xl text-h3 font-normal text-white">
              Tomorrow this session has other cards. {canQuiz ? 'How much of it stayed with you?' : ''}
            </p>
            <div className="z-30 flex flex-wrap justify-center gap-2">
              {canQuiz ? (
                <Button size="lg" onClick={onQuiz} className="bg-white text-[var(--lh-deep)] hover:bg-white/90">
                  Take the quiz <ArrowRight aria-hidden />
                </Button>
              ) : null}
              <Button size="lg" variant="ghost" onClick={onBack} className="border border-white/35 text-white hover:bg-white/15 hover:text-white">
                See the whole subject
              </Button>
            </div>
          </>
        )}
      </div>
      <footer className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3">
        <Button size="lg" variant="ghost" disabled={!at} onClick={() => go(-1)} className="border border-white/35 text-white hover:bg-white/15 hover:text-white">
          <ChevronLeft aria-hidden /> Back one
        </Button>
        {last ? null : (
          <Button size="lg" disabled={!deck} onClick={() => go(1)} data-testid="learn-session-next" className="bg-white text-[var(--lh-deep)] hover:bg-white/90">
            Next <ChevronRight aria-hidden />
          </Button>
        )}
      </footer>
    </div>
  ); // prettier-ignore
}
