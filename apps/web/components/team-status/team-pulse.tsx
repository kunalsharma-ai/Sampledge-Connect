'use client';
import * as React from 'react';
import { ArrowRight, Radar } from 'lucide-react';
import {
  TEAM_BUCKET_COLOR,
  sortTeam,
  teamBucketOf,
  teamCounts,
  type PresenceView,
} from '@sampledge/contracts';
import { Avatar, cn, usePresenceMany } from '@sampledge/ui';
import { useTeamStatus } from '@/lib/team-status';
import { avatarUrl } from '../workspace/helpers';

/**
 * Home shortcut to Team status (docs/team-status.md): a slim live card with who's online and
 * the counts. Opens the full screen. Shows nothing until there's a team to show.
 */
export function TeamPulse({ onOpen }: { onOpen(): void }) {
  const team = useTeamStatus();
  const members = React.useMemo(() => team.data?.members ?? [], [team.data]);
  const ids = React.useMemo(() => members.map((m) => m.userId), [members]);
  const live = usePresenceMany(ids);
  const viewOf = React.useCallback(
    (id: string): PresenceView | undefined =>
      live.get(id) ?? members.find((m) => m.userId === id)?.presence,
    [live, members],
  );
  const counts = teamCounts(ids.map(viewOf));
  const onlineNow = sortTeam(members, viewOf).filter((m) => {
    const b = teamBucketOf(viewOf(m.userId));
    return b !== 'offline' && b !== 'hidden';
  });
  if (!team.data || members.length === 0) return null;
  const network = team.data.scope === 'connections';
  const pills: [string, number, string][] = [
    ['Available', counts.byBucket.available, TEAM_BUCKET_COLOR.available],
    ['In a call', counts.byBucket.in_call, TEAM_BUCKET_COLOR.in_call],
    ['Busy', counts.byBucket.busy, TEAM_BUCKET_COLOR.busy],
    ['Away', counts.byBucket.away, TEAM_BUCKET_COLOR.away],
  ];
  return (
    <button
      onClick={onOpen}
      data-testid="home-team-pulse"
      className="group relative w-full overflow-hidden rounded-3xl border border-border bg-surface p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -right-10 -top-14 size-40 rounded-full bg-emerald-400/15 blur-2xl"
      />
      <span className="relative flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-emerald-500 to-sky-500 text-white shadow">
          <Radar className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-label font-semibold text-text">Team status</span>
          <span className="block truncate text-meta text-text-subtle">
            {counts.online} of {counts.total} {network ? 'connections' : 'people'} online ·{' '}
            {counts.signedInToday} signed in today
          </span>
        </span>
        <span className="flex items-center gap-1 text-meta font-medium text-accent">
          Open <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </span>
      <span className="relative mt-3 flex items-center gap-3">
        <span className="flex -space-x-2">
          {onlineNow.slice(0, 7).map((m) => (
            <span key={m.userId} className="rounded-full ring-2 ring-surface">
              <Avatar
                name={m.displayName}
                src={avatarUrl(m.avatarUrl)}
                userId={m.userId}
                size="sm"
              />
            </span>
          ))}
          {onlineNow.length > 7 ? (
            <span className="grid size-8 place-items-center rounded-full bg-surface-raised text-[11px] font-semibold text-text-muted ring-2 ring-surface">
              +{onlineNow.length - 7}
            </span>
          ) : null}
        </span>
        <span className="ml-auto flex flex-wrap justify-end gap-1.5">
          {pills.map(([label, n, color]) => (
            <span
              key={label}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                n === 0 && 'opacity-50',
              )}
              style={{ color, background: `${color}1A` }}
            >
              <span className="size-1.5 rounded-full" style={{ background: color }} />
              {n} {label}
            </span>
          ))}
        </span>
      </span>
    </button>
  );
}
