'use client';
import * as React from 'react';
import { Bookmark, Building2, Globe2, Lock, MapPin, Users, UsersRound } from 'lucide-react';
import {
  countryFlag,
  countryName,
  eventCountdown,
  eventCover,
  nextWorldOccurrence,
  worldAudience,
  worldCategory,
  type CalendySchedule,
  type WorldAudience,
  type WorldEvent,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { calendarFormat, dayText, timeText, useNow } from '@/lib/calendy';
import { avatarUrl } from '../workspace/helpers';

/** Shared events drawn: banner, countdown and card (docs/global-calendar.md). */

type Motif = ReturnType<typeof eventCover>['motif'];
function MotifArt({ motif }: { motif: Motif }) {
  const f = 'rgb(255 255 255 / 0.5)';
  return (
    <svg
      viewBox="0 0 400 200"
      preserveAspectRatio="xMidYMid slice"
      className="ev-motif"
      aria-hidden
    >
      {motif === 'waves'
        ? [0, 1, 2, 3].map((i) => (
            <path
              key={i}
              d={`M-20 ${90 + i * 28} C 70 ${40 + i * 28}, 150 ${150 + i * 28}, 230 ${95 + i * 28} S 370 ${50 + i * 28}, 430 ${110 + i * 28}`}
              fill="none"
              stroke={f}
              strokeWidth={14 - i * 3}
              strokeOpacity={0.6 - i * 0.1}
            />
          ))
        : motif === 'stars'
          ? Array.from({ length: 34 }, (_, i) => (
              <circle
                key={i}
                cx={(i * 73) % 400}
                cy={(i * 47) % 200}
                r={i % 7 ? 1.2 + (i % 3) : 4.5}
                fill="#fff"
                fillOpacity={0.4 + (i % 5) * 0.12}
              />
            ))
          : motif === 'petals'
            ? Array.from({ length: 12 }, (_, i) => (
                <ellipse
                  key={i}
                  cx="315"
                  cy="58"
                  rx="17"
                  ry="62"
                  fill={f}
                  fillOpacity="0.45"
                  transform={`rotate(${i * 30} 315 100) translate(0 -14)`}
                />
              ))
            : motif === 'confetti'
              ? Array.from({ length: 40 }, (_, i) => (
                  <rect
                    key={i}
                    x={(i * 61) % 400}
                    y={(i * 37) % 200}
                    width={i % 2 ? 11 : 6}
                    height={i % 2 ? 5 : 12}
                    rx="2"
                    fill={['#FDE68A', '#A7F3D0', '#FBCFE8', '#fff'][i % 4]}
                    transform={`rotate(${(i * 53) % 180} ${(i * 61) % 400} ${(i * 37) % 200})`}
                  />
                ))
              : [30, 62, 96, 132, 170].map((r) => (
                  <circle
                    key={r}
                    cx="330"
                    cy="40"
                    r={r}
                    fill="none"
                    stroke="#fff"
                    strokeOpacity={0.6 - r / 420}
                    strokeWidth="7"
                  />
                ))}
    </svg>
  );
}

export const coverStyle = (cover: string) => {
  const c = eventCover(cover).colors;
  return { '--ev-a': c[0], '--ev-b': c[1], '--ev-c': c[2] } as React.CSSProperties;
};

export function Cover({
  cover,
  coverUrl,
  className,
  children,
}: {
  cover: string;
  coverUrl: string | null;
  className?: string;
  children?: React.ReactNode;
}) {
  const [bad, setBad] = React.useState(false);
  const src =
    !bad && coverUrl ? (coverUrl.startsWith('data:') ? coverUrl : avatarUrl(coverUrl)) : null;
  return (
    <div className={cn('ev-cover', className)} style={coverStyle(cover)}>
      {src ? (
        <img src={src} alt="" loading="lazy" onError={() => setBad(true)} />
      ) : (
        <MotifArt motif={eventCover(cover).motif} />
      )}
      <span className="ev-shade" aria-hidden />
      <div className="relative h-full">{children}</div>
    </div>
  );
}

const AUDIENCE_ICON: Record<WorldAudience, typeof Globe2> = {
  public: Globe2,
  organization: Building2,
  departments: UsersRound,
  groups: Users,
  people: Lock,
};
export function AudienceMark({ e, className }: { e: WorldEvent; className?: string }) {
  const Icon = AUDIENCE_ICON[e.audience.kind];
  const names = e.audience.names;
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1', className)}>
      <Icon className="size-3 shrink-0" aria-hidden />
      <span className="truncate">
        {names.length ? names.join(', ') : worldAudience(e.audience.kind).short}
      </span>
    </span>
  );
}

type Timed = CalendySchedule & { nextDate: string | null };
/** The day and time it is on next (or was), as the reader reads them. */
export function whenText(e: Timed, long = false): string {
  const next = nextWorldOccurrence(e, new Date());
  const opts = long
    ? ({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } as const)
    : ({ weekday: 'short', day: 'numeric', month: 'short' } as const);
  if (e.allDay) {
    const from = next?.date ?? e.date;
    if (e.days < 2) return dayText(from, opts);
    const last = new Date(Date.parse(`${from}T00:00:00Z`) + (e.days - 1) * 86_400_000);
    return `${dayText(from, opts)} to ${dayText(last.toISOString().slice(0, 10), opts)}`;
  }
  const start = next?.start ?? firstStart(e);
  const date = start.toLocaleDateString('en-CA', { timeZone: calendarFormat.zone });
  return `${dayText(date, opts)}, ${timeText(start)}`;
}
const firstStart = (e: Timed) =>
  nextWorldOccurrence({ ...e, repeat: null }, new Date(0))?.start ??
  new Date(`${e.date}T00:00:00Z`);

/** "Live now", "In 3 days", "In 02:14:09": says it in the fewest words that are still exact. */
export function CountdownPill({
  e,
  className,
}: {
  e: Timed & { status?: string };
  className?: string;
}) {
  const soon = eventCountdown(e, new Date(), calendarFormat.zone);
  const now = useNow(soon.state === 'before' && !soon.days ? 1000 : 60_000);
  const c = eventCountdown(e, now, calendarFormat.zone);
  const two = (n: number) => String(n).padStart(2, '0');
  const base =
    'inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold leading-none';
  if (e.status === 'cancelled')
    return <span className={cn(base, 'bg-danger text-white', className)}>Cancelled</span>;
  if (c.state === 'over')
    return <span className={cn(base, 'bg-black/45 text-white', className)}>Over</span>;
  if (c.state === 'live')
    return <span className={cn(base, 'ev-live bg-black/55 text-white', className)}>On now</span>;
  return (
    <span className={cn(base, 'bg-white/90 tabular-nums text-slate-900', className)}>
      {c.days > 1
        ? `In ${c.days} days`
        : c.days === 1
          ? `In 1 day ${c.hours} h`
          : `In ${two(c.hours)}:${two(c.minutes)}:${two(c.seconds)}`}
    </span>
  );
}

export function Flags({ codes, max = 3 }: { codes: string[]; max?: number }) {
  if (!codes.length) return <span title="Worldwide">🌍</span>;
  return (
    <span title={codes.map(countryName).join(', ')}>
      {codes.slice(0, max).map(countryFlag).join(' ')}
      {codes.length > max ? ` +${codes.length - max}` : ''}
    </span>
  );
}

/** A shared event as a card. */
export function EventCard({
  e,
  onOpen,
  onSave,
  wide = false,
  className,
}: {
  e: WorldEvent;
  onOpen: (e: WorldEvent) => void;
  onSave?: (e: WorldEvent) => void;
  wide?: boolean;
  className?: string;
}) {
  const cat = worldCategory(e.category);
  const going = e.counts.going + e.counts.interested;
  return (
    <article
      className={cn(
        'ev-card relative flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm',
        className,
      )}
      style={coverStyle(e.cover)}
      data-testid="world-card"
    >
      <button
        type="button"
        onClick={() => onOpen(e)}
        className="flex flex-1 flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        aria-label={`${e.title}, ${whenText(e)}`}
      >
        <Cover
          cover={e.cover}
          coverUrl={e.coverUrl}
          className={wide ? 'h-48 w-full' : 'h-32 w-full'}
        >
          <span className="absolute left-3 top-3 flex items-center gap-1.5">
            <CountdownPill e={e} />
          </span>
          <span className="absolute inset-x-3 bottom-2.5 flex items-end gap-2">
            <span aria-hidden className={wide ? 'text-3xl' : 'text-2xl'}>
              {cat.emoji}
            </span>
            <span
              className={cn(
                'line-clamp-2 font-display font-bold leading-snug text-white',
                wide ? 'text-h3' : 'text-label',
              )}
            >
              {e.title}
            </span>
          </span>
        </Cover>
        <span className="flex flex-1 flex-col gap-1 p-3">
          <span className="text-label text-text">{whenText(e)}</span>
          <span className="flex min-w-0 items-center gap-1 text-meta text-text-muted">
            {e.location || e.city ? (
              <>
                <MapPin className="size-3 shrink-0" aria-hidden />
                <span className="truncate">{[e.location, e.city].filter(Boolean).join(', ')}</span>
              </>
            ) : (
              <span className="truncate">{cat.label}</span>
            )}
            {e.audience.kind === 'public' ? (
              <span className="ms-auto shrink-0">
                <Flags codes={e.countries} />
              </span>
            ) : null}
          </span>
          <span className="mt-auto flex items-center gap-2 pt-1 text-meta text-text-muted">
            <span className="min-w-0 truncate">{e.organizer.organization ?? e.organizer.name}</span>
            {going ? (
              <span className="ms-auto shrink-0 font-medium text-text">
                {going} {going === 1 ? 'person' : 'people'}
              </span>
            ) : e.audience.kind !== 'public' ? (
              <AudienceMark e={e} className="ms-auto shrink-0" />
            ) : null}
          </span>
        </span>
      </button>
      {onSave ? (
        <button
          type="button"
          onClick={() => onSave(e)}
          aria-pressed={e.mine.saved}
          aria-label={e.mine.saved ? `Remove ${e.title} from saved` : `Save ${e.title}`}
          className="absolute right-2.5 top-2.5 rounded-full bg-black/45 p-2 text-white transition hover:scale-110 hover:bg-black/65"
        >
          <Bookmark className={cn('size-3.5', e.mine.saved && 'fill-amber-300 text-amber-300')} />
        </button>
      ) : null}
    </article>
  );
}
