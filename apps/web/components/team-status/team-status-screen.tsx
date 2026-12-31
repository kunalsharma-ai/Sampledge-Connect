'use client';
import { AvatarNameBadge } from '@/components/avatar/status';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BellRing,
  CircleSlash,
  Clock3,
  EyeOff,
  LogIn,
  MessageSquare,
  Minus,
  Phone,
  PhoneCall,
  Radar,
  Search,
  Star,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import {
  TEAM_BUCKET_COLOR,
  TEAM_BUCKET_LABEL,
  TEAM_FILTERS,
  TEAM_FILTER_LABEL,
  matchesTeamFilter,
  matchesTeamQuery,
  presenceLine,
  sortTeam,
  teamBucketOf,
  teamCounts,
  type PresenceView,
  type TeamBucket,
  type TeamFilter,
  type TeamMember,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  StateView,
  cn,
  usePresenceMany,
  PersonLink,
} from '@sampledge/ui';
import { useTeamStatus } from '@/lib/team-status';
import { avatarUrl } from '../workspace/helpers';
import { FeatureHelp } from '../feature-help';
import { OnlineAlertSettings } from './online-alert-settings';
import { useProfileViewer } from '../profile/profile-viewer';
import { useCallChoices } from '@/lib/features';

/** Re-render every 30 s so "last seen 5 min ago" stays true. */
function useTick(ms = 30_000) {
  const [now, set] = React.useState(() => new Date());
  React.useEffect(() => {
    const t = setInterval(() => set(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

const TILES: {
  id: TeamFilter;
  label: string;
  icon: LucideIcon;
  from: string;
  to: string;
  count: (c: ReturnType<typeof teamCounts>) => number;
}[] = [
  {
    id: 'available',
    label: 'Available',
    icon: Radar,
    from: '#16A34A',
    to: '#22C55E',
    count: (c) => c.byBucket.available,
  },
  {
    id: 'in_call',
    label: 'In a call',
    icon: PhoneCall,
    from: '#6D28D9',
    to: '#A855F7',
    count: (c) => c.byBucket.in_call,
  },
  {
    id: 'busy',
    label: 'Busy',
    icon: Minus,
    from: '#BE123C',
    to: '#F43F5E',
    count: (c) => c.byBucket.busy,
  },
  {
    id: 'away',
    label: 'Away',
    icon: Clock3,
    from: '#D97706',
    to: '#FBBF24',
    count: (c) => c.byBucket.away,
  },
  {
    id: 'offline',
    label: 'Offline',
    icon: WifiOff,
    from: '#475569',
    to: '#94A3B8',
    count: (c) => c.byBucket.offline + c.byBucket.hidden,
  },
  {
    id: 'today',
    label: 'Signed in today',
    icon: LogIn,
    from: '#0369A1',
    to: '#06B6D4',
    count: (c) => c.signedInToday,
  },
];

export interface TeamStatusScreenProps {
  onMessage(userId: string): void;
  onCall(userId: string): void;
  /** Calling is set up and you are online. */
  canCall: boolean;
}

/**
 * Team status (docs/team-status.md): everyone you work with (work account) or your connections
 * (personal account), with live Teams-style presence, WhatsApp-style last seen, counts,
 * filters and one-tap Message / Call. Presence is already filtered by each person's privacy.
 */
export function TeamStatusScreen(p: TeamStatusScreenProps) {
  const team = useTeamStatus();
  const viewer = useProfileViewer();
  const now = useTick();
  const [filter, setFilter] = React.useState<TeamFilter>('all');
  const [query, setQuery] = React.useState('');
  const [alertsOpen, setAlertsOpen] = React.useState(false);
  const members = React.useMemo(() => team.data?.members ?? [], [team.data]);
  const ids = React.useMemo(() => members.map((m) => m.userId), [members]);
  const live = usePresenceMany(ids);
  const viewOf = React.useCallback(
    (id: string): PresenceView | undefined =>
      live.get(id) ?? members.find((m) => m.userId === id)?.presence,
    [live, members],
  );
  const counts = React.useMemo(() => teamCounts(ids.map(viewOf), now), [ids, viewOf, now]);
  const shown = React.useMemo(
    () =>
      sortTeam(
        members.filter(
          (m) => matchesTeamQuery(m, query) && matchesTeamFilter(m, viewOf(m.userId), filter, now),
        ),
        viewOf,
      ),
    [members, query, filter, viewOf, now],
  );
  const network = team.data?.scope === 'connections';
  const pct = counts.total ? Math.round((counts.online / counts.total) * 100) : 0;

  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0" data-testid="team-status">
      <header className="flex h-[60px] shrink-0 items-center gap-3 border-b border-border px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 via-teal-500 to-sky-600 text-white shadow-sm">
            <Radar className="size-4" aria-hidden />
          </span>
          <h1 className="font-display text-h3 text-text">Team status</h1>
          <FeatureHelp id="team-status" />
        </div>
        <div className="ml-auto flex items-center gap-2">
          <label className="relative hidden sm:block">
            <span className="sr-only">Search people</span>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-text-subtle" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={network ? 'Search connections' : 'Search name, title, team'}
              className="h-8 w-56 rounded-md border border-border bg-surface pl-8 pr-2 text-meta text-text placeholder:text-text-subtle focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </label>
          {/* The Connect side has no such alerts (docs/notifications.md). */}
          {network ? null : (
            <Button variant="secondary" size="sm" onClick={() => setAlertsOpen(true)}>
              <BellRing />
              <span className="hidden sm:inline">Online alerts</span>
            </Button>
          )}
        </div>
      </header>

      {!team.online ? (
        <p className="border-b border-border bg-warning/10 px-4 py-2 text-meta text-warning sm:px-6">
          You’re offline. Showing the team as it was at your last connection.
        </p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {team.data === null ? (
          <StateView state={team.error ? 'error' : team.online ? 'loading' : 'offline'} />
        ) : (
          <div className="mx-auto flex max-w-[1400px] flex-col gap-5 px-4 py-5 sm:px-6">
            {/* Summary: how many people, how many online, and one tile per state. */}
            <section
              aria-label="Summary"
              className="relative overflow-hidden rounded-3xl p-5 text-white shadow-md"
              style={{
                backgroundImage:
                  'radial-gradient(120% 140% at 0% 0%, #0F766E 0%, #0B4F4A 45%, #0B1E3A 100%)',
              }}
              data-testid="team-summary"
            >
              <span
                aria-hidden
                className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-emerald-400/20 blur-3xl"
              />
              <div className="relative flex flex-wrap items-center gap-5">
                <Ring pct={pct} />
                <div className="min-w-0 flex-1">
                  <p className="text-meta uppercase tracking-[0.14em] text-white/70">
                    {network ? 'Your connections' : team.data.name}
                  </p>
                  <h2 className="font-display text-h2 leading-tight">
                    {counts.online} of {counts.total} {network ? 'friends' : 'people'} online now
                  </h2>
                  <p className="mt-0.5 text-label font-normal text-white/80">
                    {counts.signedInToday} signed in today · {counts.byBucket.in_call} in a call ·{' '}
                    {counts.total} {network ? 'connections' : 'members'} in total
                  </p>
                </div>
                <span className="flex items-center gap-2 rounded-full bg-white/12 px-3 py-1.5 text-meta font-medium ring-1 ring-white/20 backdrop-blur">
                  <span className="relative flex size-2">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-300 opacity-75 motion-reduce:hidden" />
                    <span className="relative inline-flex size-2 rounded-full bg-emerald-300" />
                  </span>
                  Live
                </span>
              </div>
              <div className="relative mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
                {TILES.map((t) => {
                  const n = t.count(counts);
                  const on = filter === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => setFilter(on ? 'all' : t.id)}
                      aria-pressed={on}
                      data-testid={`team-count-${t.id}`}
                      className={cn(
                        'group flex items-center gap-3 rounded-2xl bg-white/10 p-3 text-left ring-1 ring-white/15 backdrop-blur transition hover:bg-white/15',
                        on && 'bg-white/20 ring-2 ring-white/70',
                      )}
                    >
                      <span
                        className="grid size-10 shrink-0 place-items-center rounded-xl shadow-md transition-transform group-hover:scale-105"
                        style={{ background: `linear-gradient(135deg, ${t.from}, ${t.to})` }}
                      >
                        <t.icon className="size-5" aria-hidden />
                      </span>
                      <span className="min-w-0">
                        <span className="block font-display text-h3 leading-none tabular-nums">
                          {n}
                        </span>
                        <span className="mt-1 block truncate text-meta text-white/80">
                          {t.label}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <label className="relative sm:hidden">
                <span className="sr-only">Search people</span>
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-text-subtle" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search people"
                  className="h-9 w-full rounded-md border border-border bg-surface pl-8 pr-2 text-meta text-text"
                />
              </label>
              <div role="tablist" className="flex gap-1.5 overflow-x-auto pb-1 scroll-fade-x">
                {TEAM_FILTERS.map((f) => {
                  const n =
                    f === 'all'
                      ? counts.total
                      : f === 'favourites'
                        ? members.filter((m) => m.favourite).length
                        : TILES.find((t) => t.id === f)!.count(counts);
                  return (
                    <button
                      key={f}
                      role="tab"
                      aria-selected={filter === f}
                      onClick={() => setFilter(f)}
                      className={cn(
                        'flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1 text-meta font-medium transition-colors',
                        filter === f
                          ? 'border-accent bg-accent text-accent-fg'
                          : 'border-border bg-surface text-text-muted hover:text-text',
                      )}
                    >
                      {f !== 'all' && f !== 'today' && f !== 'favourites' ? (
                        <span
                          className="size-2 rounded-full"
                          style={{ background: TEAM_BUCKET_COLOR[f as TeamBucket] }}
                        />
                      ) : f === 'favourites' ? (
                        <Star className="size-3" aria-hidden />
                      ) : null}
                      {TEAM_FILTER_LABEL[f]}
                      <span className="tabular-nums opacity-70">{n}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {shown.length === 0 ? (
              <StateView
                state="empty"
                title={
                  members.length === 0
                    ? network
                      ? 'No connections yet'
                      : 'You’re the only one here'
                    : 'Nobody matches'
                }
                description={
                  members.length === 0
                    ? network
                      ? 'Connect with friends and colleagues in People to see when they’re online.'
                      : 'Invite your colleagues to see who’s available.'
                    : 'Try another filter or search.'
                }
              />
            ) : (
              <ul
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
                data-testid="team-grid"
              >
                <AnimatePresence initial={false}>
                  {shown.map((m) => (
                    <motion.li
                      key={m.userId}
                      layout
                      initial={{ opacity: 0, scale: 0.97 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.97 }}
                      transition={{ duration: 0.18 }}
                    >
                      <PersonCard
                        m={m}
                        view={viewOf(m.userId)}
                        now={now}
                        canCall={p.canCall}
                        onMessage={() => p.onMessage(m.userId)}
                        onCall={() => p.onCall(m.userId)}
                        onOpen={() => viewer.openProfile(m.userId)}
                        onStar={() => team.setFavourite(m.userId, !m.favourite)}
                      />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
          </div>
        )}
      </div>

      <Dialog open={alertsOpen} onOpenChange={setAlertsOpen}>
        <DialogContent
          title="Online now alerts"
          description="A pop-up, with a sound if you like, when someone comes online, so you can chat while they’re around."
        >
          <OnlineAlertSettings />
        </DialogContent>
      </Dialog>
    </main>
  );
}

/** Share of people online, as a ring. */
function Ring({ pct }: { pct: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative grid size-[76px] shrink-0 place-items-center">
      <svg viewBox="0 0 76 76" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="38" cy="38" r={r} fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="8" />
        <circle
          cx="38"
          cy="38"
          r={r}
          fill="none"
          stroke="url(#team-ring)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (c * pct) / 100}
          style={{ transition: 'stroke-dashoffset .6s ease' }}
        />
        <defs>
          <linearGradient id="team-ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#6EE7B7" />
            <stop offset="1" stopColor="#22C55E" />
          </linearGradient>
        </defs>
      </svg>
      <span className="font-display text-h3 tabular-nums">{pct}%</span>
    </span>
  );
}

const BUCKET_ICON: Record<TeamBucket, LucideIcon> = {
  available: Radar,
  in_call: PhoneCall,
  busy: Minus,
  away: Clock3,
  offline: WifiOff,
  hidden: EyeOff,
};

function PersonCard({
  m,
  view,
  now,
  canCall,
  onMessage,
  onCall,
  onOpen,
  onStar,
}: {
  m: TeamMember;
  view: PresenceView | undefined;
  now: Date;
  canCall: boolean;
  onMessage(): void;
  onCall(): void;
  onOpen?: () => void;
  onStar(): void;
}) {
  const choices = useCallChoices();
  const bucket = teamBucketOf(view);
  const color = TEAM_BUCKET_COLOR[bucket];
  const line = presenceLine(view, now);
  const reachable = bucket === 'available';
  const Icon = BUCKET_ICON[bucket];
  return (
    <article
      className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg"
      data-testid={`team-card-${m.userId}`}
      data-bucket={bucket}
    >
      <div
        className="relative h-16"
        style={{
          background: `linear-gradient(120deg, ${color}EE, ${color}88 55%, ${color}33)`,
        }}
      >
        <button
          onClick={onStar}
          aria-pressed={m.favourite}
          aria-label={
            m.favourite
              ? `Remove ${m.displayName} from favourites`
              : `Add ${m.displayName} to favourites`
          }
          className={cn(
            'absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-black/15 text-white backdrop-blur transition hover:bg-black/25',
            m.favourite && 'text-amber-300',
          )}
        >
          <Star className={cn('size-4', m.favourite && 'fill-current')} />
        </button>
        <span className="absolute left-3 top-2.5 flex items-center gap-1.5 rounded-full bg-black/15 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur">
          <Icon className="size-3" aria-hidden /> {TEAM_BUCKET_LABEL[bucket]}
        </span>
      </div>
      <div className="-mt-9 flex flex-1 flex-col items-center px-4 pb-4 text-center">
        <button
          onClick={onOpen}
          disabled={!onOpen}
          className="relative rounded-full"
          aria-label={`Open ${m.displayName}’s profile`}
        >
          {reachable || bucket === 'in_call' ? (
            <span
              aria-hidden
              className="absolute -inset-1 animate-pulse rounded-full motion-reduce:animate-none"
              style={{ boxShadow: `0 0 0 3px ${color}66, 0 0 18px ${color}88` }}
            />
          ) : null}
          <span
            className="relative block rounded-full p-[3px]"
            style={{ background: `conic-gradient(${color}, ${color}55, ${color})` }}
          >
            <span className="block rounded-full bg-surface p-[2px]">
              <Avatar
                name={m.displayName}
                src={avatarUrl(m.avatarUrl)}
                userId={m.userId}
                size="lg"
              />
            </span>
          </span>
        </button>
        <h3 className="mt-2 flex w-full items-center justify-center gap-1 text-label font-semibold text-text">
          <span className="truncate">
            <PersonLink userId={m.userId} name={m.displayName} />
          </span>
          <AvatarNameBadge userId={m.userId} />
        </h3>
        <p className="w-full truncate text-meta text-text-subtle">
          {[m.title, m.department].filter(Boolean).join(' · ') || (m.guest ? 'Guest' : ' ')}
        </p>
        <p
          className="mt-2 inline-flex max-w-full items-center gap-1.5 truncate rounded-full px-2.5 py-1 text-meta font-medium"
          style={{ color, background: `${color}1A` }}
          data-testid="team-presence-line"
        >
          {bucket === 'hidden' ? <CircleSlash className="size-3.5 shrink-0" aria-hidden /> : null}
          <span className="truncate">{line ?? 'Presence hidden'}</span>
        </p>
        {m.statusEmoji || m.statusText ? (
          <p className="mt-1.5 w-full truncate text-meta text-text-muted">
            {m.statusEmoji} {m.statusText}
          </p>
        ) : null}
        <div className="mt-auto flex w-full gap-2 pt-3">
          <Button size="sm" className="flex-1" onClick={onMessage}>
            <MessageSquare /> Message
          </Button>
          {choices.voice ? (
            <Button
              size="sm"
              variant="secondary"
              className="flex-1"
              onClick={onCall}
              disabled={!canCall}
              aria-label={`Call ${m.displayName}`}
            >
              <Phone /> Call
            </Button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
