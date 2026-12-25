'use client';
import * as React from 'react';
import { Reorder, useReducedMotion } from 'motion/react';
import { ArrowDown, ArrowUp, GripVertical, Pencil, Plus, RotateCcw, Search, X } from 'lucide-react';
import {
  CALENDY_MAX_CITIES,
  canonicalTimeZone,
  dayThere,
  isSummerTime,
  nextClockChange,
  searchTimeZones,
  timeZoneName,
  timeZoneOffset,
  zoneClock,
  zoneDifference,
  type CalendyPrefs,
} from '@sampledge/contracts';
import { Button, Input, StateView, cn } from '@sampledge/ui';
import { calendarFormat, dayText, hoursShown, useNow, type Calendy } from '@/lib/calendy';
import { AnalogFace } from './clock';

type City = CalendyPrefs['cities'][number];

/** The time in the cities a person follows, with a slider to look ahead (docs/global-calendar.md). */
export function WorldClock({ calendy }: { calendy: Calendy }) {
  const { prefs } = calendy;
  const real = useNow(1000);
  const [shift, setShift] = React.useState(0);
  const now = new Date(real.getTime() + shift * 60_000);
  const mine = calendarFormat.zone;
  const hours = hoursShown();
  const reduce = useReducedMotion();
  const [q, setQ] = React.useState('');
  const [adding, setAdding] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  // While dragging, the order lives here; it is saved once, when it is let go.
  const [order, setOrder] = React.useState<City[] | null>(null);
  const cities = order ?? prefs.cities;
  const save = (next: City[]) => void calendy.actions.prefs({ cities: next });
  const found = q.trim() ? searchTimeZones(q).slice(0, 8) : [];
  const full = prefs.cities.length >= CALENDY_MAX_CITIES;
  const home = zoneClock(now, mine, hours);
  const move = (i: number, by: number) => {
    const next = [...prefs.cities];
    const [c] = next.splice(i, 1);
    next.splice(i + by, 0, c!);
    save(next);
  };
  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6" data-testid="world-clock">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <section
          className="cy-hero ck-band flex flex-wrap items-center gap-4 rounded-2xl p-5 sm:gap-6"
          data-part={home.part}
        >
          <AnalogFace clock={home} numerals className="size-28 shrink-0 drop-shadow-xl" />
          <div className="min-w-0 flex-1">
            <p className="text-label text-white/90">{timeZoneName(mine)}, your time</p>
            <p className="font-display whitespace-nowrap text-[2.1rem] font-extrabold sm:text-[2.8rem] leading-tight tabular-nums">
              {home.hour}:{home.minute}
              <span className="text-[1.2rem] text-amber-200 sm:text-[1.6rem]">
                :{home.second}
              </span>{' '}
              <span className="text-title max-sm:text-label">{home.period}</span>
            </p>
            <p className="text-label">
              {dayText(home.date, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}{' '}
              · {timeZoneOffset(mine, now)}
            </p>
          </div>
          <div className="w-full max-w-sm">
            <label htmlFor="wc-shift" className="flex items-center justify-between text-label">
              <span>
                {shift
                  ? `${Math.abs(shift) >= 60 ? `${Math.abs(shift) / 60} h` : `${Math.abs(shift)} min`} ${shift > 0 ? 'from now' : 'ago'}`
                  : 'What time will it be?'}
              </span>
              {shift ? (
                <button
                  type="button"
                  onClick={() => setShift(0)}
                  className="flex items-center gap-1 text-meta underline"
                >
                  <RotateCcw className="size-3" /> Now
                </button>
              ) : null}
            </label>
            <input
              id="wc-shift"
              type="range"
              min={-1440}
              max={1440}
              step={30}
              value={shift}
              onChange={(e) => setShift(Number(e.target.value))}
              className="ck-range mt-2 w-full"
            />
            <p className="mt-1 text-meta text-white/85">
              Slide to find an hour that suits everyone.
            </p>
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-title font-semibold text-text">Your cities</h2>
          <span className="text-meta text-text-muted">
            {prefs.cities.length} of {CALENDY_MAX_CITIES}
          </span>
          <div className="ms-auto flex gap-2">
            {prefs.cities.length ? (
              <Button
                size="sm"
                variant={editing ? 'primary' : 'secondary'}
                aria-pressed={editing}
                onClick={() => setEditing(!editing)}
                data-testid="world-clock-edit"
              >
                <Pencil /> {editing ? 'Done' : 'Edit'}
              </Button>
            ) : null}
            <Button
              size="sm"
              disabled={full}
              onClick={() => setAdding(!adding)}
              data-testid="world-clock-add"
            >
              <Plus /> Add a city
            </Button>
          </div>
        </div>
        {adding ? (
          <div className="rounded-xl border border-border bg-surface p-3 shadow-sm">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
              <Input
                autoFocus
                aria-label="Find a city or country"
                placeholder="City, country or time zone"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="pl-9"
              />
            </div>
            {q.trim() && !found.length ? (
              <p className="px-1 pt-3 text-meta text-text-muted">
                Nothing found. Try the country, or a larger city nearby.
              </p>
            ) : null}
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
              {found.map((z) => {
                const t = zoneClock(now, z.id, hours);
                return (
                  <li key={z.id}>
                    <button
                      type="button"
                      onClick={() => {
                        save([...prefs.cities, { zone: z.id, name: z.city }]);
                        setQ('');
                        setAdding(false);
                      }}
                      className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-surface-raised"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-label text-text">{z.city}</span>
                        <span className="block truncate text-meta text-text-muted">
                          {z.country} · {timeZoneOffset(z.id, now)}
                        </span>
                      </span>
                      <span className="text-label tabular-nums text-text">
                        {t.hour}:{t.minute} {t.period}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        {editing ? (
          <Reorder.Group
            axis="y"
            values={cities}
            onReorder={setOrder}
            className="flex flex-col gap-2"
          >
            {cities.map((c, i) => (
              <Reorder.Item
                key={`${c.zone}|${c.name}`}
                value={c}
                onDragEnd={() => {
                  if (order) save(order);
                  setOrder(null);
                }}
                className="flex cursor-grab items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 active:cursor-grabbing"
              >
                <GripVertical className="size-4 shrink-0 text-text-subtle" aria-hidden />
                <Input
                  aria-label={`Name of ${c.name}`}
                  defaultValue={c.name}
                  maxLength={60}
                  onBlur={(e) => {
                    const name = e.target.value.trim();
                    if (name && name !== c.name)
                      save(prefs.cities.map((x) => (x === c ? { ...x, name } : x)));
                  }}
                  className="h-9 max-w-[220px]"
                />
                <span className="hidden min-w-0 flex-1 truncate text-meta text-text-muted sm:block">
                  {timeZoneName(canonicalTimeZone(c.zone))}
                </span>
                <span className="ms-auto flex">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={!i}
                    aria-label={`Move ${c.name} up`}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={i === cities.length - 1}
                    aria-label={`Move ${c.name} down`}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Remove ${c.name}`}
                    onClick={() => save(prefs.cities.filter((x) => x !== c))}
                  >
                    <X />
                  </Button>
                </span>
              </Reorder.Item>
            ))}
          </Reorder.Group>
        ) : cities.length ? (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {cities.map((c, i) => {
              const t = zoneClock(now, c.zone, hours);
              const other = dayThere(now, c.zone, mine);
              const change = nextClockChange(now, c.zone);
              return (
                <li
                  key={`${c.zone}${i}`}
                  className={cn('cy-hero ck-city sc-row-in rounded-2xl p-4', reduce && 'ck-still')}
                  data-part={t.part}
                  data-testid="world-city"
                >
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-title font-bold">{c.name}</p>
                      <p className="truncate text-meta text-white/85">
                        {zoneDifference(now, c.zone, mine)}
                      </p>
                    </div>
                    <AnalogFace clock={t} className="size-14 shrink-0" />
                  </div>
                  <p className="mt-2 font-display text-[2rem] font-extrabold leading-none tabular-nums">
                    {t.hour}:{t.minute}
                    <span className="text-title text-amber-200">:{t.second}</span>{' '}
                    <span className="text-label">{t.period}</span>
                  </p>
                  <p className="mt-2 text-meta text-white/90">
                    {other ? `${other}, ` : ''}
                    {dayText(t.date, { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
                    {timeZoneOffset(c.zone, now)}
                  </p>
                  {change ? (
                    <p className="mt-2 rounded-md bg-black/25 px-2 py-1 text-[11px]">
                      Clocks go {change.minutes > 0 ? 'forward' : 'back'} on{' '}
                      {dayText(zoneClock(change.at, c.zone, '24').date, {
                        day: 'numeric',
                        month: 'long',
                      })}
                    </p>
                  ) : isSummerTime(now, c.zone) ? (
                    <p className="mt-2 text-[11px] text-white/80">Summer time</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <StateView
            state="empty"
            title="No cities yet"
            description="Add the places your family, friends or clients live in."
          />
        )}
      </div>
    </div>
  );
}
