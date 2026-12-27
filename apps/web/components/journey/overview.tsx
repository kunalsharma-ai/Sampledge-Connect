'use client';
import * as React from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import {
  JOURNEY_CARDS,
  JOURNEY_FRAMES,
  greetingFor,
  journeyBadge,
  journeyLevel,
  journeyTitle,
  journeyXpFor,
  type JourneyCard,
  type JourneySection,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import type { Journey } from '@/lib/journey';
import { HabitRow } from './habits';
import {
  Bar,
  Columns,
  Empty,
  Face,
  Flame,
  JButton,
  Ring,
  Tile,
  longDay,
  plural,
  shortDay,
  whenText,
} from './ui';

/** The person's picture with the frame they unlocked. */
export function FramedFace({ j, size = 76 }: { j: Pick<Journey, 's'>; size?: number }) {
  const f = JOURNEY_FRAMES.find((x) => x.id === j.s.frame);
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full [&_*]:!rounded-full"
      style={{
        width: size,
        height: size,
        padding: 4,
        background: f
          ? `conic-gradient(${f.colors[0]}, ${f.colors[1]}, ${f.colors[0]})`
          : 'rgb(255 255 255 / .35)',
      }}
    >
      <span className="grid size-full place-items-center overflow-hidden bg-surface [&>*]:!size-full">
        <Face person={j.s.me} size="md" />
      </span>
    </span>
  );
}
function Clock({ zone }: { zone: string }) {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  return (
    <time suppressHydrationWarning className="font-display text-h1 font-bold tabular-nums">
      {now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', timeZone: zone })}
    </time>
  );
}
const change = (now: number | null, before: number | null) =>
  now === null || before === null || now === before
    ? ''
    : `${now > before ? '▲' : '▼'} ${Math.abs(now - before)} points against the week before`;

export function Overview({
  j,
  go,
  allowed,
}: {
  j: Journey;
  go: (to: JourneySection, start?: { make?: boolean; id?: string }) => void;
  allowed: (id: JourneySection) => boolean;
}) {
  const { s, view: v } = j;
  const level = journeyLevel(s.xp);
  const from = journeyXpFor(level);
  const next = journeyXpFor(level + 1);
  const big = (n: React.ReactNode, sub?: React.ReactNode) => (
    <span className="block">
      <span className="font-display text-h1 font-bold tabular-nums text-text">{n}</span>
      {sub ? <span className="mt-0.5 block text-meta text-text-muted">{sub}</span> : null}
    </span>
  );
  const empty = (t: string) => (
    <span className="block text-label font-normal text-text-muted">{t}</span>
  );
  const focus = [
    ...s.plan.priorities
      .filter((p) => !p.done)
      .map((p) => ({ id: p.id, icon: '⭐', text: p.text })),
    ...v.today
      .filter((h) => !v.by.get(h.habitId)?.get(s.today)?.done)
      .map((h) => ({ id: h.habitId, icon: h.icon, text: h.name })),
    ...v.upcoming
      .filter((u) => u.date === s.today)
      .map((u) => ({ id: u.id, icon: '🚩', text: u.title })),
  ];
  const rows = (list: { id: string; icon: string; text: string; end?: string }[]) => (
    <span className="flex flex-col gap-1.5">
      {list.map((x) => (
        <span key={x.id} className="flex items-center gap-2 text-label font-normal text-text">
          <span aria-hidden>{x.icon}</span>
          <span className="min-w-0 flex-1 truncate">{x.text}</span>
          {x.end ? <span className="shrink-0 text-meta text-text-muted">{x.end}</span> : null}
        </span>
      ))}
    </span>
  );
  const card: Record<JourneyCard, { tone: string; body: React.ReactNode }> = {
    focus: {
      tone: '#2563eb',
      body: focus.length
        ? rows(focus.slice(0, 3))
        : empty(
            v.today.length || s.plan.priorities.length
              ? 'Everything planned is done. Enjoy the day.'
              : 'Plan your day and pick what matters most.',
          ),
    },
    habits: {
      tone: '#059669',
      body: v.today.length ? (
        <span className="flex items-center gap-4">
          <Ring value={v.percent} size={76} color="#059669" to="#a3e635" label="Habits done today">
            <span className="text-label font-bold tabular-nums text-text">{v.percent}%</span>
          </Ring>
          {big(
            `${v.done}/${v.today.length}`,
            v.left ? `${plural(v.left, 'habit')} to go` : 'All done today',
          )}
        </span>
      ) : (
        empty('Nothing is planned today.')
      ),
    },
    goals: {
      tone: '#8b5cf6',
      body: v.goals.length ? (
        <span className="flex flex-col gap-2">
          {v.goals.slice(0, 3).map((g) => (
            <span key={g.goalId} className="block">
              <span className="flex gap-2 text-label font-normal text-text">
                <span className="min-w-0 flex-1 truncate">
                  {g.icon} {g.title}
                </span>
                <span className="tabular-nums text-text-muted">{g.progress}%</span>
              </span>
              <Bar value={g.progress} color={g.color} label={g.title} className="mt-1 !h-1.5" />
            </span>
          ))}
        </span>
      ) : (
        empty('Set your first goal.')
      ),
    },
    week: {
      tone: '#2563eb',
      body: (
        <>
          <span className="flex items-end justify-between gap-3">
            {big(
              v.weekPercent === null ? 'Not yet' : `${v.weekPercent}%`,
              change(v.weekPercent, v.weekBefore) || 'of planned habit days, last 7 days',
            )}
          </span>
          <span className="mt-2 flex h-9 items-end gap-1" aria-hidden>
            {v.week.map((d) => (
              <span
                key={d.date}
                className="flex-1 rounded-t"
                style={{
                  height: `${Math.max(6, d.planned ? (d.done / d.planned) * 100 : 0)}%`,
                  background: d.done ? '#2563eb' : 'var(--sc-color-border-strong)',
                }}
              />
            ))}
          </span>
        </>
      ),
    },
    achievements: {
      tone: '#d4a017',
      body: v.monthBadges.length ? (
        <span className="flex flex-wrap gap-2">
          {v.monthBadges.slice(0, 5).map((b) => {
            const x = journeyBadge(b.id);
            return x ? <Tile key={b.id} icon={x.icon} color={x.color} size={44} /> : null;
          })}
          <span className="w-full text-meta text-text-muted">
            {plural(v.monthBadges.length, 'badge')} this month
          </span>
        </span>
      ) : (
        big(s.badges.length, 'badges so far, the next one is close')
      ),
    },
    streak: {
      tone: '#f97316',
      body: (
        <span className="flex items-center gap-3">
          <Flame size={52} cold={!s.streak.current} />
          {big(
            plural(s.streak.current, 'day'),
            s.streak.doneToday || !s.streak.current
              ? `Longest: ${s.streak.longest}`
              : 'One habit today keeps it alive',
          )}
        </span>
      ),
    },
    milestones: {
      tone: '#ec4899',
      body: v.upcoming.length
        ? rows(
            v.upcoming
              .slice(0, 3)
              .map((u) => ({
                id: `${u.goalId}${u.id}`,
                icon: u.icon,
                text: u.title,
                end: whenText(u.date, s.today),
              })),
          )
        : empty(
            v.overdue.length
              ? `${plural(v.overdue.length, 'date')} passed. Have a look.`
              : 'No dates coming up.',
          ),
    },
    completion: {
      tone: '#8b5cf6',
      body: (
        <span className="flex items-center gap-4">
          <Ring value={v.completion} size={76} color="#8b5cf6" to="#d4a017" label="Goals reached">
            <span className="text-label font-bold tabular-nums text-text">
              {v.completion === null ? '–' : `${v.completion}%`}
            </span>
          </Ring>
          {big(v.reached.length, `reached, ${v.goals.length} going`)}
        </span>
      ),
    },
    score: {
      tone: '#0d9488',
      body: (
        <span className="flex items-center gap-4">
          <Ring
            value={s.score.total}
            size={76}
            color="#0d9488"
            to="#0ea5e9"
            label="Personal Growth Score"
          >
            <span className="text-h3 font-bold tabular-nums text-text">{s.score.total ?? '–'}</span>
          </Ring>
          {empty(
            s.score.total === null
              ? 'Appears after your first habit day.'
              : 'From habits, goals and milestones. Tap to see how.',
          )}
        </span>
      ),
    },
    recent: {
      tone: '#d4a017',
      body: s.recent.length
        ? rows(
            s.recent
              .slice(0, 3)
              .map((r) => ({
                id: r.id,
                icon: r.icon,
                text: r.title,
                end: r.xp ? `+${r.xp} XP` : undefined,
              })),
          )
        : empty('What you finish appears here.'),
    },
  };
  const order = [
    ...s.prefs.cards.filter((id) => JOURNEY_CARDS.some((c) => c.id === id)),
    ...JOURNEY_CARDS.map((c) => c.id as string).filter((id) => !s.prefs.cards.includes(id)),
  ].filter((id) => !s.prefs.hiddenCards.includes(id));
  const fresh = !s.habits.length && !s.goals.length;
  const facts = [
    { n: v.activeHabits, t: 'habits' },
    { n: v.goals.length, t: 'goals' },
    { n: s.streak.longest, t: 'longest streak' },
    { n: s.badges.length, t: 'badges' },
    { n: v.monthPercent === null ? '–' : `${v.monthPercent}%`, t: 'this month' },
    { n: s.score.total ?? '–', t: 'growth score' },
  ];
  return (
    <div className="flex flex-col gap-4">
      <section className="jy-card jy-hero p-5 sm:p-6" data-testid="journey-hero">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
          <FramedFace j={j} />
          <div className="min-w-0 flex-1 basis-56">
            <h1 className="font-display text-h2 font-bold">
              {greetingFor(s.me.name, s.timeZone).text}
            </h1>
            <p className="text-label font-normal text-white/85">{longDay(s.today)}</p>
            <div className="mt-2 max-w-sm">
              <p className="flex justify-between text-meta text-white/85">
                <span>
                  Level {level} · {journeyTitle(level)}
                </span>
                <span className="tabular-nums">
                  {s.xp - from} / {next - from} XP
                </span>
              </p>
              <Bar
                value={((s.xp - from) / (next - from)) * 100}
                color="#fde68a"
                label="Progress to the next level"
                className="mt-1"
              />
            </div>
          </div>
          <div className="flex items-center gap-4">
            <Clock zone={s.timeZone} />
            <Ring
              value={v.percent}
              size={88}
              width={9}
              color="#6ee7b7"
              to="#fde68a"
              label="Done today"
            >
              <span className="text-h3 font-bold tabular-nums text-white">
                {v.percent === null ? '–' : `${v.percent}%`}
              </span>
            </Ring>
          </div>
        </div>
        <dl className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {facts.map((f) => (
            <div
              key={f.t}
              className="flex flex-col-reverse rounded-xl bg-white/12 px-2 py-2 text-center"
            >
              <dt className="text-meta text-white/85">{f.t}</dt>
              <dd className="font-display text-h3 font-bold tabular-nums">{f.n}</dd>
            </div>
          ))}
        </dl>
      </section>
      {fresh ? (
        <section className="jy-card">
          <Empty
            icon="🌱"
            title="Your journey starts with one small thing"
            text="Add a habit you can do today, or a goal you want to reach. Only you can see what you write here."
            action={
              <span className="flex flex-wrap justify-center gap-2">
                {allowed('habits') ? (
                  <JButton onClick={() => go('habits', { make: true })}>
                    <Plus /> First habit
                  </JButton>
                ) : null}
                {allowed('goals') ? (
                  <Button variant="secondary" onClick={() => go('goals', { make: true })}>
                    <Plus /> First goal
                  </Button>
                ) : null}
              </span>
            }
          />
        </section>
      ) : null}
      {allowed('habits') && v.left > 0 ? (
        <section aria-label="Left for today">
          <h2 className="mb-2 text-label text-text">Left for today</h2>
          <ul className="grid gap-2 lg:grid-cols-2">
            {v.today
              .filter((h) => !v.by.get(h.habitId)?.get(s.today)?.done)
              .slice(0, 4)
              .map((h) => (
                <HabitRow
                  key={h.habitId}
                  j={j}
                  h={h}
                  date={s.today}
                  onOpen={() => go('habits', { id: h.habitId })}
                />
              ))}
          </ul>
        </section>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {order.map((id, i) => {
          const c = JOURNEY_CARDS.find((x) => x.id === id)!;
          const x = card[c.id];
          const opens = allowed(c.opens);
          return (
            <li key={id} className="jy-in" style={{ animationDelay: `${i * 40}ms` }}>
              <button
                type="button"
                disabled={!opens}
                onClick={() => go(c.opens)}
                data-testid={`journey-card-${id}`}
                className="jy-card flex h-full w-full flex-col gap-3 p-4 text-start"
                style={{ '--jy-tone': x.tone } as React.CSSProperties}
              >
                <span className="flex items-center gap-2 text-label text-text-muted">
                  <span
                    aria-hidden
                    className="h-4 w-1 rounded-full"
                    style={{ background: x.tone }}
                  />
                  <span className="flex-1">{c.name}</span>
                  {opens ? <ArrowRight className="size-4 rtl:rotate-180" aria-hidden /> : null}
                </span>
                <span className="block w-full">{x.body}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {v.month.some((d) => d.planned) ? (
        <section className="jy-card p-4 sm:p-5">
          <h2 className="mb-3 font-display text-body font-semibold text-text">Your last 30 days</h2>
          <Columns
            label="Habits done each day"
            rows={v.month.map((d) => ({
              id: d.date,
              label: shortDay(d.date),
              value: d.done,
              tip: `${shortDay(d.date)}: ${d.done} of ${d.planned} done`,
            }))}
          />
        </section>
      ) : null}
      <p className={cn('text-center text-meta text-text-subtle')}>
        Only you see your habits, goals and journal, until you share something yourself.
      </p>
    </div>
  );
}
