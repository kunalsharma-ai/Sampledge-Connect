'use client';
import * as React from 'react';
import { BellRing, CheckCircle2, MapPin, Repeat, Video } from 'lucide-react';
import {
  SPECIAL_DAY_KIND_LABELS,
  addDaysYmd,
  calendyDate,
  calendyMonthDays,
  calendySlots,
  daysBetweenYmd,
  zoneClock,
  type CalendyItem,
  type CalendyPrefs,
} from '@sampledge/contracts';
import { StateView, cn } from '@sampledge/ui';
import { calendarFormat, clockText, dayText, useNow } from '@/lib/calendy';

/** The calendar's pictures: month grid, day and week timelines, and the upcoming list. */
export interface ViewProps {
  date: string;
  today: string;
  prefs: CalendyPrefs;
  byDay: Map<string, CalendyItem[]>;
  onOpen: (i: CalendyItem) => void;
  /** Start something new on a day (and time). */
  onAdd: (date: string, time?: string) => void;
  onDay: (date: string) => void;
  /** Dropped on another day (and time); absent where nothing can be moved. */
  onMove?: (i: CalendyItem, date: string, time?: string) => void;
  me: string;
}

/** Only what is yours to change can be dragged. */
export const canMove = (i: CalendyItem, me: string) =>
  (i.kind === 'event' && i.event!.ownerId === me) ||
  (i.kind === 'world' && i.world!.canEdit && !i.cancelled);
let dragged: { item: CalendyItem; grab: number } | null = null;
/** The entry being dragged, and where a day takes it. */
function dropOn(onDrop: (i: CalendyItem, e: React.DragEvent<HTMLElement>, grab: number) => void) {
  const mark = (e: React.DragEvent<HTMLElement>, on: boolean) => {
    if (on) e.currentTarget.dataset.drop = '';
    else delete e.currentTarget.dataset.drop;
  };
  return {
    onDragOver: (e: React.DragEvent<HTMLElement>) => {
      if (!dragged) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move' as const;
      mark(e, true);
    },
    onDragLeave: (e: React.DragEvent<HTMLElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) mark(e, false);
    },
    onDrop: (e: React.DragEvent<HTMLElement>) => {
      mark(e, false);
      const d = dragged;
      dragged = null;
      if (!d) return;
      e.preventDefault();
      onDrop(d.item, e, d.grab);
    },
  };
}
const dragFrom = (item: CalendyItem, on: boolean) =>
  on
    ? {
        draggable: true,
        onDragStart: (e: React.DragEvent<HTMLElement>) => {
          dragged = { item, grab: e.clientY - e.currentTarget.getBoundingClientRect().top };
          e.dataTransfer.effectAllowed = 'move' as const;
          e.dataTransfer.setData('text/plain', item.title);
        },
        onDragEnd: () => {
          dragged = null;
        },
      }
    : {};

/** Where it is, whichever kind of event. */
export const placeOf = (i: CalendyItem) => i.event?.location || i.world?.location || '';
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
export const isWeekend = (date: string, p: CalendyPrefs) => p.weekendDays.includes(weekday(date));
const tint = (color: string, pct: number) => `color-mix(in oklab, ${color} ${pct}%, transparent)`;
const itemState = (i: CalendyItem) =>
  `${i.asked ? ', invitation' : ''}${i.declined ? ', declined' : ''}${i.cancelled ? ', cancelled' : ''}${i.done ? ', done' : ''}`;
export const itemLabel = (i: CalendyItem) =>
  `${i.time ? `${clockText(i.time)} ` : ''}${i.title}${itemState(i)}`;

export function Chip({
  i,
  onOpen,
  movable = false,
}: {
  i: CalendyItem;
  onOpen: (i: CalendyItem) => void;
  movable?: boolean;
}) {
  const special = i.kind === 'special';
  return (
    <button
      type="button"
      {...dragFrom(i, movable)}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(i);
      }}
      title={special ? `${i.title} · ${SPECIAL_DAY_KIND_LABELS[i.special!.kind]}` : itemLabel(i)}
      data-testid={`calendy-${i.kind}`}
      className={cn(
        'flex min-h-6 w-full min-w-0 items-center gap-1 rounded-md px-1.5 py-[3px] text-left text-[11px] leading-4 text-text hover:brightness-110',
        (i.declined || i.cancelled || i.done) && 'line-through opacity-55',
        i.asked && 'border border-dashed',
        movable && 'cursor-grab active:cursor-grabbing',
      )}
      style={{
        background: tint(i.color, special ? 14 : 22),
        borderColor: i.asked ? i.color : undefined,
        boxShadow: special ? undefined : `inset 3px 0 0 ${i.color}`,
      }}
    >
      {i.done ? <CheckCircle2 className="size-3 shrink-0 text-success" aria-hidden /> : null}
      {special || i.allDay || i.kind === 'world' ? (
        <span aria-hidden className={special && i.special!.major ? 'cy-special-emoji' : undefined}>
          {i.emoji}
        </span>
      ) : null}
      {i.time ? (
        <span className="sr-only shrink-0 tabular-nums text-text-muted 2xl:not-sr-only">
          {clockText(i.time)}
        </span>
      ) : null}
      <span className={cn('truncate', (!special || i.special!.major) && 'font-medium')}>
        {i.title}
      </span>
      <span className="sr-only">{itemState(i)}</span>
    </button>
  );
}

/** Small mark that says what a special day is: a filled dot, a ring or a diamond. */
export function KindMark({ kind }: { kind: 'official' | 'cultural' | 'observance' }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block size-2.5 shrink-0',
        kind === 'official' && 'rounded-full bg-[#DC2626]',
        kind === 'cultural' && 'rounded-full border-2 border-[#EA580C]',
        kind === 'observance' && 'rotate-45 rounded-[2px] bg-[#7C3AED]',
      )}
    />
  );
}

function DayNumber({ date, today, holiday }: { date: string; today: string; holiday: boolean }) {
  return (
    <span
      className={cn(
        'flex size-7 items-center justify-center rounded-full text-label tabular-nums',
        date === today
          ? 'cy-today bg-accent font-bold text-accent-fg'
          : holiday
            ? 'font-bold text-danger'
            : 'text-text',
      )}
    >
      {Number(date.slice(8))}
    </span>
  );
}

export function MonthView({
  date,
  today,
  prefs,
  byDay,
  onOpen,
  onAdd,
  onDay,
  onMove,
  me,
}: ViewProps) {
  const days = calendyMonthDays(date, prefs.weekStart);
  const month = date.slice(0, 7);
  const box = React.useRef<HTMLDivElement>(null);
  const [fit, setFit] = React.useState(3);
  // As many entries per day as the cell has room for, so nothing is ever cut or overlaps.
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () =>
      setFit(Math.max(1, Math.floor((el.clientHeight / 6 - 38) / (prefs.look.compact ? 25 : 27))));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [prefs.look.compact]);
  return (
    <div className="flex h-full min-h-[520px] flex-col" data-testid="calendy-month">
      <div className="grid shrink-0 grid-cols-7 border-b border-border">
        {days.slice(0, 7).map((d) => (
          <div
            key={d}
            className={cn(
              'px-2 py-1.5 text-center text-overline uppercase',
              isWeekend(d, prefs) ? 'font-bold text-accent' : 'text-text-subtle',
            )}
          >
            {dayText(d, { weekday: 'short' })}
          </div>
        ))}
      </div>
      <div ref={box} className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6">
        {days.map((d) => {
          const items = byDay.get(d) ?? [];
          const other = !d.startsWith(month);
          const holiday = items.some((i) => i.special?.kind === 'official');
          const shown = items.length > fit ? items.slice(0, Math.max(1, fit - 1)) : items;
          const more = items.length - shown.length;
          return (
            <div
              key={d}
              onClick={() => onAdd(d)}
              data-date={d}
              {...(onMove ? dropOn((i) => onMove(i, d)) : {})}
              data-weekend={isWeekend(d, prefs) ? '' : undefined}
              className={cn(
                'cy-cell min-w-0 cursor-pointer overflow-hidden border-b border-r border-border p-1',
                isWeekend(d, prefs) && 'cy-weekend',
                other && 'opacity-45',
              )}
            >
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDay(d);
                  }}
                  aria-label={dayText(d, { dateStyle: 'full' })}
                  aria-current={d === today ? 'date' : undefined}
                  className="rounded-full focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <DayNumber date={d} today={today} holiday={holiday} />
                </button>
                <span className="flex items-center gap-1 pe-0.5">
                  {[...new Set(items.flatMap((i) => (i.special ? [i.special.kind] : [])))].map(
                    (k) => (
                      <KindMark key={k} kind={k} />
                    ),
                  )}
                </span>
              </div>
              {/* On a narrow screen the day shows dots; tapping it opens the day. */}
              <div
                className={cn(
                  'mt-0.5 hidden flex-col sm:flex',
                  prefs.look.compact ? 'gap-px' : 'gap-[3px]',
                )}
              >
                {shown.map((i) => (
                  <Chip key={i.key} i={i} onOpen={onOpen} movable={!!onMove && canMove(i, me)} />
                ))}
                {more > 0 ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDay(d);
                    }}
                    className="min-h-6 px-1.5 text-left text-[11px] font-medium leading-4 text-text-muted hover:text-text"
                  >
                    {more} more
                  </button>
                ) : null}
              </div>
              <div className="mt-1 flex flex-wrap gap-1 sm:hidden" aria-hidden>
                {items.slice(0, 4).map((i) => (
                  <span
                    key={i.key}
                    className="size-1.5 rounded-full"
                    style={{ background: i.color }}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const NORMAL_HOUR = 52;
const COMPACT_HOUR = 38;
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const hm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Day and week: hours down, days across, overlapping events side by side. */
export function TimelineView({
  days,
  today,
  prefs,
  byDay,
  onOpen,
  onAdd,
  onDay,
  onMove,
  me,
}: Omit<ViewProps, 'date'> & { days: string[] }) {
  const now = useNow();
  const HOUR_PX = prefs.look.compact ? COMPACT_HOUR : NORMAL_HOUR;
  const scroll = React.useRef<HTMLDivElement>(null);
  const here = zoneClock(now, calendarFormat.zone, '24');
  const nowMin = here.h24 * 60 + here.m;
  const key = days[0];
  React.useEffect(() => {
    // Open on the working day (or just before now), not at midnight.
    const at = days.includes(today) ? Math.max(0, nowMin - 90) : 7 * 60;
    scroll.current?.scrollTo({ top: (at / 60) * HOUR_PX });
    // Only when another day or week opens, never as the clock moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, days.length]);
  const cols = { gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` };
  return (
    <div
      ref={scroll}
      className="h-full overflow-auto"
      data-testid={days.length > 1 ? 'calendy-week' : 'calendy-day'}
    >
      <div className={days.length > 1 ? 'min-w-[720px]' : undefined}>
        <div
          className="sticky top-0 z-20 grid border-b border-border bg-surface shadow-sm"
          style={cols}
        >
          <span className="self-end pb-1 pe-2 text-right text-[10px] text-text-subtle">
            All day
          </span>
          {days.map((d) => {
            const all = (byDay.get(d) ?? []).filter((i) => i.allDay);
            return (
              <div
                key={d}
                {...(onMove ? dropOn((i) => onMove(i, d)) : {})}
                className={cn(
                  'cy-drop min-w-0 border-l border-border p-1',
                  isWeekend(d, prefs) && 'cy-weekend',
                )}
              >
                <button
                  type="button"
                  onClick={() => onDay(d)}
                  className="mb-1 flex w-full items-center justify-center gap-1.5 rounded-md hover:bg-surface-raised"
                >
                  <span
                    className={cn(
                      'text-overline uppercase',
                      isWeekend(d, prefs) ? 'font-bold text-text' : 'text-text-subtle',
                    )}
                  >
                    {dayText(d, { weekday: 'short' })}
                  </span>
                  <DayNumber
                    date={d}
                    today={today}
                    holiday={all.some((i) => i.special?.kind === 'official')}
                  />
                  <span className="sr-only">{dayText(d, { month: 'long', year: 'numeric' })}</span>
                </button>
                <div className="flex max-h-28 flex-col gap-[3px] overflow-y-auto">
                  {all.map((i) => (
                    <Chip key={i.key} i={i} onOpen={onOpen} movable={!!onMove && canMove(i, me)} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <div className="relative grid" style={{ ...cols, height: HOUR_PX * 24 }}>
          <div>
            {HOURS.map((h) => (
              <div key={h} className="relative" style={{ height: HOUR_PX }}>
                {h ? (
                  <span className="absolute -top-2 right-2 text-[10px] tabular-nums text-text-subtle">
                    {clockText(hm(h * 60)).replace(':00', '')}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
          {days.map((d) => (
            <div
              key={d}
              className={cn(
                'cy-drop relative min-w-0 cursor-pointer border-l border-border',
                isWeekend(d, prefs) && 'cy-weekend',
              )}
              style={{
                backgroundImage: `repeating-linear-gradient(to bottom, var(--sc-color-border) 0 1px, transparent 1px ${HOUR_PX}px)`,
              }}
              {...(onMove
                ? dropOn((i, e, grab) => {
                    const box = e.currentTarget.getBoundingClientRect();
                    const y = e.clientY - box.top - (i.allDay ? 0 : grab);
                    // To the nearest quarter of an hour.
                    const m = Math.round((y / HOUR_PX) * 4) * 15;
                    onMove(i, d, hm(Math.max(0, Math.min(1425, m))));
                  })
                : {})}
              onClick={(e) => {
                const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                onAdd(d, hm(Math.max(0, Math.min(47, Math.floor(y / (HOUR_PX / 2)))) * 30));
              }}
            >
              {calendySlots(byDay.get(d) ?? [], d, calendarFormat.zone).map((s) => {
                const { item: i } = s;
                const tall = s.bottom - s.top >= 45;
                return (
                  <button
                    key={i.key}
                    type="button"
                    {...dragFrom(i, !!onMove && canMove(i, me))}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen(i);
                    }}
                    title={itemLabel(i)}
                    data-testid={`calendy-${i.kind}`}
                    className={cn(
                      'absolute overflow-hidden rounded-lg border bg-surface text-left text-[11px] leading-4 text-text shadow-sm transition-shadow hover:z-10 hover:shadow-md',
                      i.asked && 'border-dashed',
                      (i.declined || i.cancelled || i.done) && 'line-through opacity-55',
                    )}
                    style={{
                      top: (s.top / 60) * HOUR_PX + 1,
                      height: ((s.bottom - s.top) / 60) * HOUR_PX - 2,
                      left: `calc(${(s.lane / s.lanes) * 100}% + 2px)`,
                      width: `calc(${100 / s.lanes}% - 4px)`,
                      borderColor: tint(i.color, 60),
                    }}
                  >
                    <span
                      className="flex h-full flex-col px-2 py-0.5"
                      style={{
                        background: tint(i.color, 20),
                        boxShadow: `inset 3px 0 0 ${i.color}`,
                      }}
                    >
                      <span className="truncate font-semibold">
                        {s.lanes > 2 ? null : <span aria-hidden>{i.emoji} </span>}
                        {i.title}
                      </span>
                      {tall ? (
                        <span className="truncate text-text-muted">
                          {clockText(i.time!)}
                          {placeOf(i) ? ` · ${placeOf(i)}` : ''}
                        </span>
                      ) : (
                        <span className="sr-only">{clockText(i.time!)}</span>
                      )}
                      <span className="sr-only">{itemState(i)}</span>
                    </span>
                  </button>
                );
              })}
              {d === today ? (
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 z-[5] h-0.5 bg-danger"
                  style={{ top: (nowMin / 60) * HOUR_PX }}
                >
                  <span className="absolute -left-1 -top-[3px] size-2 rounded-full bg-danger" />
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const away = (today: string, d: string) => {
  const n = daysBetweenYmd(today, d);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`;
};

/** What's coming, day by day. */
export function UpcomingView({
  from,
  days,
  today,
  byDay,
  onOpen,
  compact,
}: {
  from: string;
  days: number;
  today: string;
  byDay: Map<string, CalendyItem[]>;
  onOpen: (i: CalendyItem) => void;
  compact?: number;
}) {
  const now = useNow();
  let left = compact ?? Infinity;
  const groups: { d: string; items: CalendyItem[] }[] = [];
  for (let n = 0; n < days && left > 0; n++) {
    const d = addDaysYmd(from, n);
    const items = (byDay.get(d) ?? [])
      .filter((i) => i.date === d || d === from)
      .filter((i) => i.end > now && !i.declined && !i.done && !(compact && i.cancelled))
      .slice(0, left);
    left -= items.length;
    if (items.length) groups.push({ d, items });
  }
  if (!groups.length)
    return compact ? (
      <p className="py-3 text-label font-normal text-text-muted">Nothing coming up.</p>
    ) : (
      <StateView
        state="empty"
        title="Nothing coming up"
        description="New events, birthdays and special days in the next weeks show here."
      />
    );
  return (
    <div
      className={
        compact ? 'flex flex-col gap-3' : 'mx-auto flex max-w-3xl flex-col gap-5 p-4 sm:p-6'
      }
      data-testid="calendy-upcoming"
    >
      {groups.map(({ d, items }) => (
        <section key={d}>
          <h3 className="mb-1.5 flex items-baseline gap-2 text-label text-text">
            {compact
              ? away(today, d)
              : dayText(d, { weekday: 'long', day: 'numeric', month: 'long' })}
            <span className="text-meta font-normal text-text-subtle">
              {compact ? dayText(d, { day: 'numeric', month: 'short' }) : away(today, d)}
            </span>
          </h3>
          <ul className="flex flex-col gap-1.5">
            {items.map((i) => (
              <li key={i.key}>
                <button
                  type="button"
                  onClick={() => onOpen(i)}
                  data-testid={`calendy-${i.kind}`}
                  className="sc-row-in flex w-full items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2 text-left hover:bg-surface-raised"
                  style={{ boxShadow: `inset 4px 0 0 ${i.color}` }}
                >
                  <span aria-hidden className="text-xl">
                    {i.emoji}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label text-text">{i.title}</span>
                    <span className="flex items-center gap-1.5 text-meta text-text-muted">
                      {i.special ? (
                        <>
                          <KindMark kind={i.special.kind} />
                          {SPECIAL_DAY_KIND_LABELS[i.special.kind]}
                        </>
                      ) : (
                        <>
                          <span className="shrink-0">{i.time ? clockText(i.time) : 'All day'}</span>
                          {placeOf(i) ? (
                            <span className="flex min-w-0 items-center gap-1">
                              <MapPin className="size-3 shrink-0" />
                              <span className="truncate">{placeOf(i)}</span>
                            </span>
                          ) : null}
                          {i.event?.link || i.world?.link || i.meetingId ? (
                            <Video className="size-3" />
                          ) : null}
                          {i.event?.repeat || i.world?.repeat ? (
                            <Repeat className="size-3" />
                          ) : null}
                          {i.event?.reminders.length ? <BellRing className="size-3" /> : null}
                        </>
                      )}
                    </span>
                  </span>
                  {i.cancelled ? (
                    <span className="rounded-full bg-danger/10 px-2 py-0.5 text-meta text-danger">
                      Cancelled
                    </span>
                  ) : i.world?.mine.answer === 'going' ? (
                    <span className="rounded-full bg-success/10 px-2 py-0.5 text-meta text-success">
                      Going
                    </span>
                  ) : null}
                  {i.asked ? (
                    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-meta text-text">
                      Invitation
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
