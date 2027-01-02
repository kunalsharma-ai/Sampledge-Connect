'use client';
import * as React from 'react';
import { Crown, TrendingUp } from 'lucide-react';
import type { AchievementPerson, StreakStatus } from '@sampledge/contracts';
import { Avatar, cn } from '@sampledge/ui';
import { avatarUrl } from '../workspace/helpers';

/** Small shared pieces of StreakSphere: photo rings, podium, progress rings and time. */

/** The colours of a photo's ring: burning today, still to do, frozen, or no streak. */
export function ringColors(status: StreakStatus, days: number): string[] {
  if (days <= 0) return ['var(--sc-color-border)', 'var(--sc-color-border)'];
  if (status === 'frozen') return ['#fdc943', '#068456', '#feda86', '#fdc943'];
  if (status === 'paused' || status === 'protected') return ['#82cba7', '#61aa87', '#82cba7'];
  if (days >= 100) return ['#fde047', '#f59e0b', '#ec4899', '#c4693d', '#fde047'];
  if (days >= 30) return ['#f97316', '#ec4899', '#bd6236', '#f97316'];
  return ['#fbbf24', '#f97316', '#f43f5e', '#fbbf24'];
}

/** A person's photo in their streak ring, with the days on it. Opens their achievements. */
export function RingPhoto({
  person,
  days = 0,
  status = 'done',
  size = 'md',
  className,
}: {
  person: AchievementPerson;
  days?: number;
  status?: StreakStatus;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const alive = days > 0;
  return (
    <span className={cn('relative inline-flex shrink-0', className)}>
      <span className="relative inline-flex rounded-full p-[3px]">
        <span
          aria-hidden
          className={cn(
            'absolute inset-0 rounded-full',
            alive && status === 'done' && 'sc-orbit-ring',
          )}
          style={{ background: `conic-gradient(${ringColors(status, days).join(', ')})` }}
        />
        <span className="relative rounded-full bg-surface p-[2px]">
          <Avatar
            userId={person.userId}
            name={person.name}
            src={avatarUrl(person.avatarUrl)}
            size={size}
          />
        </span>
      </span>
      {alive ? (
        <span className="pointer-events-none absolute -bottom-1.5 left-1/2 flex -translate-x-1/2 items-center whitespace-nowrap rounded-full border-2 border-surface bg-[#c2410c] px-1.5 text-[10px] font-black leading-4 text-white">
          🔥{days}
        </span>
      ) : null}
    </span>
  );
}

/** A ring that fills up (categories, consistency, levels). */
export function ProgressRing({
  pct,
  color,
  size = 56,
  width = 6,
  children,
}: {
  pct: number;
  color: string;
  size?: number;
  width?: number;
  children?: React.ReactNode;
}) {
  const r = (size - width) / 2;
  const c = 2 * Math.PI * r;
  const [shown, setShown] = React.useState(0);
  React.useEffect(() => {
    const id = requestAnimationFrame(() => setShown(Math.max(0, Math.min(1, pct))));
    return () => cancelAnimationFrame(id);
  }, [pct]);
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={width}
          stroke={`color-mix(in srgb, ${color} 20%, transparent)`}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={width}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - shown)}
          opacity={shown > 0 ? 1 : 0}
          className="transition-[stroke-dashoffset] duration-1000 ease-out motion-reduce:transition-none"
        />
      </svg>
      <span className="relative text-center leading-none">{children}</span>
    </span>
  );
}

const PLACE = [
  { crown: '#fbbf24', from: '#fde68a', to: '#f59e0b', h: 'h-24 sm:h-28', cup: '🏆' },
  { crown: '#c9d8d0', from: '#ddece4', to: '#8fa99b', h: 'h-16 sm:h-20', cup: '🥈' },
  { crown: '#d97706', from: '#fed7aa', to: '#c2703d', h: 'h-12 sm:h-14', cup: '🥉' },
];

export interface PodiumPerson {
  person: AchievementPerson;
  rank: number;
  streak: number;
  status: StreakStatus;
  score: string;
  line: string | null;
}

/** The top three on a stage: animated crown, trophy and shine. */
export function Podium({ people }: { people: PodiumPerson[] }) {
  if (people.length < 3) return null;
  return (
    <div
      className="relative overflow-hidden rounded-3xl bg-gradient-to-b from-[#1d4737] via-[#6b2800] to-[#831843] px-3 pt-6 text-white sm:px-8"
      data-testid="podium"
    >
      <div
        aria-hidden
        className="sc-spotlight pointer-events-none absolute left-1/2 top-0 h-full w-2/3 -translate-x-1/2"
      />
      <div className="relative mx-auto grid max-w-2xl grid-cols-3 items-end gap-2 sm:gap-5">
        {[1, 0, 2].map((i) => {
          const p = people[i]!;
          const look = PLACE[i]!;
          return (
            <div
              key={p.person.userId}
              className="sc-rise flex min-w-0 flex-col items-center text-center"
              style={{ animationDelay: `${(2 - i) * 120}ms` }}
            >
              <Crown
                aria-hidden
                className={cn('sc-crown', i === 0 ? 'size-9 sm:size-11' : 'size-6 sm:size-7')}
                style={{ color: look.crown, fill: look.crown, animationDelay: `${i * 0.4}s` }}
              />
              <RingPhoto
                person={p.person}
                days={p.streak}
                status={p.status}
                size={i === 0 ? 'lg' : 'md'}
              />
              <p className="mt-2.5 w-full truncate text-label font-bold">
                {p.person.me ? 'You' : p.person.name}
              </p>
              {p.line ? (
                <p className="w-full truncate text-[11px] text-white/85">{p.line}</p>
              ) : null}
              <p className="text-meta font-black">{p.score}</p>
              <div
                className={cn(
                  'sc-badge-shine mt-2 flex w-full items-start justify-center rounded-t-2xl pt-2 text-2xl sm:text-3xl',
                  look.h,
                )}
                style={{ background: `linear-gradient(180deg, ${look.from}, ${look.to})` }}
              >
                <span className={i === 0 ? 'sc-trophy' : undefined}>{look.cup}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Move({ n }: { n: number | null }) {
  if (n === null)
    return <span className="w-9 text-center text-[10px] font-bold text-text-subtle">NEW</span>;
  if (n === 0) return <span className="w-9 text-center text-meta text-text-subtle">–</span>;
  return (
    <span
      className={cn(
        'flex w-9 items-center justify-center gap-0.5 text-meta font-bold',
        n > 0 ? 'text-success' : 'text-danger',
      )}
      title={n > 0 ? `Up ${n} since yesterday` : `Down ${-n} since yesterday`}
    >
      <TrendingUp className={cn('size-3.5', n < 0 && 'rotate-90')} aria-hidden />
      {Math.abs(n)}
    </span>
  );
}

const STATUS: Record<StreakStatus, { label: string; dot: string }> = {
  done: { label: 'Kept today', dot: '#10b981' },
  at_risk: { label: 'Today to go', dot: '#f59e0b' },
  frozen: { label: 'Frozen', dot: '#fdc943' },
  paused: { label: 'On a break', dot: '#8fa99b' },
  protected: { label: 'Protected day', dot: '#61aa87' },
  lost: { label: 'Starting again', dot: '#8fa99b' },
  none: { label: 'Not started', dot: '#8fa99b' },
};
export function StatusDot({ status }: { status: StreakStatus }) {
  const s = STATUS[status];
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
      <span className="size-2 rounded-full" style={{ background: s.dot }} aria-hidden />
      {s.label}
    </span>
  );
}

/** "3 min", "2 h", "4 d", then the date. */
export function ago(iso: string): string {
  const min = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return 'now';
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.floor(min / 60)} h`;
  if (min < 7 * 1440) return `${Math.floor(min / 1440)} d`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** Pills in one row that scrolls sideways on a small screen. */
export function PillRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div
      className="scroll-fade-x -mx-1 flex gap-1.5 overflow-x-auto px-1 py-1"
      role="group"
      aria-label={label}
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-meta font-semibold transition',
            value === o.id
              ? 'bg-text text-surface shadow'
              : 'bg-surface-raised text-text-muted hover:text-text',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
