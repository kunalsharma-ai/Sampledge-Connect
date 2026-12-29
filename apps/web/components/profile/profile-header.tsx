'use client';
import * as React from 'react';
import {
  PROFILE_PEOPLE_KINDS,
  type ProfilePeopleKind,
  type ProfileStats,
  type RichProfile,
  type SocialSphere,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { isConnect } from '@/lib/connect-mode';
import { CountUp } from '../home/dashboard';

/** The parts of the top of a profile that every kind of profile shares. */

/** Bio under the name, Instagram style: three lines, then "more". */
export function BioText({ text }: { text: string }) {
  const [open, setOpen] = React.useState(false);
  const long = text.length > 220 || text.split('\n').length > 3;
  return (
    <div className="mt-2 max-w-3xl">
      <p
        className={cn(
          'whitespace-pre-wrap text-label font-normal text-text',
          !open && long && 'line-clamp-3',
        )}
        data-testid="profile-bio"
      >
        {text}
      </p>
      {long ? (
        <button
          className="text-label text-text-muted hover:text-text"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'less' : '…more'}
        </button>
      ) : null}
    </div>
  );
}

/** Counts (Network: posts, followers, following, connections; work: experience at a glance). */
export function StatsRow({
  p,
  social,
  stats,
  onOpen,
  canOpen,
}: {
  p: RichProfile;
  /** SocialSphere counts (followers, following, friends, mutual) on the social side. */
  social?: SocialSphere | null;
  stats: ProfileStats | null;
  onOpen: (k: 'posts' | 'friends' | 'mutual' | ProfilePeopleKind) => void;
  canOpen: boolean;
}) {
  const s = p.sections;
  const years = React.useMemo(() => {
    if (!s?.experience.length) return 0;
    const start = Math.min(...s.experience.map((e) => e.start.year));
    return Math.max(0, new Date().getFullYear() - start);
  }, [s]);
  const counts: { label: string; value: number; key: string }[] = social
    ? [
        { key: 'followers', label: 'Followers', value: social.followers },
        { key: 'following', label: 'Following', value: social.following },
        { key: 'friends', label: 'Friends', value: social.friends.count },
        social.isSelf
          ? { key: 'stories', label: 'Live stories', value: social.activeStories }
          : { key: 'mutual', label: 'Mutual friends', value: social.mutual.count },
      ]
    : stats
      ? [
          ...(isConnect() ? [] : [{ key: 'posts', label: 'Posts', value: stats.posts }]),
          // Null: they keep that list to themselves.
          ...PROFILE_PEOPLE_KINDS.flatMap((k) =>
            stats[k] === null || (isConnect() && k !== 'connections')
              ? []
              : [{ key: k, label: k[0]!.toUpperCase() + k.slice(1), value: stats[k] }],
          ),
        ]
      : [
          { key: 'years', label: 'Years of experience', value: years },
          { key: 'skills', label: 'Skills', value: s?.skills.length ?? 0 },
          { key: 'certs', label: 'Certifications', value: s?.certifications.length ?? 0 },
          { key: 'langs', label: 'Languages', value: s?.languages.length ?? 0 },
        ];
  // Visitors aren't shown zeros, nor the mutual count twice (it has its own line above).
  const items = p.isSelf
    ? counts
    : counts.filter((i) => i.value && !(i.key === 'mutual' && p.mutualConnections));
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1.5" data-testid="profile-stats">
      {items.map((i) => {
        const opens =
          (!!stats || !!social) &&
          (['posts', 'friends', 'mutual'].includes(i.key) ||
            (canOpen && ['followers', 'following', 'connections'].includes(i.key)));
        return (
          <button
            type="button"
            disabled={!opens}
            onClick={() =>
              opens && onOpen(i.key as 'posts' | 'friends' | 'mutual' | ProfilePeopleKind)
            }
            aria-label={opens ? `${i.value} ${i.label}, open the list` : undefined}
            key={i.key}
            className="flex items-baseline gap-1 rounded-sm text-meta text-text-muted enabled:hover:text-accent enabled:hover:underline disabled:cursor-default"
            data-testid={`profile-stat-${i.key}`}
          >
            <span className="text-label font-semibold tabular-nums text-text">
              <CountUp value={i.value} />
            </span>
            <span>{i.label.toLowerCase()}</span>
          </button>
        );
      })}
    </div>
  );
}
