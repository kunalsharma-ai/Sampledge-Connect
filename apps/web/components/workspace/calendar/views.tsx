'use client';
import * as React from 'react';
import { Ban, Building2, CalendarOff, Clock, Lock, MapPin, Palmtree, Video } from 'lucide-react';
import type { CalendarBlock, CalendarCategory, CalendarFeed, Meeting } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import {
  CALENDAR_STATUS_LABELS,
  STATUS_STYLE,
  addDays,
  calendarStatus,
  dayKey,
  sameDay,
  startOfDay,
  startOfMonth,
  startOfWeek,
  type CalendarView,
} from '@/lib/calendar';

const HOUR_PX = 52;
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric' });
const longDayFmt = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'long' });
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const fmtTime = (iso: string | Date) => timeFmt.format(new Date(iso));

export interface ViewProps {
  view: CalendarView;
  anchor: Date;
  feed: CalendarFeed;
  categories: CalendarCategory[];
  selected: string | null;
  onSelect: (id: string) => void;
  onCreateAt: (d: Date) => void;
  onOpenDay: (d: Date) => void;
  /** A block of your own was clicked (to remove it). */
  onBlock?: (b: CalendarBlock) => void;
}

export function colorOf(m: Meeting, categories: CalendarCategory[]) {
  return categories.find((c) => c.id === (m.calendar?.category ?? 'general'))?.color ?? '#3B82F6';
}

function StatusDot({ m, className }: { m: Meeting; className?: string }) {
  const s = calendarStatus(m);
  return (
    <span
      title={CALENDAR_STATUS_LABELS[s]}
      className={cn('inline-block size-2 shrink-0 rounded-full', STATUS_STYLE[s].dot, className)}
    />
  );
}

/** A meeting chip: category colour bar, status dot, sync warning. */
function EventChip({
  m,
  categories,
  selected,
  onSelect,
  compact,
}: {
  m: Meeting;
  categories: CalendarCategory[];
  selected: boolean;
  onSelect: () => void;
  compact?: boolean;
}) {
  const color = colorOf(m, categories);
  const status = calendarStatus(m);
  const sync = m.calendar?.sync.state;
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      data-testid="cal-event"
      className={cn(
        'group flex w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left text-[12px] leading-tight transition-all hover:brightness-110',
        status === 'cancelled' && 'line-through opacity-60',
        selected && 'ring-2 ring-accent',
      )}
      style={{ background: `${color}22`, borderLeft: `3px solid ${color}` }}
    >
      <StatusDot m={m} />
      {!compact ? (
        <span className="shrink-0 tabular-nums text-text-muted">{fmtTime(m.startsAt)}</span>
      ) : null}
      <span className="truncate font-medium text-text">{m.title}</span>
      {sync === 'failed' || sync === 'action_required' ? (
        <span className="ml-auto text-danger" title="SampForce sync failed">
          !
        </span>
      ) : null}
    </button>
  );
}

export function CalendarViews(p: ViewProps) {
  if (p.view === 'day' || p.view === 'week') return <TimeGrid {...p} />;
  if (p.view === 'month') return <MonthGrid {...p} />;
  if (p.view === 'year') return <YearGrid {...p} />;
  return <AgendaList {...p} upcoming={p.view === 'upcoming'} />;
}

// ---------- day / week ----------

type Placed = { m: Meeting; col: number; cols: number };

/** Side-by-side columns for overlapping meetings. */
function layout(list: Meeting[]): Placed[] {
  const sorted = [...list].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const out: Placed[] = [];
  let group: Placed[] = [];
  let groupEnd = 0;
  const flush = () => {
    const cols = Math.max(1, ...group.map((g) => g.col + 1));
    for (const g of group) out.push({ ...g, cols });
    group = [];
  };
  for (const m of sorted) {
    const s = Date.parse(m.startsAt);
    if (group.length && s >= groupEnd) flush();
    const used = new Set(group.filter((g) => Date.parse(g.m.endsAt) > s).map((g) => g.col));
    let col = 0;
    while (used.has(col)) col++;
    group.push({ m, col, cols: 1 });
    groupEnd = Math.max(groupEnd, Date.parse(m.endsAt));
  }
  if (group.length) flush();
  return out;
}

function TimeGrid({
  view,
  anchor,
  feed,
  categories,
  selected,
  onSelect,
  onCreateAt,
  onBlock,
}: ViewProps) {
  const days =
    view === 'day'
      ? [startOfDay(anchor)]
      : [...Array(7)].map((_, i) => addDays(startOfWeek(anchor), i));
  const scroller = React.useRef<HTMLDivElement>(null);
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  React.useEffect(() => {
    scroller.current?.scrollTo({ top: HOUR_PX * 7.5 });
  }, [view]);

  const holidaysOn = (d: Date) => feed.holidays.filter((h) => h.date === dayKey(d));
  const allDayBlocks = (d: Date) =>
    feed.blocks.filter(
      (b) =>
        (b.allDay || Date.parse(b.endsAt) - Date.parse(b.startsAt) >= 86_400_000) &&
        Date.parse(b.startsAt) < addDays(d, 1).getTime() &&
        Date.parse(b.endsAt) > d.getTime(),
    );
  const hasTop = days.some((d) => holidaysOn(d).length || allDayBlocks(d).length);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex border-b border-border pl-14">
        {days.map((d) => {
          const today = sameDay(d, now);
          return (
            <div
              key={d.toISOString()}
              className="flex-1 border-l border-border/60 px-2 py-2 text-center"
            >
              <p
                className={cn(
                  'text-meta uppercase tracking-wide',
                  today ? 'text-accent' : 'text-text-subtle',
                )}
              >
                {d.toLocaleDateString(undefined, { weekday: 'short' })}
              </p>
              <p
                className={cn(
                  'mx-auto mt-0.5 flex size-8 items-center justify-center rounded-full font-display text-h3',
                  today ? 'bg-accent text-accent-fg shadow-md' : 'text-text',
                )}
              >
                {d.getDate()}
              </p>
            </div>
          );
        })}
      </div>
      {hasTop ? (
        <div className="flex border-b border-border pl-14">
          {days.map((d) => (
            <div
              key={d.toISOString()}
              className="flex min-h-7 flex-1 flex-col gap-0.5 border-l border-border/60 p-1"
            >
              {holidaysOn(d).map((h) => (
                <span
                  key={h.date}
                  className="flex items-center gap-1 truncate rounded bg-rose-500/15 px-1.5 py-0.5 text-[11px] font-medium text-rose-600 dark:text-rose-300"
                >
                  <Palmtree className="size-3" /> {h.label}
                </span>
              ))}
              {allDayBlocks(d).map((b) => (
                <span
                  key={b.blockId}
                  className="flex items-center gap-1 truncate rounded bg-surface-raised px-1.5 py-0.5 text-[11px] text-text-muted"
                >
                  <Ban className="size-3" /> {b.title}
                </span>
              ))}
            </div>
          ))}
        </div>
      ) : null}
      <div
        ref={scroller}
        className="relative min-h-0 flex-1 overflow-y-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        data-testid="time-grid"
        tabIndex={0}
        role="region"
        aria-label="Time grid"
      >
        <div className="relative flex" style={{ height: HOUR_PX * 24 }}>
          <div className="w-14 shrink-0">
            {[...Array(24)].map((_, h) => (
              <div
                key={h}
                className="relative text-right text-[11px] text-text-subtle"
                style={{ height: HOUR_PX }}
              >
                <span className="absolute -top-2 right-2">
                  {h === 0 ? '' : timeFmt.format(new Date(2026, 0, 1, h))}
                </span>
              </div>
            ))}
          </div>
          {days.map((d) => {
            const dayStart = d.getTime();
            const dayEnd = addDays(d, 1).getTime();
            const events = feed.events.filter(
              (m) => Date.parse(m.startsAt) < dayEnd && Date.parse(m.endsAt) > dayStart,
            );
            const blocks = feed.blocks.filter(
              (b) =>
                !b.allDay && Date.parse(b.startsAt) < dayEnd && Date.parse(b.endsAt) > dayStart,
            );
            const top = (iso: string) =>
              ((Math.max(Date.parse(iso), dayStart) - dayStart) / 3_600_000) * HOUR_PX;
            const height = (a: string, b: string) =>
              Math.max(
                18,
                ((Math.min(Date.parse(b), dayEnd) - Math.max(Date.parse(a), dayStart)) /
                  3_600_000) *
                  HOUR_PX,
              );
            return (
              <div
                key={d.toISOString()}
                className="relative flex-1 border-l border-border/60"
                onDoubleClick={(e) => {
                  const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                  const minutes = Math.floor(((e.clientY - r.top) / HOUR_PX) * 2) * 30;
                  onCreateAt(new Date(dayStart + minutes * 60_000));
                }}
              >
                {[...Array(24)].map((_, h) => (
                  <div key={h} className="border-b border-border/40" style={{ height: HOUR_PX }} />
                ))}
                {blocks.map((b) => (
                  <BlockBox
                    key={b.blockId}
                    b={b}
                    top={top(b.startsAt)}
                    height={height(b.startsAt, b.endsAt)}
                    onClick={onBlock ? () => onBlock(b) : undefined}
                  />
                ))}
                {layout(events).map(({ m, col, cols }) => {
                  const color = colorOf(m, categories);
                  const status = calendarStatus(m);
                  const h = height(m.startsAt, m.endsAt);
                  return (
                    <button
                      key={m.meetingId}
                      data-testid="cal-event"
                      onClick={() => onSelect(m.meetingId)}
                      className={cn(
                        'absolute overflow-hidden rounded-md border border-white/10 px-2 py-1 text-left shadow-sm transition-all hover:z-10 hover:shadow-lg',
                        selected === m.meetingId && 'z-10 ring-2 ring-accent',
                        status === 'cancelled' && 'opacity-55',
                      )}
                      style={{
                        top: top(m.startsAt) + 1,
                        height: h - 2,
                        left: `calc(${(col / cols) * 100}% + 2px)`,
                        width: `calc(${100 / cols}% - 4px)`,
                        background: `linear-gradient(135deg, ${color}33, ${color}1a)`,
                        borderLeft: `3px solid ${color}`,
                      }}
                    >
                      <p
                        className={cn(
                          'flex items-center gap-1 truncate text-[12px] font-semibold text-text',
                          status === 'cancelled' && 'line-through',
                        )}
                      >
                        <StatusDot m={m} />
                        <span className="truncate">{m.title}</span>
                      </p>
                      {h > 34 ? (
                        <p className="truncate text-[11px] text-text-muted">
                          {fmtTime(m.startsAt)} – {fmtTime(m.endsAt)}
                          {m.calendar?.client?.company ? ` · ${m.calendar.client.company}` : ''}
                        </p>
                      ) : null}
                      {h > 56 && m.calendar?.client?.name ? (
                        <p className="truncate text-[11px] text-text-subtle">
                          {m.calendar.client.name}
                        </p>
                      ) : null}
                      {m.calendar?.source === 'sampforce' && h > 34 ? (
                        <span className="absolute right-1 top-1 rounded bg-black/20 px-1 text-[9px] font-bold uppercase tracking-wide text-white/90">
                          SF
                        </span>
                      ) : null}
                    </button>
                  );
                })}
                {sameDay(d, now) ? (
                  <div
                    className="pointer-events-none absolute left-0 right-0 z-20 flex items-center"
                    style={{ top: ((now.getTime() - dayStart) / 3_600_000) * HOUR_PX }}
                  >
                    <span className="sc-now-dot -ml-1 size-2.5 rounded-full bg-rose-500" />
                    <span className="sc-now-line h-0.5 flex-1 bg-rose-500" />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function BlockBox({
  b,
  top,
  height,
  onClick,
}: {
  b: CalendarBlock;
  top: number;
  height: number;
  onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      data-testid="cal-block"
      className="absolute inset-x-0.5 overflow-hidden rounded-md border border-dashed border-border-strong px-2 py-1 text-[11px] text-text-muted"
      style={{
        top,
        height,
        backgroundImage:
          'repeating-linear-gradient(135deg, rgb(148 163 184 / 0.16) 0 6px, transparent 6px 12px)',
      }}
      title={
        b.source === 'sampforce'
          ? 'Blocked in SampForce'
          : b.source === 'business'
            ? 'A customer’s booking. Change it under Business → Bookings.'
            : 'Blocked time'
      }
    >
      <span className="flex items-center gap-1 truncate font-medium">
        {b.source === 'sampforce' ? <Building2 className="size-3" /> : <Lock className="size-3" />}
        {b.title}
      </span>
    </div>
  );
}

// ---------- month ----------

function MonthGrid({
  anchor,
  feed,
  categories,
  selected,
  onSelect,
  onOpenDay,
  onCreateAt,
}: ViewProps) {
  const first = startOfWeek(startOfMonth(anchor));
  const days = [...Array(42)].map((_, i) => addDays(first, i));
  const today = new Date();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid grid-cols-7 border-b border-border">
        {WEEKDAYS.map((d) => (
          <p key={d} className="px-2 py-2 text-meta uppercase tracking-wide text-text-subtle">
            {d}
          </p>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6">
        {days.map((d) => {
          const inMonth = d.getMonth() === anchor.getMonth();
          const end = addDays(d, 1).getTime();
          const events = feed.events.filter(
            (m) => Date.parse(m.startsAt) < end && Date.parse(m.endsAt) > d.getTime(),
          );
          const holiday = feed.holidays.find((h) => h.date === dayKey(d));
          const blocked = feed.blocks.some(
            (b) => Date.parse(b.startsAt) < end && Date.parse(b.endsAt) > d.getTime(),
          );
          return (
            <div
              key={d.toISOString()}
              onDoubleClick={() => onCreateAt(new Date(d.getTime() + 10 * 3_600_000))}
              className={cn(
                'flex min-h-0 flex-col gap-0.5 overflow-hidden border-b border-l border-border/60 p-1.5',
                !inMonth && 'bg-surface-sunken/50 opacity-60',
                holiday && 'bg-rose-500/[0.06]',
              )}
            >
              <div className="flex items-center gap-1">
                <button
                  onClick={() => onOpenDay(d)}
                  className={cn(
                    'flex size-6 items-center justify-center rounded-full text-meta font-semibold hover:bg-surface-raised',
                    sameDay(d, today) ? 'bg-accent text-accent-fg hover:bg-accent' : 'text-text',
                  )}
                >
                  {d.getDate()}
                </button>
                {holiday ? (
                  <span className="truncate text-[10px] text-rose-500">{holiday.label}</span>
                ) : null}
                {blocked && !holiday ? (
                  <Ban className="size-3 text-text-subtle" aria-label="Blocked time" />
                ) : null}
              </div>
              {events.slice(0, 3).map((m) => (
                <EventChip
                  key={m.meetingId}
                  m={m}
                  categories={categories}
                  selected={selected === m.meetingId}
                  onSelect={() => onSelect(m.meetingId)}
                />
              ))}
              {events.length > 3 ? (
                <button
                  onClick={() => onOpenDay(d)}
                  className="px-1.5 text-left text-[11px] font-medium text-accent hover:underline"
                >
                  +{events.length - 3} more
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- year ----------

function YearGrid({ anchor, feed, onOpenDay }: ViewProps) {
  const counts = new Map<string, number>();
  for (const m of feed.events)
    if (m.status !== 'cancelled') {
      const k = dayKey(new Date(m.startsAt));
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  const holidays = new Set(feed.holidays.map((h) => h.date));
  const max = Math.max(1, ...counts.values());
  const today = new Date();
  return (
    <div
      className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
      data-testid="year-grid"
    >
      {[...Array(12)].map((_, mi) => {
        const month = new Date(anchor.getFullYear(), mi, 1);
        const first = startOfWeek(month);
        const total = [...counts]
          .filter(([k]) =>
            k.startsWith(`${anchor.getFullYear()}-${String(mi + 1).padStart(2, '0')}`),
          )
          .reduce((s, [, n]) => s + n, 0);
        return (
          <div key={mi} className="rounded-xl border border-border bg-surface/60 p-3 shadow-sm">
            <div className="mb-2 flex items-baseline justify-between">
              <p className="font-display text-label text-text">{monthFmt.format(month)}</p>
              <p className="text-meta text-text-subtle">
                {total ? `${total} meeting${total === 1 ? '' : 's'}` : ''}
              </p>
            </div>
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {WEEKDAYS.map((w) => (
                <span key={w} className="text-[10px] text-text-subtle">
                  {w[0]}
                </span>
              ))}
              {[...Array(42)].map((_, i) => {
                const d = addDays(first, i);
                if (d.getMonth() !== mi) return <span key={i} />;
                const n = counts.get(dayKey(d)) ?? 0;
                return (
                  <button
                    key={i}
                    onClick={() => onOpenDay(d)}
                    title={n ? `${n} meeting${n === 1 ? '' : 's'}` : undefined}
                    className={cn(
                      'flex aspect-square items-center justify-center rounded text-[11px] transition-colors hover:ring-1 hover:ring-accent',
                      sameDay(d, today) && 'ring-2 ring-accent',
                      holidays.has(dayKey(d)) && 'text-rose-500',
                      n ? 'font-semibold text-white' : 'text-text-muted',
                    )}
                    style={
                      n ? { background: `rgb(99 102 241 / ${0.25 + 0.75 * (n / max)})` } : undefined
                    }
                  >
                    {d.getDate()}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------- agenda / upcoming ----------

function until(iso: string) {
  const ms = Date.parse(iso) - Date.now();
  if (ms < 0) return Date.now() < Date.parse(iso) + 3_600_000 ? 'Now' : '';
  const min = Math.round(ms / 60_000);
  if (min < 60) return `in ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `in ${h} h`;
  return `in ${Math.round(h / 24)} days`;
}

function AgendaList({
  feed,
  categories,
  selected,
  onSelect,
  upcoming,
}: ViewProps & { upcoming: boolean }) {
  let events = feed.events;
  if (upcoming)
    events = events.filter((m) => Date.parse(m.endsAt) > Date.now() && m.status !== 'cancelled');
  const groups = new Map<string, Meeting[]>();
  for (const m of events) {
    const k = dayKey(new Date(m.startsAt));
    groups.set(k, [...(groups.get(k) ?? []), m]);
  }
  if (!events.length)
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-10 text-center text-text-muted">
        <CalendarOff className="size-10 text-text-subtle" />
        <p className="text-label text-text">
          {upcoming ? 'Nothing coming up' : 'No meetings in this range'}
        </p>
        <p className="text-meta">
          Share your booking link, or double-click the calendar to schedule one.
        </p>
      </div>
    );
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-6" data-testid="agenda">
      {[...groups].map(([k, list]) => {
        const d = new Date(`${k}T00:00`);
        return (
          <section key={k} className="mb-5">
            <h3
              className={cn(
                'sticky top-0 z-10 mb-2 bg-bg/80 py-1 font-display text-label backdrop-blur',
                sameDay(d, new Date()) ? 'text-accent' : 'text-text',
              )}
            >
              {sameDay(d, new Date()) ? 'Today · ' : ''}
              {longDayFmt.format(d)}
            </h3>
            <ul className="space-y-2">
              {list.map((m) => {
                const color = colorOf(m, categories);
                const status = calendarStatus(m);
                const c = m.calendar;
                return (
                  <li key={m.meetingId}>
                    <button
                      onClick={() => onSelect(m.meetingId)}
                      data-testid="cal-event"
                      className={cn(
                        'flex w-full items-center gap-4 rounded-xl border border-border bg-surface/70 p-3 text-left shadow-sm transition-all hover:-translate-y-px hover:border-border-strong hover:shadow-md',
                        selected === m.meetingId && 'ring-2 ring-accent',
                      )}
                    >
                      <div className="w-20 shrink-0 text-right">
                        <p className="font-display text-label tabular-nums text-text">
                          {fmtTime(m.startsAt)}
                        </p>
                        <p className="text-meta tabular-nums text-text-subtle">
                          {fmtTime(m.endsAt)}
                        </p>
                      </div>
                      <span
                        className="h-10 w-1 shrink-0 rounded-full"
                        style={{ background: color }}
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            'truncate text-label text-text',
                            status === 'cancelled' && 'line-through opacity-60',
                          )}
                        >
                          {m.title}
                        </p>
                        <p className="flex flex-wrap items-center gap-x-3 text-meta text-text-muted">
                          {c?.client?.name || c?.client?.company ? (
                            <span className="flex items-center gap-1">
                              <Building2 className="size-3" />
                              {[c.client.name, c.client.company].filter(Boolean).join(' · ')}
                            </span>
                          ) : null}
                          {c?.location ? (
                            <span className="flex items-center gap-1">
                              <MapPin className="size-3" />
                              {c.location}
                            </span>
                          ) : (
                            <span className="flex items-center gap-1">
                              <Video className="size-3" />
                              {m.media === 'video' ? 'Video' : 'Voice'}
                            </span>
                          )}
                          {c?.source === 'sampforce' ? (
                            <span className="rounded bg-indigo-500/15 px-1.5 text-[10px] font-semibold uppercase text-indigo-500">
                              SampForce
                            </span>
                          ) : null}
                          {c?.source === 'booking' ? (
                            <span className="rounded bg-teal-500/15 px-1.5 text-[10px] font-semibold uppercase text-teal-600">
                              Booked
                            </span>
                          ) : null}
                        </p>
                      </div>
                      {upcoming ? (
                        <span className="hidden items-center gap-1 text-meta text-accent sm:flex">
                          <Clock className="size-3.5" />
                          {until(m.startsAt)}
                        </span>
                      ) : null}
                      <span
                        className={cn(
                          'flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1',
                          STATUS_STYLE[status].text,
                          STATUS_STYLE[status].ring,
                        )}
                      >
                        <span className={cn('size-1.5 rounded-full', STATUS_STYLE[status].dot)} />
                        {CALENDAR_STATUS_LABELS[status]}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function rangeTitle(view: CalendarView, anchor: Date) {
  if (view === 'day') return longDayFmt.format(anchor);
  if (view === 'week') {
    const s = startOfWeek(anchor);
    return `${dayFmt.format(s)} – ${dayFmt.format(addDays(s, 6))} ${s.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`;
  }
  if (view === 'month')
    return anchor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  if (view === 'year') return String(anchor.getFullYear());
  if (view === 'agenda') return `From ${longDayFmt.format(anchor)}`;
  return 'Next 60 days';
}
