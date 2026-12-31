'use client';
import * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addDays,
  dayName,
  wallClock,
  type BookingSlot,
  type BookingSlots,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { pageError } from '@/components/shop/shop-parts';

/** Weeks looked at by one press of "Find the next free time". */
const LOOK_AHEAD = 8;

/**
 * Free times, a week at a time. The server works them out; this only shows them. All times are of
 * the business, and a visitor in another time zone reads their own next to it.
 */
export function SlotPicker({
  load,
  firstDay,
  lastDay,
  value,
  showLeft,
  onPick,
}: {
  /** Must stay the same function while the question is the same. */
  load: (from: string, days: number) => Promise<BookingSlots>;
  firstDay: string;
  lastDay: string;
  value: string | null;
  showLeft?: boolean;
  onPick: (at: string | null) => void;
}) {
  const [from, setFrom] = React.useState(firstDay);
  const [week, setWeek] = React.useState<BookingSlots | null>(null);
  const [day, setDay] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [looking, setLooking] = React.useState(false);
  const [nothing, setNothing] = React.useState(false);
  const asked = React.useRef(0);
  const show = React.useCallback((w: BookingSlots) => {
    setWeek(w);
    setDay((d) =>
      w.days.some((x) => x.date === d && x.slots.length)
        ? d
        : (w.days.find((x) => x.slots.length)?.date ?? null),
    );
  }, []);
  const get = React.useCallback(() => {
    const n = ++asked.current;
    setError(null);
    load(from, 7).then(
      (w) => n === asked.current && show(w),
      (e) => n === asked.current && setError(pageError(e)),
    );
  }, [load, from, show]);
  React.useEffect(() => {
    setWeek(null);
    setNothing(false);
    get();
  }, [get]);

  const go = (days: number) => {
    onPick(null);
    const next = addDays(from, days);
    setFrom(next < firstDay ? firstDay : next);
  };
  const find = async () => {
    setLooking(true);
    setNothing(false);
    try {
      let start = addDays(from, 7);
      for (let i = 0; i < LOOK_AHEAD && start <= lastDay; i++, start = addDays(start, 14)) {
        const hit = (await load(start, 14)).days.find((d) => d.slots.length);
        if (hit) return setFrom(hit.date);
      }
      setNothing(true);
    } catch (e) {
      setError(pageError(e));
    } finally {
      setLooking(false);
    }
  };

  const mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const slots = week?.days.find((d) => d.date === day)?.slots ?? [];
  const tz = week?.timeZone ?? mine;
  const other =
    !!week &&
    slots.some((s) => {
      const a = wallClock(s.at, tz);
      const b = wallClock(s.at, mine);
      return a.time !== b.time || a.date !== b.date;
    });
  const parts: [string, BookingSlot[]][] = [
    ['Morning', slots.filter((s) => wallClock(s.at, tz).time < '12:00')],
    ['Afternoon', slots.filter((s) => { const t = wallClock(s.at, tz).time; return t >= '12:00' && t < '17:00'; })], // prettier-ignore
    ['Evening', slots.filter((s) => wallClock(s.at, tz).time >= '17:00')],
  ];
  return (
    <div className="space-y-4" data-testid="slot-picker">
      <div className="flex items-center gap-1">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label="Earlier"
          disabled={from <= firstDay}
          onClick={() => go(-7)}
        >
          <ChevronLeft />
        </Button>
        <p className="flex-1 text-center text-label font-semibold text-text" aria-live="polite">
          {dayName(from, { day: 'numeric', month: 'short' })} to{' '}
          {dayName(addDays(from, 6), { day: 'numeric', month: 'short', year: 'numeric' })}
        </p>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label="Later"
          disabled={addDays(from, 7) > lastDay}
          onClick={() => go(7)}
        >
          <ChevronRight />
        </Button>
      </div>
      {error ? (
        <StateView
          state="error"
          title="The free times could not be loaded"
          description={error}
          action={
            <Button type="button" size="sm" onClick={get}>
              Try again
            </Button>
          }
        />
      ) : !week ? (
        <StateView state="loading" />
      ) : (
        <>
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5" role="group" aria-label="Day">
            {week.days.map((d) => (
              <button
                key={d.date}
                type="button"
                disabled={!d.slots.length}
                aria-pressed={d.date === day}
                aria-label={`${dayName(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}${d.slots.length ? '' : ', nothing free'}`}
                onClick={() => {
                  setDay(d.date);
                  onPick(null);
                }}
                className={cn(
                  'flex flex-col items-center rounded-xl border py-2',
                  d.date === day
                    ? 'border-[var(--shop,var(--color-accent))] bg-[var(--shop,var(--color-accent))] text-[var(--shop-on,white)]'
                    : d.slots.length
                      ? 'border-border bg-surface text-text hover:bg-surface-raised'
                      : 'border-transparent text-text-subtle opacity-60',
                )}
              >
                <span className="text-meta">{dayName(d.date, { weekday: 'short' })}</span>
                <span className="text-label font-semibold">
                  {dayName(d.date, { day: 'numeric' })}
                </span>
              </button>
            ))}
          </div>
          {slots.length ? (
            <div className="space-y-3">
              {parts.map(([label, list]) =>
                list.length ? (
                  <div key={label}>
                    <p className="mb-1.5 text-meta text-text-muted">{label}</p>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {list.map((s) => (
                        <button
                          key={s.at}
                          type="button"
                          data-testid="slot"
                          aria-pressed={s.at === value}
                          onClick={() => onPick(s.at)}
                          className={cn(
                            'rounded-xl border px-1 py-2 text-label font-semibold',
                            s.at === value
                              ? 'border-[var(--shop,var(--color-accent))] bg-[var(--shop,var(--color-accent))] text-[var(--shop-on,white)]'
                              : 'border-border bg-surface text-text hover:bg-surface-raised',
                          )}
                        >
                          {wallClock(s.at, tz).time}
                          {other ? (
                            <span className="block text-[11px] font-normal opacity-80">
                              {new Date(s.at).toLocaleString('en-GB', {
                                weekday: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}{' '}
                              for you
                            </span>
                          ) : null}
                          {showLeft ? (
                            <span className="block text-[11px] font-normal opacity-80">
                              {s.left} left
                            </span>
                          ) : null}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null,
              )}
              <p className="text-meta text-text-subtle">
                Times are in {tz.replaceAll('_', ' ')}
                {other ? `, with yours (${mine.replaceAll('_', ' ')}) below` : ''}.
              </p>
            </div>
          ) : (
            <div className="space-y-3 py-4 text-center">
              <p className="text-label text-text-muted">
                {nothing
                  ? 'Nothing is free in the next weeks either.'
                  : 'Nothing is free in this week.'}
              </p>
              {!nothing && addDays(from, 7) <= lastDay ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={looking}
                  onClick={() => void find()}
                >
                  {looking ? 'Looking…' : 'Find the next free time'}
                </Button>
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  );
}
