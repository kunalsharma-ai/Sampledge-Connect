'use client';
import * as React from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { POST_FORMAT_LABEL, type CalendarEntry, type PostStatus } from '@sampledge/contracts';
import { Button, StateView, cn, useToast } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { localZone } from '@/lib/insights';
import { useNet } from '@/lib/network';
import { POSTS, usePostActions } from '@/lib/posts';
import { errorText } from '../network/ui';
import { FORMAT_ICON } from './composer';

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Monday-first weeks, the way most of the world reads a calendar. */
function gridOf(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7;
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - lead);
  return Array.from(
    { length: 42 },
    (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i),
  );
}

const STATUS_STYLE: Record<PostStatus, string> = {
  scheduled: 'border-accent/50 bg-accent-soft text-text',
  published: 'border-success/40 bg-success/10 text-text',
  draft: 'border-dashed border-border-strong bg-surface text-text-muted',
  failed: 'border-danger/50 bg-danger/10 text-danger',
};
const STATUS_WORD: Record<PostStatus, string> = {
  scheduled: 'Scheduled',
  published: 'Posted',
  draft: 'Draft',
  failed: 'Didn’t post',
};
const movable = (s: PostStatus) => s !== 'published';

/**
 * The publishing calendar (Content Studio): everything you posted, scheduled or drafted,
 * by day. Drag a scheduled post, draft or failed post onto another day to (re)schedule it at
 * the same time of day; click a day's + to plan a new post for it.
 */
export function CalendarView({
  onOpen,
  onCreate,
}: {
  onOpen: (postId: string) => void;
  onCreate: (at: Date) => void;
}) {
  const [month, setMonth] = React.useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const days = React.useMemo(() => gridOf(month), [month]);
  const from = days[0]!;
  const to = new Date(days[41]!.getTime() + DAY);
  const q = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
  const { data, loading } = useNet<CalendarEntry[]>(`${POSTS}/calendar?${q}`, ['posts']);
  const actions = usePostActions();
  const { toast } = useToast();
  const [over, setOver] = React.useState<string | null>(null);
  const [moved, setMoved] = React.useState<Record<string, string>>({});
  const today = startOfDay(new Date());

  const byDay = React.useMemo(() => {
    const m = new Map<string, CalendarEntry[]>();
    for (const e of data ?? []) {
      const at = new Date(moved[e.postId] ?? e.at);
      const k = dayKey(at);
      m.set(k, [...(m.get(k) ?? []), { ...e, at: at.toISOString() }]);
    }
    for (const list of m.values()) list.sort((a, b) => a.at.localeCompare(b.at));
    return m;
  }, [data, moved]);

  const counts = React.useMemo(() => {
    const c: Partial<Record<PostStatus, number>> = {};
    for (const e of data ?? []) c[e.status] = (c[e.status] ?? 0) + 1;
    return c;
  }, [data]);

  const drop = async (postId: string, day: Date) => {
    const e = data?.find((x) => x.postId === postId);
    if (!e || !movable(e.status)) return;
    const old = new Date(moved[postId] ?? e.at);
    const at =
      e.status === 'draft'
        ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0)
        : new Date(
            day.getFullYear(),
            day.getMonth(),
            day.getDate(),
            old.getHours(),
            old.getMinutes(),
          );
    // Today, but that time has passed: the next round hour.
    if (at.getTime() < Date.now() + 2 * 60_000) {
      const next = new Date(Date.now() + 3600_000);
      next.setMinutes(0, 0, 0);
      at.setTime(next.getTime());
    }
    if (startOfDay(at).getTime() !== day.getTime())
      return toast({ title: 'Pick today or a later day', tone: 'info' });
    setMoved((m) => ({ ...m, [postId]: at.toISOString() }));
    try {
      await actions.edit(
        postId,
        { publish: { mode: 'schedule', at: at.toISOString(), timeZone: localZone() } },
        'Reschedule post',
      );
      toast({
        title: `Scheduled for ${at.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`,
        tone: 'success',
      });
    } catch (err) {
      setMoved((m) => {
        const n = { ...m };
        delete n[postId];
        return n;
      });
      toast({ title: 'Couldn’t reschedule', description: errorText(err), tone: 'danger' });
    }
  };

  const title = month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Previous month"
          onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <h3 className="min-w-40 text-center text-h3 text-text">{title}</h3>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Next month"
          onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
        >
          <ChevronRight className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            const n = new Date();
            setMonth(new Date(n.getFullYear(), n.getMonth(), 1));
          }}
        >
          Today
        </Button>
        <div className="ml-auto flex flex-wrap gap-1.5 text-meta">
          {(['scheduled', 'published', 'draft', 'failed'] as const).map((s) =>
            counts[s] ? (
              <span key={s} className={cn('rounded-full border px-2 py-0.5', STATUS_STYLE[s])}>
                {counts[s]} {STATUS_WORD[s].toLowerCase()}
              </span>
            ) : null,
          )}
        </div>
      </div>
      <p className="text-meta text-text-subtle">
        Drag a scheduled post or draft to another day to schedule it. Times are in your time zone (
        {localZone()}).
      </p>
      {loading && !data ? (
        <StateView state="loading" title="Loading your calendar" />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          <div className="grid grid-cols-7 border-b border-border bg-surface-raised text-center text-overline uppercase text-text-subtle">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d} className="py-1.5">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d) => {
              const k = dayKey(d);
              const list = byDay.get(k) ?? [];
              const inMonth = d.getMonth() === month.getMonth();
              const past = d.getTime() < today.getTime();
              const isToday = d.getTime() === today.getTime();
              return (
                <div
                  key={k}
                  onDragOver={(e) => {
                    if (past) return;
                    e.preventDefault();
                    setOver(k);
                  }}
                  onDragLeave={() => setOver((o) => (o === k ? null : o))}
                  onDrop={(e) => {
                    e.preventDefault();
                    setOver(null);
                    const id = e.dataTransfer.getData('text/x-post');
                    if (id) void drop(id, d);
                  }}
                  className={cn(
                    'group relative flex min-h-28 flex-col gap-1 border-b border-r border-border p-1.5 transition-colors [&:nth-child(7n)]:border-r-0',
                    !inMonth && 'bg-surface-raised/40',
                    past && 'bg-surface-raised/60',
                    over === k && 'bg-accent-soft ring-2 ring-inset ring-accent',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={cn(
                        'flex size-6 items-center justify-center rounded-full text-meta',
                        isToday
                          ? 'bg-accent font-semibold text-accent-fg'
                          : inMonth
                            ? 'text-text'
                            : 'text-text-subtle',
                      )}
                    >
                      {d.getDate()}
                    </span>
                    {!past ? (
                      <button
                        aria-label={`Plan a post on ${d.toLocaleDateString(undefined, { dateStyle: 'medium' })}`}
                        onClick={() => {
                          const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 10, 0);
                          if (at.getTime() < Date.now() + 5 * 60_000) {
                            at.setTime(Date.now() + 3600_000);
                            at.setMinutes(0, 0, 0);
                          }
                          onCreate(at);
                        }}
                        className="rounded p-0.5 text-text-subtle opacity-0 transition-opacity hover:bg-accent-soft hover:text-accent focus:opacity-100 group-hover:opacity-100"
                      >
                        <Plus className="size-3.5" />
                      </button>
                    ) : null}
                  </div>
                  {list.slice(0, 3).map((e) => (
                    <EntryChip key={e.postId} e={e} onOpen={() => onOpen(e.postId)} />
                  ))}
                  {list.length > 3 ? (
                    <span className="px-1 text-[11px] text-text-subtle">
                      +{list.length - 3} more
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function EntryChip({ e, onOpen }: { e: CalendarEntry; onOpen: () => void }) {
  const Icon = FORMAT_ICON[e.format];
  const drag = movable(e.status);
  const time = new Date(e.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return (
    <button
      draggable={drag}
      onDragStart={(ev) => {
        const d = ev.dataTransfer;
        d.setData('text/x-post', e.postId);
        d.effectAllowed = 'move';
      }}
      onClick={onOpen}
      title={`${STATUS_WORD[e.status]} · ${POST_FORMAT_LABEL[e.format].one}${e.title || e.text ? ` · ${e.title || e.text}` : ''}`}
      className={cn(
        'flex w-full items-center gap-1 overflow-hidden rounded-md border px-1 py-0.5 text-left text-[11px] leading-tight shadow-sm',
        STATUS_STYLE[e.status],
        drag ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
      )}
    >
      {e.thumbUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={toApiUrl(e.thumbUrl)} alt="" className="size-5 shrink-0 rounded object-cover" />
      ) : (
        <Icon className="size-3.5 shrink-0" />
      )}
      <span className="shrink-0 tabular-nums opacity-80">{e.status === 'draft' ? '' : time}</span>
      <span className="truncate">{e.title || e.text || POST_FORMAT_LABEL[e.format].one}</span>
    </button>
  );
}
