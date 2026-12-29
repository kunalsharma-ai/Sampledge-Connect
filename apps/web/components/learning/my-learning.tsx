'use client';
import * as React from 'react';
import { NonRedeemable } from '../rewards/policy';
import { ArrowRight, Bookmark, Flame, History, Medal, Star, Trash2 } from 'lucide-react';
import {
  LEARN_BADGES,
  LEARN_HOME,
  LEARN_LEVELS,
  LEARN_PATHS,
  LEARN_QUIZZES,
  isLearnSubject,
  learnItemKey,
  learnNumber,
  type LearnItem,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { localDay } from '@/lib/games-hub';
import { Flag } from '../brain/geo/geo-visuals';
import { Count, LearnPage, Reveal, Ring, Section, Tabs, useKit } from './kit';
import { useMine } from './me';
import { KnowledgeBoard } from './board';
import { PathCard } from './paths';
import { SELECT } from './shelves';
import { CertificateButton } from './subjects';

/** My learning (docs/learning-hub.md → Yours): only this person sees it. */
const lastDays = (n: number) => {
  const now = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (n - 1 - i));
    return {
      day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      name: d.toLocaleDateString('en', { weekday: 'short' }),
      full: d.toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' }),
    };
  });
};
const WHAT: Record<LearnItem['kind'], string> = {
  thing: 'Discoveries',
  country: 'Countries',
  city: 'Cities',
  topic: 'Science',
  fact: 'Facts',
  article: 'Articles',
  space: 'Solar Explorer',
  subject: 'Subjects',
  read: 'Readings',
};

export function ItemRow({
  item: i,
  onOpen,
  onRemove,
}: {
  item: LearnItem;
  onOpen: (i: LearnItem) => void;
  onRemove?: () => void;
}) {
  const { categories } = useKit();
  const shelf = categories.find((c) => c.id === i.shelf)?.label;
  return (
    <div className="lh-card flex items-center">
      <button
        type="button"
        onClick={() => onOpen(i)}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-[inherit] p-3 text-left hover:bg-surface-raised"
      >
        {i.cc ? (
          <Flag code={i.cc} className="w-10 shrink-0 rounded-sm" alt="" />
        ) : (
          <span className="lh-fill flex h-7 w-10 shrink-0 items-center justify-center rounded-sm">
            <Star aria-hidden className="size-4" />
          </span>
        )}
        <span className="min-w-0">
          <span className="block truncate text-label text-text">{i.name}</span>
          <span className="block truncate text-meta font-normal text-text-muted">
            {shelf ?? WHAT[i.kind]}
          </span>
        </span>
      </button>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${i.name}`}
          className="mr-1 flex size-10 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-surface-raised hover:text-text"
        >
          <Trash2 aria-hidden className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

export function MyLearningPage({
  onBack,
  onOpen,
  onPath,
  onQuiz,
}: {
  onBack: () => void;
  onOpen: (i: LearnItem) => void;
  onPath: (id: string) => void;
  /** Not there when quizzes aren't part of this person's plan. */
  onQuiz?: () => void;
}) {
  const { me, call, toggle, prefs, clearRecent } = useMine();
  const { categories } = useKit();
  const [kind, setKind] = React.useState<'' | LearnItem['kind']>('');
  const today = localDay();
  const [n, right] = me.days[today] ?? [0, 0];
  const goal = me.prefs.goal;
  const week = lastDays(14);
  const most = Math.max(goal, 1, ...week.map((d) => me.days[d.day]?.[0] ?? 0));
  const saved = me.saved.filter((s) => !kind || s.kind === kind);
  const kinds = [...new Set(me.saved.map((s) => s.kind))];
  const paths = LEARN_PATHS.filter((p) => me.paths[p.id]?.length);
  const finished = LEARN_PATHS.filter((p) => me.finished[p.id]);
  const nameOf = (p: { id: string; label: string }) =>
    categories.find((c) => c.id === p.id)?.label ?? p.label;
  const have = new Map(me.badges.map((b) => [b.id, b.at]));
  return (
    <LearnPage
      category="paths"
      title="My progress"
      text={
        call
          ? 'Your results, saved things and badges. Only you can see this page.'
          : 'You are not signed in. What you save stays on this device and quizzes aren’t counted.'
      }
      onBack={onBack}
      art={
        <div className="grid grid-cols-3 gap-3">
          {(
            [
              [<Flame key="f" aria-hidden />, me.streak.now, 'days in a row'],
              [<Star key="s" aria-hidden />, me.points, 'points'],
              [<Medal key="m" aria-hidden />, me.badges.length, 'badges'],
            ] as const
          ).map(([icon, v, label]) => (
            <div
              key={label}
              className="rounded-2xl bg-white/12 p-4 text-center [&_svg]:mx-auto [&_svg]:size-7"
            >
              {icon}
              <p className="mt-1 text-h1 text-white">
                <Count value={v} show={learnNumber} />
              </p>
              <p className="text-meta font-normal text-white/90">{label}</p>
            </div>
          ))}
          <NonRedeemable about="all" onColour className="col-span-3 justify-self-start" />
        </div>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <div className="lh-card flex flex-col items-center justify-center gap-3 p-5 text-center">
          <Ring part={goal ? n / goal : 0} size={132} label={`${n} questions today`}>
            <span className="text-h1">{n}</span>
            {goal ? <span className="font-normal text-text-muted"> of {goal}</span> : null}
          </Ring>
          <p className="text-label font-normal text-text-muted">
            {n ? `${right} right today` : 'No questions answered today'}
          </p>
          <label className="flex items-center gap-2 text-label text-text">
            Daily goal
            <select
              className={cn(SELECT, 'h-9')}
              value={goal}
              onChange={(e) => prefs({ goal: Number(e.target.value) })}
            >
              {[0, 5, 10, 20, 30, 50].map((x) => (
                <option key={x} value={x}>
                  {x ? `${x} questions` : 'None'}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="lh-card p-5">
          <h2 className="text-h3 text-text">The last two weeks</h2>
          <ul className="mt-4 flex h-40 items-end gap-1.5" aria-label="Questions answered each day">
            {week.map((d, i) => {
              const [a, r] = me.days[d.day] ?? [0, 0];
              return (
                <li
                  key={d.day}
                  title={`${d.full}: ${a} answered, ${r} right`}
                  className={cn(
                    'flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1',
                    i < 7 && 'max-sm:hidden',
                  )}
                >
                  <span className="text-meta font-normal tabular-nums text-text-muted">
                    {a || ''}
                  </span>
                  <span
                    className={cn('w-full rounded-t-md', a ? 'lh-line' : 'bg-surface-raised')}
                    style={{ height: `${Math.max(3, (a / most) * 76)}%` }}
                  />
                  <span className="text-meta font-normal text-text-muted" aria-hidden>
                    {d.name}
                  </span>
                  <span className="sr-only">
                    {d.full}: {a} answered, {r} right
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-label font-normal text-text-muted">
            Longest run: {me.streak.best} {me.streak.best === 1 ? 'day' : 'days'}. Countries opened:{' '}
            {me.countries}.
          </p>
        </div>
      </div>

      <Section
        title="Saved"
        text="Press the bookmark on anything in the hub to keep it here"
        action={
          kinds.length > 1 ? (
            <Tabs
              label="Saved things"
              value={kind}
              onChange={setKind}
              tabs={[{ id: '', label: 'All' }, ...kinds.map((k) => ({ id: k, label: WHAT[k] }))]}
            />
          ) : undefined
        }
      >
        {saved.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="learn-saved">
            {saved.map((s) => (
              <li key={learnItemKey(s)}>
                <ItemRow item={s} onOpen={onOpen} onRemove={() => toggle(s)} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex items-center gap-3 rounded-2xl border border-dashed border-border-strong p-5 text-label font-normal text-text-muted">
            <Bookmark aria-hidden className="size-5" /> Nothing saved yet.
          </p>
        )}
      </Section>

      <Section
        title="Badges"
        text="Earned by what you really did here. They have no value outside the hub."
      >
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {LEARN_BADGES.map((b, i) => {
            const at = have.get(b.id);
            return (
              <Reveal as="li" key={b.id} i={i % 5} from="zoom">
                <div
                  className={cn(
                    'flex h-full flex-col items-center rounded-2xl border p-4 text-center',
                    at ? 'lh-fill border-transparent' : 'border-dashed border-border-strong',
                  )}
                >
                  <Medal
                    aria-hidden
                    className={cn('size-10', at ? 'text-[var(--lh-spark)]' : 'text-text-subtle')}
                    strokeWidth={1.5}
                  />
                  <p className={cn('mt-2 text-label', at ? 'text-white' : 'text-text')}>
                    {b.label}
                  </p>
                  <p
                    className={cn(
                      'text-meta font-normal',
                      at ? 'text-white/90' : 'text-text-muted',
                    )}
                  >
                    {at
                      ? new Date(at).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' }) // prettier-ignore
                      : b.text}
                  </p>
                </div>
              </Reveal>
            );
          })}
        </ul>
      </Section>

      {finished.length ? (
        <Section
          title="Certificates"
          text="Journeys you finished. For yourself and to share; not an accredited qualification."
        >
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {finished.map((p) => (
              <li
                key={p.id}
                className="lh-card flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <span className="text-body font-semibold text-text">{nameOf(p)}</span>
                <CertificateButton id={p.id} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title={LEARN_HOME.board}>
        <KnowledgeBoard />
      </Section>

      {paths.length ? (
        <Section title="Your journeys">
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {paths.map((p) => (
              <li key={p.id}>
                <PathCard path={p} onOpen={() => onPath(p.id)} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section
        title="Latest rounds"
        action={
          onQuiz ? (
            <Button size="sm" onClick={onQuiz}>
              Play a round <ArrowRight aria-hidden />
            </Button>
          ) : null
        }
      >
        {me.results.length ? (
          <ul className="lh-card divide-y divide-border">
            {me.results.slice(0, 8).map((r) => (
              <li key={r.at} className="flex items-center justify-between gap-3 p-3 text-label">
                <span className="min-w-0">
                  <span className="block truncate text-text">
                    {r.daily ? 'Daily challenge' : nameOf({ id: r.quiz, ...LEARN_QUIZZES[r.quiz] })}
                  </span>
                  <span className="block text-meta font-normal text-text-muted">
                    {r.quiz === 'weekly' || isLearnSubject(r.quiz)
                      ? ''
                      : `${LEARN_LEVELS[r.level].label}, `}
                    {new Date(r.at).toLocaleDateString('en', { day: 'numeric', month: 'long' })}
                  </span>
                </span>
                <span className="lh-text shrink-0 tabular-nums">
                  {r.right} of {r.total}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-label font-normal text-text-muted">
            No rounds yet. The first one takes about two minutes.
          </p>
        )}
      </Section>

      <Section
        title="What interests you"
        text="Used only to put your favourites first on the hub’s first page"
      >
        <div className="flex flex-wrap gap-2">
          {categories
            .filter((x) => x.on && x.group !== 'practice')
            .map((x) => {
              const on = me.prefs.interests.includes(x.id);
              return (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    prefs({
                      interests: on
                        ? me.prefs.interests.filter((k) => k !== x.id)
                        : [...me.prefs.interests, x.id],
                    })
                  }
                  className={cn(
                    'rounded-full border px-4 py-2 text-label transition-colors',
                    on
                      ? 'lh-fill border-transparent'
                      : 'border-border bg-surface text-text hover:border-border-strong',
                  )}
                >
                  {x.label}
                </button>
              );
            })}
        </div>
      </Section>

      <Section
        title="Recently opened"
        action={
          <label className="flex items-center gap-2 text-label text-text">
            <input
              type="checkbox"
              checked={me.prefs.history}
              onChange={(e) => prefs({ history: e.target.checked })}
              className="size-4 accent-[var(--lh-accent)]"
            />
            Keep this list
          </label>
        }
      >
        {me.recent.length ? (
          <>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {me.recent.slice(0, 12).map((s) => (
                <li key={learnItemKey(s)}>
                  <ItemRow item={s} onOpen={onOpen} />
                </li>
              ))}
            </ul>
            <Button size="sm" variant="secondary" className="mt-3" onClick={clearRecent}>
              <History aria-hidden /> Clear the list
            </Button>
          </>
        ) : (
          <p className="text-label font-normal text-text-muted">
            {me.prefs.history ? 'Nothing opened yet.' : 'The list is off and empty.'}
          </p>
        )}
      </Section>
    </LearnPage>
  );
}
