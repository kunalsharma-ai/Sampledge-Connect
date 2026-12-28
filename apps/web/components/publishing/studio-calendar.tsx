'use client';
import * as React from 'react';
import { ChevronLeft, ChevronRight, GripVertical, Plus } from 'lucide-react';
import {
  SOCIAL_PLATFORM_BY_ID,
  canMoveSocialPost,
  socialMoveTo,
  socialPostTime,
  type SocialPlatformId,
  type SocialPostStatus,
  type SocialPostView,
} from '@sampledge/contracts';
import { Button, StateView, cn, useToast } from '@sampledge/ui';
import { useSocialApi, useSocialChange } from '@/lib/social-publishing';
import { selectClass } from '../workspace/work-ui';
import { POST_STATUS, PlatformMark } from './platform-ui';

type Span = 'day' | 'week' | 'month';
const SPANS: [Span, string][] = [
  ['day', 'Day'],
  ['week', 'Week'],
  ['month', 'Month'],
];
const SHOW: { id: string; label: string; has: SocialPostStatus[] | null }[] = [
  { id: 'all', label: 'Every status', has: null },
  { id: 'draft', label: 'Drafts', has: ['draft'] },
  { id: 'pending', label: 'Scheduled', has: ['review', 'scheduled', 'publishing', 'needs_action'] },
  { id: 'published', label: 'Published', has: ['published', 'partial'] },
  { id: 'failed', label: 'Failed', has: ['failed', 'partial'] },
];
const EDGE: Partial<Record<SocialPostStatus, string>> = {
  draft: 'border-l-border-strong',
  published: 'border-l-success',
  partial: 'border-l-warning',
  needs_action: 'border-l-warning',
  review: 'border-l-warning',
  failed: 'border-l-danger',
};
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** The days on screen; a month is shown in whole weeks, Monday first. */
function daysOf(span: Span, on: Date): Date[] {
  if (span === 'day') return [addDays(on, 0)];
  const monday = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
  if (span === 'week') return Array.from({ length: 7 }, (_, i) => addDays(monday(on), i));
  const first = monday(new Date(on.getFullYear(), on.getMonth(), 1));
  const next = new Date(on.getFullYear(), on.getMonth() + 1, 1);
  const days: Date[] = [];
  for (let d = first; d < next || days.length % 7; d = addDays(d, 1)) days.push(d);
  return days;
}

/**
 * Every post that is planned, went out or failed, by day. A post that hasn't gone out is dragged
 * to another day (or hour); from the keyboard and on a phone it is moved from the opened post.
 */
export function SocialCalendarTab({
  onNew,
  onOpen,
}: {
  /** A new post for this moment. */
  onNew: (at: string) => void;
  onOpen: (postId: string) => void;
}) {
  const api = useSocialApi();
  const { toast } = useToast();
  const [span, setSpan] = React.useState<Span>('month');
  const [on, setOn] = React.useState(() => addDays(new Date(), 0));
  const [posts, setPosts] = React.useState<SocialPostView[] | null>(null);
  const [loose, setLoose] = React.useState<SocialPostView[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [platform, setPlatform] = React.useState<SocialPlatformId | ''>('');
  const [show, setShow] = React.useState('all');
  const [drag, setDrag] = React.useState<SocialPostView | null>(null);
  const [over, setOver] = React.useState<string | null>(null);

  const days = daysOf(span, on);
  const from = days[0]!.getTime();
  const until = addDays(days.at(-1)!, 1).getTime();
  const asked = React.useRef('');
  const read = React.useCallback(async () => {
    const key = `${from}|${until}`;
    asked.current = key;
    try {
      const [r, drafts] = await Promise.all([
        api.calendar(new Date(from), new Date(until)),
        api.list('drafts'),
      ]);
      if (asked.current !== key) return;
      setPosts(r.items);
      setLoose(drafts.items.filter((p) => !p.scheduledAt && (p.company?.can.edit ?? true)));
      setError(null);
    } catch (e) {
      if (asked.current === key) setError((e as Error).message);
    }
  }, [api, from, until]);
  React.useEffect(() => {
    setPosts(null);
    void read();
  }, [read]);
  useSocialChange((e) => {
    if (!e.accounts && !e.library) void read();
  });

  const has = SHOW.find((s) => s.id === show)!.has;
  const fits = (p: SocialPostView) =>
    (!platform || p.deliveries.some((d) => d.platform === platform)) &&
    (!has || has.includes(p.status));
  const shown = (posts ?? []).filter(fits);
  const byDay = new Map<string, SocialPostView[]>();
  for (const p of shown) {
    const at = socialPostTime(p);
    if (!at) continue;
    const k = dayKey(new Date(at));
    byDay.set(k, [...(byDay.get(k) ?? []), p]);
  }
  const used = [...new Set((posts ?? []).flatMap((p) => p.deliveries.map((d) => d.platform)))];
  const today = dayKey(new Date());
  const past = (d: Date) => dayKey(d) !== today && d < new Date();
  const movable = (p: SocialPostView) =>
    canMoveSocialPost(p.status) && (p.company?.can.edit ?? true);

  const step = (n: number) =>
    setOn(
      span === 'month'
        ? new Date(on.getFullYear(), on.getMonth() + n, 1)
        : addDays(on, span === 'week' ? n * 7 : n),
    );
  const heading =
    span === 'month'
      ? on.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
      : span === 'day'
        ? on.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
        : `${days[0]!.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${days[6]!.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  /** The day at this hour, or an hour from now when that has passed. */
  const startAt = (d: Date, hour = 10) =>
    new Date(
      Math.max(
        new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour).getTime(),
        Date.now() + 3_600_000,
      ),
    ).toISOString();

  const drop = async (day: Date, hour?: number) => {
    const p = drag;
    setDrag(null);
    setOver(null);
    if (!p) return;
    const at = socialMoveTo(p.scheduledAt, day);
    if (hour !== undefined && hour !== at.getHours()) at.setHours(hour, 0, 0, 0);
    if (at.getTime() === new Date(p.scheduledAt ?? 0).getTime()) return;
    if (at <= new Date()) return toast({ title: 'That time has passed', tone: 'info' });
    const before = [posts, loose] as const;
    const moved = { ...p, scheduledAt: at.toISOString() };
    setPosts((l) => [...(l ?? []).filter((x) => x.id !== p.id), moved]);
    setLoose((l) => l.filter((x) => x.id !== p.id));
    try {
      await api.move(p.id, at);
      toast({
        title: `${p.status === 'draft' ? 'Draft planned for' : 'Moved to'} ${at.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`,
        description: p.status === 'draft' ? 'It stays a draft until you schedule it.' : undefined,
        tone: 'success',
      });
    } catch (e) {
      setPosts(before[0]);
      setLoose(before[1]);
      toast({ title: 'Couldn’t move it', description: (e as Error).message, tone: 'danger' });
    }
  };
  /** What a day or an hour needs to take a dropped post. */
  const target = (key: string, day: Date, hour?: number) => {
    const open = hour === undefined ? !past(day) : startsLater(day, hour);
    return {
      onDragOver: (e: React.DragEvent) => {
        if (!drag || !open) return;
        e.preventDefault();
        setOver(key);
      },
      onDragLeave: () => setOver((o) => (o === key ? null : o)),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        void drop(day, hour);
      },
    };
  };

  const item = (p: SocialPostView) => {
    const at = socialPostTime(p);
    const can = movable(p);
    return (
      <button
        key={p.id}
        type="button"
        draggable={can}
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', p.id);
          e.dataTransfer.effectAllowed = 'move';
          setDrag(p);
        }}
        onDragEnd={() => {
          setDrag(null);
          setOver(null);
        }}
        onClick={() => onOpen(p.id)}
        data-testid="calendar-post"
        className={cn(
          'group/item block w-full rounded-lg border border-l-4 border-border bg-surface px-1.5 py-1 text-left shadow-sm transition hover:border-border-strong hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
          EDGE[p.status] ?? 'border-l-accent',
          can && 'cursor-grab active:cursor-grabbing',
          drag?.id === p.id && 'opacity-40',
        )}
      >
        <span className="flex items-center gap-1">
          {can ? (
            <GripVertical
              className="-ml-1 size-3 shrink-0 text-text-subtle max-md:hidden"
              aria-hidden
            />
          ) : null}
          {at ? <span className="text-[11px] font-semibold text-text">{clock(at)}</span> : null}
          <span className="ml-auto flex -space-x-1">
            {[...new Set(p.deliveries.map((d) => d.platform))].slice(0, 3).map((x) => (
              <PlatformMark key={x} platform={x} size="sm" className="!size-4 !rounded" />
            ))}
          </span>
        </span>
        <span className="block truncate text-meta text-text">
          {p.title || p.caption || 'Post without words'}
        </span>
        <span className="block truncate text-[11px] text-text-muted">
          {p.company ? `${p.company.author.name} · ` : ''}
          {POST_STATUS[p.status].label}
        </span>
      </button>
    );
  };
  const add = (d: Date, hour?: number) => (
    <button
      type="button"
      aria-label={`New post on ${d.toLocaleDateString()}${hour === undefined ? '' : `, ${hour}:00`}`}
      onClick={() => onNew(startAt(d, hour))}
      className="rounded p-1 text-text-subtle hover:bg-surface-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <Plus className="size-3.5" />
    </button>
  );
  const dayNumber = (d: Date) => (
    <span
      className={cn(
        'text-meta text-text-muted',
        dayKey(d) === today &&
          'flex size-6 items-center justify-center rounded-full bg-accent font-semibold text-accent-fg',
      )}
    >
      {d.getDate()}
    </span>
  );

  return (
    <div className="space-y-3" data-testid="social-calendar">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => setOn(addDays(new Date(), 0))}>
          Today
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label="Earlier" onClick={() => step(-1)}>
          <ChevronLeft />
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label="Later" onClick={() => step(1)}>
          <ChevronRight />
        </Button>
        <h3 className="text-h3 text-text" aria-live="polite">
          {heading}
        </h3>
        <span className="flex-1" />
        <div role="group" aria-label="Show" className="flex rounded-lg bg-surface-raised p-0.5">
          {SPANS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={span === id}
              onClick={() => setSpan(id)}
              className={cn(
                'h-8 rounded-md px-3 text-label',
                span === id ? 'bg-surface text-text shadow-sm' : 'text-text-muted hover:text-text',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          aria-label="Platform"
          className={cn(selectClass, 'w-auto')}
          value={platform}
          onChange={(e) => setPlatform(e.target.value as SocialPlatformId | '')}
        >
          <option value="">Every platform</option>
          {used.map((p) => (
            <option key={p} value={p}>
              {SOCIAL_PLATFORM_BY_ID[p].name}
            </option>
          ))}
        </select>
        <select
          aria-label="Status"
          className={cn(selectClass, 'w-auto')}
          value={show}
          onChange={(e) => setShow(e.target.value)}
        >
          {SHOW.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      {error ? (
        <StateView
          state="error"
          title="Couldn’t load the calendar"
          description={error}
          action={<Button onClick={() => void read()}>Try again</Button>}
        />
      ) : null}
      {loose.length ? (
        <section
          aria-label="Drafts without a day"
          className="rounded-2xl border border-dashed border-border-strong p-3"
        >
          <p className="mb-2 text-meta text-text-muted">
            Drafts without a day.{' '}
            <span className="max-md:hidden">Drag one to the day you have in mind.</span>
            <span className="md:hidden">Open one to choose a day.</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {loose.slice(0, 8).map((p) => (
              <div key={p.id} className="w-48 max-w-full">
                {item(p)}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {span === 'day' ? (
        <ol className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
          {Array.from({ length: 24 }, (_, hour) => {
            const key = `h${hour}`;
            const list = (byDay.get(dayKey(on)) ?? []).filter(
              (p) => new Date(socialPostTime(p)!).getHours() === hour,
            );
            // The night stays folded away unless something is planned in it.
            if (!list.length && (hour < 6 || hour > 22) && !drag) return null;
            return (
              <li
                key={key}
                {...target(key, on, hour)}
                className={cn(
                  'flex min-h-12 items-start gap-3 border-b border-border px-3 py-1.5 last:border-0',
                  over === key && 'bg-accent-soft',
                )}
              >
                <span className="w-14 shrink-0 pt-1 text-meta text-text-subtle">
                  {new Date(2000, 0, 1, hour).toLocaleTimeString(undefined, { hour: 'numeric' })}
                </span>
                <div className="min-w-0 max-w-md flex-1 space-y-1">{list.map(item)}</div>
                {startsLater(on, hour) ? add(on, hour) : null}
              </li>
            );
          })}
        </ol>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-2xl border border-border bg-surface shadow-sm md:block">
            <div className="grid grid-cols-7 border-b border-border">
              {days.slice(0, 7).map((d) => (
                <span key={d.getDay()} className="px-2 py-1.5 text-meta text-text-muted">
                  {d.toLocaleDateString(undefined, { weekday: 'short' })}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {days.map((d) => {
                const key = dayKey(d);
                const list = byDay.get(key) ?? [];
                const most = span === 'week' ? 50 : 3;
                return (
                  <div
                    key={key}
                    {...target(key, d)}
                    className={cn(
                      'min-w-0 space-y-1 border-b border-r border-border p-1.5 transition-colors',
                      span === 'week' ? 'min-h-80' : 'min-h-28',
                      span === 'month' && d.getMonth() !== on.getMonth() && 'bg-surface-sunken',
                      drag && past(d) && 'opacity-50',
                      over === key && 'bg-accent-soft ring-2 ring-inset ring-accent',
                    )}
                  >
                    <div className="flex h-6 items-center justify-between">
                      {dayNumber(d)}
                      {past(d) ? null : add(d)}
                    </div>
                    {list.slice(0, most).map(item)}
                    {list.length > most ? (
                      <button
                        type="button"
                        className="text-meta text-accent hover:underline"
                        onClick={() => {
                          setOn(d);
                          setSpan('day');
                        }}
                      >
                        {list.length - most} more
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="space-y-3 md:hidden">
            {days
              .filter((d) => byDay.has(dayKey(d)))
              .map((d) => (
                <div key={dayKey(d)} className="space-y-1.5">
                  <p className="text-label text-text">
                    {d.toLocaleDateString(undefined, {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'short',
                    })}
                  </p>
                  {byDay.get(dayKey(d))!.map(item)}
                </div>
              ))}
          </div>
        </>
      )}
      {posts && !shown.length ? (
        <p className="py-4 text-center text-label font-normal text-text-muted">
          {posts.length ? 'No posts match.' : 'Nothing is planned or published in this time.'}
        </p>
      ) : null}
    </div>
  );
}

function startsLater(d: Date, hour: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour) > new Date();
}
