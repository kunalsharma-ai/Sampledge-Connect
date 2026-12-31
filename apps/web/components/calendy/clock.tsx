'use client';
import * as React from 'react';
import './calendy.css';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CALENDY_LOOKS,
  CLOCK_STYLES,
  zoneClock,
  dayThere,
  isSummerTime,
  timeZoneName,
  timeZoneOffset,
  timeZoneOption,
  type CalendyItem,
  type CalendyPrefs,
  type ZoneClock,
  type ClockStyle,
} from '@sampledge/contracts';
import { ChevronDown, ChevronUp, Globe2, MapPin, Palette } from 'lucide-react';
import { cn } from '@sampledge/ui';
import { calendarFormat, dayText, hoursShown, timeText, useNow } from '@/lib/calendy';

/** Hands and rings: where each points, 0–360. */
const angles = (c: ZoneClock) => ({
  hour: ((c.h24 % 12) + c.m / 60) * 30,
  minute: (c.m + c.s / 60) * 6,
  second: c.s * 6,
});

/** Never turns back at 59 → 0: keeps counting up. */
function useForward(deg: number): number {
  const ref = React.useRef(deg);
  const last = ref.current % 360;
  const step = (((deg - last) % 360) + 360) % 360;
  // A jump (another zone, a tab that slept) goes straight there.
  ref.current += step;
  return ref.current;
}

/** One digit that slides up when it changes. */
function Roll({ children }: { children: string }) {
  const reduce = useReducedMotion();
  return (
    <span className="relative inline-flex overflow-hidden tabular-nums" style={{ height: '1em' }}>
      <span className="invisible">0</span>
      <AnimatePresence initial={false}>
        <motion.span
          key={children}
          className="absolute inset-0 text-center"
          initial={reduce ? false : { y: '70%', opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={reduce ? { opacity: 0 } : { y: '-70%', opacity: 0 }}
          transition={{ duration: 0.26, ease: [0.2, 0, 0, 1] }}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
const Digits = ({ value }: { value: string }) => (
  <>
    {[...value].map((d, i) => (
      <Roll key={value.length - i}>{d}</Roll>
    ))}
  </>
);

function FlipCard({ value, label }: { value: string; label: string }) {
  const [prev, setPrev] = React.useState(value);
  React.useEffect(() => {
    if (prev === value) return;
    const t = setTimeout(() => setPrev(value), 520);
    return () => clearTimeout(t);
  }, [prev, value]);
  return (
    <span className="flex flex-col items-center gap-1.5">
      <span className="ck-flip" key={value}>
        <span className="ck-half ck-top">
          <span>{value}</span>
        </span>
        <span className="ck-half ck-bottom">
          <span>{prev}</span>
        </span>
        {prev !== value ? (
          <>
            <span className="ck-half ck-top ck-fall">
              <span>{prev}</span>
            </span>
            <span className="ck-half ck-bottom ck-rise">
              <span>{value}</span>
            </span>
          </>
        ) : null}
      </span>
      <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/75">
        {label}
      </span>
    </span>
  );
}

function Ring({
  r,
  part,
  color,
  width,
}: {
  r: number;
  part: number;
  color: string;
  width: number;
}) {
  const len = 2 * Math.PI * r;
  return (
    <>
      <circle
        cx="100"
        cy="100"
        r={r}
        fill="none"
        stroke="rgb(255 255 255 / 0.16)"
        strokeWidth={width}
      />
      <circle
        cx="100"
        cy="100"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray={len}
        strokeDashoffset={len * (1 - part)}
        transform="rotate(-90 100 100)"
        className="ck-ring"
      />
    </>
  );
}

/** The hands of an analog clock, any size. */
export function AnalogFace({
  clock,
  className,
  numerals = false,
}: {
  clock: ZoneClock;
  className?: string;
  numerals?: boolean;
}) {
  const a = angles(clock);
  const hour = useForward(a.hour);
  const minute = useForward(a.minute);
  const second = useForward(a.second);
  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden>
      <circle
        cx="100"
        cy="100"
        r="96"
        fill="rgb(255 255 255 / 0.10)"
        stroke="rgb(255 255 255 / 0.55)"
        strokeWidth="3"
      />
      {Array.from({ length: 60 }, (_, i) =>
        i % 5 && !numerals ? null : (
          <line
            key={i}
            x1="100"
            y1={i % 5 ? 11 : 10}
            x2="100"
            y2={i % 5 ? 15 : i % 15 ? 20 : 25}
            stroke={i % 5 ? 'rgb(255 255 255 / 0.45)' : '#fff'}
            strokeWidth={i % 5 ? 1.5 : 3.5}
            strokeLinecap="round"
            transform={`rotate(${i * 6} 100 100)`}
          />
        ),
      )}
      {numerals
        ? [12, 3, 6, 9].map((n) => (
            <text
              key={n}
              x={100 + Math.sin((n * Math.PI) / 6) * 62}
              y={107 - Math.cos((n * Math.PI) / 6) * 62}
              textAnchor="middle"
              fontSize="21"
              fontWeight="500"
              fill="#fff"
            >
              {n}
            </text>
          ))
        : null}
      <g className="ck-hand" style={{ transform: `rotate(${hour}deg)` }}>
        <line
          x1="100"
          y1="112"
          x2="100"
          y2="56"
          stroke="#fff"
          strokeWidth="8"
          strokeLinecap="round"
        />
      </g>
      <g className="ck-hand" style={{ transform: `rotate(${minute}deg)` }}>
        <line
          x1="100"
          y1="116"
          x2="100"
          y2="30"
          stroke="#fff"
          strokeWidth="5"
          strokeLinecap="round"
        />
      </g>
      <g className="ck-hand" style={{ transform: `rotate(${second}deg)` }}>
        <line
          x1="100"
          y1="122"
          x2="100"
          y2="22"
          stroke="#FCD34D"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </g>
      <circle cx="100" cy="100" r="6" fill="#FCD34D" />
      <circle cx="100" cy="100" r="2.4" fill="#111827" />
    </svg>
  );
}

const Period = ({ value }: { value: string | null }) =>
  value ? (
    <span className="rounded-md bg-white/20 px-1.5 py-0.5 text-[13px] font-bold leading-none tracking-wide">
      {value}
    </span>
  ) : null;

/** The time in one of six styles. Every one shows hours, minutes and seconds. */
export function ClockFace({ clock: c, look }: { clock: ZoneClock; look: ClockStyle }) {
  if (look === 'analog')
    return (
      <div className="flex items-center gap-4">
        <AnalogFace clock={c} numerals className="size-[148px] shrink-0 drop-shadow-xl" />
        <p className="font-display text-[1.7rem] font-extrabold leading-tight tabular-nums">
          {c.hour}:{c.minute}
          <span className="block text-title font-semibold opacity-90">
            {c.second} <span className="text-label">sec</span> {c.period}
          </span>
        </p>
      </div>
    );
  if (look === 'rings')
    return (
      <div className="relative size-[158px] shrink-0">
        <svg viewBox="0 0 200 200" className="size-full" aria-hidden>
          <Ring r={92} width={11} part={((c.h24 % 12) + c.m / 60) / 12} color="#FCD34D" />
          <Ring r={76} width={11} part={(c.m + c.s / 60) / 60} color="#6EE7B7" />
          <Ring r={60} width={11} part={c.s / 60} color="#F9A8D4" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center font-display leading-none">
          <span className="text-[1.45rem] font-extrabold tabular-nums">
            {c.hour}:{c.minute}
          </span>
          <span className="mt-1 text-meta font-semibold tabular-nums opacity-90">
            {c.second} {c.period}
          </span>
        </div>
      </div>
    );
  if (look === 'flip')
    return (
      <div className="flex items-start gap-2 font-display">
        <FlipCard value={c.hour.padStart(2, '0')} label="Hours" />
        <FlipCard value={c.minute} label="Minutes" />
        <FlipCard value={c.second} label="Seconds" />
        <Period value={c.period} />
      </div>
    );
  if (look === 'glass')
    return (
      <div className="flex items-end gap-2.5 font-display">
        {(
          [
            ['Hours', c.hour.padStart(2, '0')],
            ['Minutes', c.minute],
            ['Seconds', c.second],
          ] as const
        ).map(([label, v], i) => (
          <span key={label} className={cn('ck-glass', i === 2 && 'ck-glass-gold')}>
            <span className="text-[2.7rem] font-extrabold leading-none">
              <Digits value={v} />
            </span>
            <span className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/80">
              {label}
            </span>
          </span>
        ))}
        <Period value={c.period} />
      </div>
    );
  if (look === 'minimal')
    return (
      <div>
        <p className="flex items-baseline gap-2 font-display text-[4.4rem] font-light leading-none tracking-tight tabular-nums">
          {c.hour}:{c.minute}
          {c.period ? <span className="text-title font-medium">{c.period}</span> : null}
        </p>
        <span className="mt-4 flex items-center gap-2">
          <span className="block h-[3px] w-56 max-w-full overflow-hidden rounded-full bg-white/25">
            <span
              className="ck-line block h-full rounded-full bg-white"
              style={{ transform: `scaleX(${c.s / 59})` }}
            />
          </span>
          <span className="text-label tabular-nums">{c.second}</span>
        </span>
      </div>
    );
  return (
    <p className="flex items-end font-display font-extrabold leading-none">
      <span className="text-[4.1rem]">
        <Digits value={c.hour} />
      </span>
      <span className="ck-colon px-0.5 text-[3.6rem]">:</span>
      <span className="text-[4.1rem]">
        <Digits value={c.minute} />
      </span>
      <span className="mb-1 ms-2.5 flex flex-col items-start gap-1.5">
        <Period value={c.period} />
        <span className="text-[1.75rem] text-amber-200">
          <Digits value={c.second} />
        </span>
      </span>
    </p>
  );
}

/** The colours of the band: the sky at that hour, or the look the person picked. */
export function skyStyle(theme: CalendyPrefs['look']['theme']): React.CSSProperties | undefined {
  const c = CALENDY_LOOKS.find((l) => l.id === theme)?.colors;
  return c
    ? ({ '--cy-a': c[0], '--cy-b': c[1], '--cy-c': c[2] } as React.CSSProperties)
    : undefined;
}

/** Sun by day, moon by night, where it stands at this hour. */
function Sky({ clock }: { clock: ZoneClock }) {
  // 6:00 to 18:00 the sun crosses the open right side of the band; the moon the other half.
  const t = ((clock.progress * 24 - 6 + 24) % 12) / 12;
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <span className="ck-aurora ck-aurora-1" />
      <span className="ck-aurora ck-aurora-2" />
      <span
        className="cy-orb ck-orb"
        style={{ left: `${70 + t * 18}%`, top: `${64 - Math.sin(t * Math.PI) * 54}%` }}
      />
      {[6, 14, 23, 31, 44, 52, 63, 71, 82, 90, 96, 38].map((x, i) => (
        <span
          key={x}
          className="cy-star"
          style={{ left: `${x}%`, top: `${8 + ((i * 37) % 76)}%`, animationDelay: `${i * 0.45}s` }}
        />
      ))}
    </span>
  );
}

const two = (n: number) => String(n).padStart(2, '0');

/** Time left until something, ticking. */
export function TimeLeft({ to, now, className }: { to: Date; now: Date; className?: string }) {
  const left = Math.max(0, Math.floor((to.getTime() - now.getTime()) / 1000));
  const d = Math.floor(left / 86_400);
  const cells = [
    ...(d ? [[d, d === 1 ? 'day' : 'days'] as const] : []),
    [Math.floor(left / 3600) % 24, 'hrs'] as const,
    [Math.floor(left / 60) % 60, 'min'] as const,
    ...(d > 99 ? [] : [[left % 60, 'sec'] as const]),
  ];
  return (
    <span className={cn('flex gap-1.5', className)} role="timer" aria-label={`${d} days left`}>
      {cells.map(([n, label], i) => (
        <span
          key={label}
          className="flex min-w-[42px] flex-col items-center rounded-lg bg-black/25 px-1.5 py-1"
        >
          <span className="font-display text-title font-extrabold leading-tight tabular-nums">
            {i ? two(n) : n}
          </span>
          <span className="text-[9px] font-semibold uppercase tracking-wider text-white/80">
            {label}
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * The top of My Calendar: the time to the second, the day, where that is, what is next and the
 * time in other cities. It redraws once a second and moves only with transforms.
 */
export function ClockDashboard({
  prefs,
  next,
  specials,
  collapsed,
  onCollapse,
  onStyle,
  onOpen,
  onCities,
}: {
  prefs: CalendyPrefs;
  /** The next thing on the calendar. */
  next: CalendyItem | null;
  specials: CalendyItem[];
  collapsed: boolean;
  onCollapse: (on: boolean) => void;
  onStyle: (s: ClockStyle) => void;
  onOpen: (i: CalendyItem) => void;
  onCities: () => void;
}) {
  const now = useNow(1000);
  const zone = prefs.clock.zone ?? calendarFormat.zone;
  const hours = hoursShown();
  const c = zoneClock(now, zone, hours);
  const place = timeZoneOption(zone);
  const say = `${c.hour}:${c.minute} ${c.period ?? ''}, ${dayText(c.date, { dateStyle: 'full' })}, ${timeZoneName(zone)}`;
  const cities = prefs.cities.slice(0, 5);
  const on = next && next.start <= now;
  if (collapsed)
    return (
      <section
        className="cy-hero flex shrink-0 items-center gap-3 px-4 py-2 sm:px-6"
        data-part={c.part}
        style={skyStyle(prefs.look.theme)}
        aria-label={say}
        data-testid="calendy-clock"
      >
        <span className="font-display text-title font-extrabold tabular-nums">
          {c.hour}:{c.minute}
          <span className="text-amber-200">:{c.second}</span> {c.period}
        </span>
        <span className="min-w-0 truncate text-label">
          {dayText(c.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        </span>
        <span className="hidden text-meta text-white/85 sm:inline">{place.city}</span>
        <button
          type="button"
          onClick={() => onCollapse(false)}
          aria-label="Show the clock"
          className="ms-auto rounded-full bg-white/15 p-1.5 hover:bg-white/25"
        >
          <ChevronDown className="size-4" />
        </button>
      </section>
    );
  return (
    <section
      className="cy-hero ck-band shrink-0"
      data-part={c.part}
      style={skyStyle(prefs.look.theme)}
      aria-label={say}
      data-testid="calendy-clock"
    >
      <Sky clock={c} />
      <div className="relative flex flex-wrap items-center gap-x-9 gap-y-4 px-4 pb-3 pt-4 sm:px-6">
        <div aria-hidden className="flex min-h-[112px] items-center" data-testid="clock-face">
          <ClockFace clock={c} look={prefs.clock.style} />
        </div>
        <div className="min-w-[200px]">
          <p className="font-display text-h2 font-extrabold leading-tight">
            {dayText(c.date, { weekday: 'long' })}
          </p>
          <p className="text-title font-semibold" data-testid="clock-date">
            {dayText(c.date, { day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-white/90">
            <MapPin className="size-3.5" />
            {timeZoneName(zone)} · {timeZoneOffset(zone, now)}
            {isSummerTime(now, zone) ? ' · Summer time' : ''}
          </p>
          <p className="mt-1 text-meta text-white/80">Day {c.dayOfYear} of the year</p>
        </div>
        {next || specials.length ? (
          <div className="ck-next min-w-[250px] max-w-[380px] flex-1">
            {next ? (
              <>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/85">
                  {on ? 'Happening now' : 'Next on your calendar'}
                </p>
                <button
                  type="button"
                  onClick={() => onOpen(next)}
                  className="mt-0.5 flex w-full items-center gap-2 text-left text-label font-semibold hover:underline"
                  data-testid="clock-next"
                >
                  <span aria-hidden>{next.emoji}</span>
                  <span className="min-w-0 truncate">{next.title}</span>
                  {next.time ? (
                    <span className="ms-auto shrink-0 text-meta font-medium">
                      {timeText(next.start)}
                    </span>
                  ) : null}
                </button>
                <TimeLeft to={on ? next.end : next.start} now={now} className="mt-2" />
                {on ? <p className="mt-1 text-meta text-white/85">until it ends</p> : null}
              </>
            ) : null}
            {specials.slice(0, next ? 1 : 3).map((i) => (
              <button
                key={i.key}
                type="button"
                onClick={() => onOpen(i)}
                className="mt-2 flex w-full items-center gap-2 rounded-lg bg-black/20 px-2.5 py-1.5 text-left text-meta font-medium hover:bg-black/30"
              >
                <span aria-hidden className="cy-special-emoji">
                  {i.emoji}
                </span>
                <span className="min-w-0 truncate">Today: {i.title}</span>
              </button>
            ))}
          </div>
        ) : null}
        <div className="absolute right-3 top-3 flex items-center gap-1">
          <label
            className="relative flex cursor-pointer items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1.5 text-meta font-medium hover:bg-white/25"
            title="Clock style"
          >
            <Palette className="size-3.5" />
            {CLOCK_STYLES.find((s) => s.id === prefs.clock.style)!.label}
            <select
              aria-label="Clock style"
              data-testid="clock-style"
              value={prefs.clock.style}
              onChange={(e) => onStyle(e.target.value as ClockStyle)}
              className="absolute inset-0 cursor-pointer text-text opacity-0"
            >
              {CLOCK_STYLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => onCollapse(true)}
            aria-label="Make the clock small"
            className="rounded-full bg-white/15 p-2 hover:bg-white/25"
          >
            <ChevronUp className="size-3.5" />
          </button>
        </div>
      </div>
      {cities.length ? (
        <div className="scroll-fade-x relative flex gap-2 overflow-x-auto px-4 pb-3 sm:px-6">
          {cities.map((city, i) => {
            const t = zoneClock(now, city.zone, hours);
            const other = dayThere(now, city.zone, zone);
            return (
              <button
                key={`${city.zone}${i}`}
                type="button"
                onClick={onCities}
                className="flex shrink-0 items-center gap-2 rounded-full bg-black/20 py-1 pe-3.5 ps-1.5 text-meta hover:bg-black/30"
              >
                <span
                  aria-hidden
                  className="flex size-6 items-center justify-center rounded-full bg-white/15 text-[13px]"
                >
                  {t.part === 'night' ? '🌙' : t.part === 'evening' ? '🌇' : '☀️'}
                </span>
                <span className="font-medium">{city.name}</span>
                <span className="font-bold tabular-nums">
                  {t.hour}:{t.minute} {t.period}
                </span>
                {other ? <span className="text-[10px] text-white/85">{other}</span> : null}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onCities}
            className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/40 px-3 py-1 text-meta font-medium hover:bg-white/15"
          >
            <Globe2 className="size-3.5" /> World clock
          </button>
        </div>
      ) : null}
    </section>
  );
}
