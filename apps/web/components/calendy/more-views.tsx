'use client';
import * as React from 'react';
import { Archive, ArchiveRestore, CheckCircle2, Download, Plus, Trash2, Users } from 'lucide-react';
import {
  CALENDY_LAYERS,
  addDaysYmd,
  calendyDate,
  calendyMonthDays,
  calendyType,
  daysBetweenYmd,
  describeCalendyRepeat,
  nextWorldOccurrence,
  worldAudience,
  worldCategory,
  type CalendyEvent,
  type CalendyItem,
  type CalendyLayer,
  type WorldEvent,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { calendarFormat, clockText, dayText, useNow } from '@/lib/calendy';
import { canMove, isWeekend, itemLabel, placeOf, type ViewProps } from './views';

/** A year at a glance: every day shaded by how full it is, with its colours. */
export function YearView({
  date,
  today,
  prefs,
  byDay,
  onDay,
  onMonth,
}: ViewProps & { onMonth: (date: string) => void }) {
  const year = date.slice(0, 4);
  return (
    <div
      className="grid gap-x-7 gap-y-6 p-4 sm:grid-cols-2 sm:p-6 lg:grid-cols-3 2xl:grid-cols-4"
      data-testid="calendy-year"
    >
      {Array.from({ length: 12 }, (_, m) => {
        const first = `${year}-${String(m + 1).padStart(2, '0')}-01`;
        const month = first.slice(0, 7);
        const days = calendyMonthDays(first, prefs.weekStart);
        const count = days
          .filter((d) => d.startsWith(month))
          .reduce((n, d) => n + (byDay.get(d) ?? []).filter((i) => !i.special).length, 0);
        return (
          <section key={month}>
            <button
              type="button"
              onClick={() => onMonth(first)}
              className="mb-1.5 flex w-full items-baseline gap-2 rounded-md px-1 text-left hover:bg-surface-raised"
            >
              <span
                className={cn(
                  'font-display text-title font-semibold',
                  today.startsWith(month) ? 'text-accent' : 'text-text',
                )}
              >
                {dayText(first, { month: 'long' })}
              </span>
              {count ? (
                <span className="ms-auto text-meta text-text-muted">
                  {count} {count === 1 ? 'event' : 'events'}
                </span>
              ) : null}
            </button>
            <div className="grid grid-cols-7 gap-px text-center">
              {days.slice(0, 7).map((d) => (
                <span
                  key={d}
                  className={cn(
                    'pb-1 text-[10px]',
                    isWeekend(d, prefs) ? 'font-bold text-accent' : 'text-text-subtle',
                  )}
                >
                  {dayText(d, { weekday: 'narrow' })}
                </span>
              ))}
              {days.map((d) => {
                if (!d.startsWith(month)) return <span key={d} />;
                const items = (byDay.get(d) ?? []).filter((i) => !i.special || i.special.major);
                const busy = Math.min(4, items.filter((i) => !i.special).length);
                const colors = [...new Set(items.map((i) => i.color))].slice(0, 3);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onDay(d)}
                    title={items.map((i) => i.title).join('\n') || undefined}
                    aria-label={`${dayText(d, { day: 'numeric', month: 'long' })}, ${items.length} entries`}
                    aria-current={d === today ? 'date' : undefined}
                    className={cn(
                      'relative flex h-8 flex-col items-center justify-center rounded-md text-[11px] tabular-nums transition-transform hover:scale-110 hover:shadow-md',
                      d === today ? 'bg-accent font-bold text-accent-fg' : 'text-text',
                    )}
                    style={
                      busy && d !== today
                        ? {
                            background: `color-mix(in oklab, var(--sc-color-accent) ${6 + busy * 8}%, transparent)`,
                          }
                        : undefined
                    }
                  >
                    {Number(d.slice(8))}
                    <span className="absolute bottom-[3px] flex gap-[2px]" aria-hidden>
                      {colors.map((c) => (
                        <span
                          key={c}
                          className="size-[4px] rounded-full"
                          style={{ background: d === today ? 'currentColor' : c }}
                        />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

const DAY_PX = 92;
/** Weeks side by side: each calendar on its own line, long events as bars across their days. */
export function GanttView({
  days,
  today,
  prefs,
  items,
  onOpen,
  onAdd,
}: Pick<ViewProps, 'today' | 'prefs' | 'onOpen' | 'onAdd'> & {
  days: string[];
  items: CalendyItem[];
}) {
  const box = React.useRef<HTMLDivElement>(null);
  const from = days[0]!;
  React.useEffect(() => {
    const at = days.indexOf(today);
    box.current?.scrollTo({ left: Math.max(0, at - 1) * DAY_PX });
    // Only when other weeks open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from]);
  const rows = [
    ...CALENDY_LAYERS,
    { id: 'special' as CalendyLayer, label: 'Special days', hint: '', color: '#EA580C' },
  ].flatMap((l) => {
    const of = items.filter(
      (i) => i.layer === l.id && i.lastDate >= from && i.date <= days[days.length - 1]!,
    );
    if (!of.length) return [];
    // Bars that overlap go on lines of their own.
    const lines: CalendyItem[][] = [];
    for (const i of of) {
      const line = lines.find((x) => x[x.length - 1]!.lastDate < i.date);
      if (line) line.push(i);
      else lines.push([i]);
    }
    return [{ ...l, lines }];
  });
  return (
    <div ref={box} className="h-full overflow-auto" data-testid="calendy-timeline">
      <div style={{ width: 132 + days.length * DAY_PX }}>
        <div className="sticky top-0 z-20 flex border-b border-border bg-surface shadow-sm">
          <span className="sticky left-0 z-10 w-[132px] shrink-0 border-r border-border bg-surface" />
          {days.map((d) => (
            <span
              key={d}
              className={cn(
                'shrink-0 border-r border-border py-2 text-center text-meta',
                d === today
                  ? 'bg-accent font-bold text-accent-fg'
                  : isWeekend(d, prefs)
                    ? 'cy-weekend text-text'
                    : 'text-text-muted',
              )}
              style={{ width: DAY_PX }}
            >
              {dayText(d, { weekday: 'short', day: 'numeric' })}
              {d.endsWith('-01') || d === from ? ` ${dayText(d, { month: 'short' })}` : ''}
            </span>
          ))}
        </div>
        {rows.length ? (
          rows.map((r) => (
            <div key={r.id} className="flex border-b border-border">
              <span className="sticky left-0 z-10 flex w-[132px] shrink-0 items-start gap-2 border-r border-border bg-surface px-3 py-2.5 text-label text-text">
                <span
                  aria-hidden
                  className="mt-1 size-2.5 shrink-0 rounded-full"
                  style={{ background: r.color }}
                />
                {r.label}
              </span>
              <div
                className="relative py-2"
                style={{
                  width: days.length * DAY_PX,
                  height: r.lines.length * 32 + 16,
                  backgroundImage: `repeating-linear-gradient(to right, transparent 0 ${DAY_PX - 1}px, var(--sc-color-border) ${DAY_PX - 1}px ${DAY_PX}px)`,
                }}
                onClick={(e) => {
                  const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
                  const d = days[Math.floor(x / DAY_PX)];
                  if (d) onAdd(d);
                }}
              >
                {r.lines.flatMap((line, n) =>
                  line.map((i) => {
                    const a = Math.max(0, daysBetweenYmd(from, i.date));
                    const b = Math.min(days.length - 1, daysBetweenYmd(from, i.lastDate));
                    return (
                      <button
                        key={i.key}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpen(i);
                        }}
                        aria-label={itemLabel(i)}
                        title={itemLabel(i)}
                        data-testid={`calendy-${i.kind}`}
                        className={cn(
                          'absolute flex h-7 items-center gap-1 truncate rounded-lg px-2 text-left text-[11px] font-medium text-text shadow-sm transition-transform hover:z-10 hover:-translate-y-px',
                          (i.declined || i.cancelled || i.done) && 'line-through opacity-55',
                        )}
                        style={{
                          left: a * DAY_PX + 3,
                          width: (b - a + 1) * DAY_PX - 7,
                          top: 8 + n * 32,
                          background: `linear-gradient(90deg, color-mix(in oklab, ${i.color} 34%, var(--sc-color-surface)), color-mix(in oklab, ${i.color} 18%, var(--sc-color-surface)))`,
                          boxShadow: `inset 3px 0 0 ${i.color}`,
                        }}
                      >
                        <span aria-hidden>{i.emoji}</span>
                        <span className="truncate">{i.title}</span>
                      </button>
                    );
                  }),
                )}
              </div>
            </div>
          ))
        ) : (
          <p className="p-10 text-center text-label font-normal text-text-muted">
            Nothing in these weeks.
          </p>
        )}
      </div>
    </div>
  );
}

/** A week as columns of cards: what a day holds, in full. */
export function ScheduleView({
  days,
  today,
  prefs,
  byDay,
  onOpen,
  onAdd,
  onMove,
  me,
}: Omit<ViewProps, 'date'> & { days: string[] }) {
  const now = useNow();
  const [over, setOver] = React.useState<string | null>(null);
  const held = React.useRef<CalendyItem | null>(null);
  return (
    <div
      className="flex h-full snap-x gap-3 overflow-x-auto p-3 sm:p-4"
      data-testid="calendy-schedule"
    >
      {days.map((d) => {
        const items = byDay.get(d) ?? [];
        return (
          <section
            key={d}
            onDragOver={(e) => {
              if (!held.current) return;
              e.preventDefault();
              setOver(d);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (held.current) onMove?.(held.current, d);
              held.current = null;
              setOver(null);
            }}
            data-drop={over === d ? '' : undefined}
            className={cn(
              'cy-drop flex w-[230px] shrink-0 snap-start flex-col rounded-2xl border bg-surface/70 xl:w-auto xl:min-w-0 xl:flex-1',
              d === today ? 'border-accent' : 'border-border',
              isWeekend(d, prefs) && 'cy-weekend',
            )}
          >
            <header className="flex items-center gap-2 px-3 pb-2 pt-3">
              <span
                className={cn(
                  'flex size-9 items-center justify-center rounded-xl font-display text-title font-bold tabular-nums',
                  d === today ? 'bg-accent text-accent-fg' : 'bg-surface-raised text-text',
                )}
              >
                {Number(d.slice(8))}
              </span>
              <span className="min-w-0 text-label text-text">
                {dayText(d, { weekday: 'long' })}
                <span className="block text-meta font-normal text-text-muted">
                  {items.length ? `${items.length} planned` : 'Free'}
                </span>
              </span>
              <button
                type="button"
                onClick={() => onAdd(d)}
                aria-label={`Add on ${dayText(d, { weekday: 'long', day: 'numeric', month: 'long' })}`}
                className="ms-auto rounded-full p-1.5 text-text-muted hover:bg-surface-raised hover:text-text"
              >
                <Plus className="size-4" />
              </button>
            </header>
            <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-3">
              {items.map((i) => {
                const mine = !!onMove && canMove(i, me);
                const on = !i.allDay && i.start <= now && i.end > now;
                return (
                  <button
                    key={i.key}
                    type="button"
                    draggable={mine}
                    onDragStart={(e) => {
                      held.current = i;
                      e.dataTransfer.setData('text/plain', i.title);
                    }}
                    onDragEnd={() => {
                      held.current = null;
                      setOver(null);
                    }}
                    onClick={() => onOpen(i)}
                    data-testid={`calendy-${i.kind}`}
                    className={cn(
                      'rounded-xl border border-border bg-surface p-2.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md',
                      (i.declined || i.cancelled || i.done) && 'opacity-55',
                      i.asked && 'border-dashed',
                    )}
                    style={{ boxShadow: `inset 0 3px 0 ${i.color}` }}
                  >
                    <span className="flex items-center gap-1.5 text-meta text-text-muted">
                      <span aria-hidden>{i.emoji}</span>
                      {i.time ? clockText(i.time) : 'All day'}
                      {on ? (
                        <span className="ms-auto rounded-full bg-accent px-1.5 text-[10px] font-bold text-accent-fg">
                          Now
                        </span>
                      ) : null}
                      {i.done ? (
                        <CheckCircle2 className="ms-auto size-3.5 text-success" aria-label="Done" />
                      ) : null}
                    </span>
                    <span
                      className={cn(
                        'mt-0.5 line-clamp-2 text-label text-text',
                        (i.cancelled || i.done || i.declined) && 'line-through',
                      )}
                    >
                      {i.title}
                    </span>
                    {placeOf(i) ? (
                      <span className="mt-0.5 line-clamp-1 text-meta text-text-muted">
                        {placeOf(i)}
                      </span>
                    ) : null}
                    {i.event?.guests.length ? (
                      <span className="mt-1 flex items-center gap-1 text-meta text-text-muted">
                        <Users className="size-3" /> {i.event.guests.length}
                      </span>
                    ) : null}
                  </button>
                );
              })}
              {!items.length ? (
                <button
                  type="button"
                  onClick={() => onAdd(d)}
                  className="rounded-xl border border-dashed border-border py-6 text-meta text-text-subtle hover:border-accent hover:text-text"
                >
                  Plan something
                </button>
              ) : null}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** The day it is on next, on the reader's calendar. */
const nextDay = (e: CalendyEvent | WorldEvent, now: Date) => {
  const next = nextWorldOccurrence(e, now);
  return next ? (e.allDay ? next.date : calendyDate(next.start, calendarFormat.zone)) : null;
};
type Row =
  | { id: string; kind: 'mine'; e: CalendyEvent; next: string | null }
  | { id: string; kind: 'world'; e: WorldEvent; next: string | null };
type Shelf = 'coming' | 'past' | 'archived';

/** Every event as a list, to look things up and tidy: finish, put away, export, delete. */
export function ListView({
  events,
  world,
  query,
  me,
  onOpenEvent,
  onOpenWorld,
  onArchive,
  onDelete,
  onExport,
}: {
  events: CalendyEvent[];
  world: WorldEvent[];
  query: string;
  me: string;
  onOpenEvent: (e: CalendyEvent, date: string) => void;
  onOpenWorld: (e: WorldEvent) => void;
  onArchive: (e: CalendyEvent[], on: boolean) => void;
  onDelete: (e: CalendyEvent[]) => void;
  onExport: (e: (CalendyEvent | WorldEvent)[]) => void;
}) {
  const now = useNow();
  const [shelf, setShelf] = React.useState<Shelf>('coming');
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [asking, setAsking] = React.useState(false);
  React.useEffect(() => {
    setPicked(new Set());
    setAsking(false);
  }, [shelf, query]);
  const minute = Math.floor(now.getTime() / 60_000);
  const rows = React.useMemo(() => {
    const at = new Date(minute * 60_000);
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (...t: string[]) => {
      const text = t.join(' ').toLowerCase();
      return words.every((w) => text.includes(w));
    };
    const all: Row[] = [
      ...events
        .filter((e) =>
          hit(e.title, e.description, e.location, calendyType(e.type).label, e.ownerName),
        )
        .map((e) => ({
          id: e.eventId,
          kind: 'mine' as const,
          e,
          next: nextDay(e, at),
        })),
      ...world
        .filter((e) =>
          hit(
            e.title,
            e.description,
            e.location,
            worldCategory(e.category).label,
            e.organizer.name,
          ),
        )
        .map((e) => ({ id: e.eventId, kind: 'world' as const, e, next: nextDay(e, at) })),
    ];
    const of: Record<Shelf, Row[]> = { coming: [], past: [], archived: [] };
    for (const r of all)
      of[r.kind === 'mine' && r.e.archived ? 'archived' : r.next ? 'coming' : 'past'].push(r);
    of.coming.sort(
      (a, b) => a.next!.localeCompare(b.next!) || (a.e.time ?? '').localeCompare(b.e.time ?? ''),
    );
    of.past.sort((a, b) => b.e.date.localeCompare(a.e.date));
    of.archived.sort((a, b) => b.e.date.localeCompare(a.e.date));
    return of;
  }, [events, world, query, minute]);
  const list = rows[shelf];
  const [shown, setShown] = React.useState(100);
  const chosen = list.filter((r) => picked.has(r.id));
  const own = chosen.flatMap((r) => (r.kind === 'mine' && r.e.ownerId === me ? [r.e] : []));
  return (
    <div className="flex h-full flex-col" data-testid="calendy-list">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-2 sm:px-4">
        {(
          [
            ['coming', 'Coming up'],
            ['past', 'Past'],
            ['archived', 'Archived'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={shelf === id}
            onClick={() => setShelf(id)}
            className={cn(
              'rounded-full border px-3 py-1 text-meta',
              shelf === id
                ? 'border-accent bg-accent-soft font-medium text-text'
                : 'border-border text-text-muted hover:text-text',
            )}
          >
            {label} {rows[id].length ? `(${rows[id].length})` : ''}
          </button>
        ))}
        {chosen.length ? (
          <span className="ms-auto flex flex-wrap items-center gap-1.5">
            <span className="text-meta text-text-muted">{chosen.length} selected</span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                onExport(chosen.map((r) => r.e));
                setPicked(new Set());
              }}
            >
              <Download /> Export
            </Button>
            {own.length ? (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    onArchive(own, shelf !== 'archived');
                    setPicked(new Set());
                  }}
                >
                  {shelf === 'archived' ? <ArchiveRestore /> : <Archive />}
                  {shelf === 'archived' ? 'Bring back' : 'Archive'}
                </Button>
                {asking ? (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      onDelete(own);
                      setPicked(new Set());
                      setAsking(false);
                    }}
                  >
                    Delete {own.length} for good
                  </Button>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>
                    <Trash2 /> Delete
                  </Button>
                )}
              </>
            ) : null}
          </span>
        ) : null}
      </div>
      {list.length ? (
        <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
          {list.slice(0, shown).map((r) => {
            const date = r.next ?? r.e.date;
            const kind =
              r.kind === 'mine'
                ? calendyType(r.e.type)
                : { ...worldCategory(r.e.category), label: worldAudience(r.e.audience.kind).short };
            return (
              <li
                key={r.id}
                className="flex items-center gap-3 px-3 py-2 hover:bg-surface-raised sm:px-4"
              >
                <input
                  type="checkbox"
                  aria-label={`Select ${r.e.title}`}
                  checked={picked.has(r.id)}
                  onChange={() =>
                    setPicked((p) => {
                      const n = new Set(p);
                      if (!n.delete(r.id)) n.add(r.id);
                      return n;
                    })
                  }
                  className="size-4 accent-[var(--sc-color-accent)]"
                />
                <button
                  type="button"
                  onClick={() => (r.kind === 'mine' ? onOpenEvent(r.e, date) : onOpenWorld(r.e))}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  data-testid="calendy-list-row"
                >
                  <span
                    aria-hidden
                    className="flex size-10 shrink-0 items-center justify-center rounded-xl text-lg"
                    style={{ background: `color-mix(in oklab, ${r.e.color} 20%, transparent)` }}
                  >
                    {kind.emoji}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label text-text">{r.e.title}</span>
                    <span className="block truncate text-meta text-text-muted">
                      {dayText(date, {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                      {r.e.time && r.e.timeZone === calendarFormat.zone
                        ? `, ${clockText(r.e.time)}`
                        : ''}
                      {r.e.repeat ? ` · ${describeCalendyRepeat(r.e.repeat, r.e.date)}` : ''}
                      {r.e.location ? ` · ${r.e.location}` : ''}
                    </span>
                  </span>
                  <span className="hidden shrink-0 rounded-full bg-surface-raised px-2.5 py-0.5 text-meta text-text-muted sm:inline">
                    {kind.label}
                  </span>
                </button>
              </li>
            );
          })}
          {list.length > shown ? (
            <li className="p-3 text-center">
              <Button size="sm" variant="secondary" onClick={() => setShown(shown + 100)}>
                Show more
              </Button>
            </li>
          ) : null}
        </ul>
      ) : (
        <StateView
          state="empty"
          title={
            query
              ? 'Nothing matches'
              : shelf === 'archived'
                ? 'Nothing archived'
                : 'Nothing here yet'
          }
          description={
            query
              ? 'Try fewer or other words.'
              : shelf === 'archived'
                ? 'Archive an event to take it off your calendar without deleting it.'
                : 'Your events show here as a list.'
          }
        />
      )}
    </div>
  );
}

/** The days a view shows, from the date it is on. */
export const ganttDays = (date: string, weekStart: number) => {
  const back = (new Date(`${date}T00:00:00Z`).getUTCDay() - weekStart + 7) % 7;
  return Array.from({ length: 28 }, (_, i) => addDaysYmd(date, i - back));
};
