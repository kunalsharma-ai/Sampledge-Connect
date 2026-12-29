'use client';
import * as React from 'react';
import { inConnect } from '@/lib/connect-mode';
import { Award, Bell, MessageSquare, SlidersHorizontal, UserPlus } from 'lucide-react';
import {
  LIVE_CATEGORIES,
  liveCategoryLabel,
  liveCount,
  type LiveCategory,
  type LiveCreator,
  type LiveExplore,
  type LivePage,
  type LivePrefs,
} from '@sampledge/contracts';
import { Avatar, Badge, Button, Dialog, DialogContent, Switch, useToast } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { liveError, useLiveApi, useLiveData } from '@/lib/live';
import { useNetwork } from '@/lib/network';
import { useProfileViewer } from '../profile/profile-viewer';
import { CARD } from './go-live';
import { AlertsDialog, BELL_ICON, BellDialog } from './live-alerts';
import {
  CreatorCard,
  DoorCard,
  EventCard,
  GRID,
  LiveCard,
  LiveSearch,
  LoadingCards,
  PastRow,
  ReplayCard,
  RoomCard,
  Section,
  liveChip,
  type LiveNav,
} from './live-cards';
import { LiveState } from './live-ui';

export function ExploreTab({ nav }: { nav: LiveNav }) {
  const api = useLiveApi();
  const { data, error, reload } = useLiveData<LiveExplore>('/explore', 30_000);
  const [category, setCategory] = React.useState<LiveCategory | null>(null);
  const [q, setQ] = React.useState('');
  const [prefs, setPrefs] = React.useState(false);
  const [alerts, setAlerts] = React.useState(false);
  const [asked, setAsked] = React.useState('');
  React.useEffect(() => {
    const t = setTimeout(() => setAsked(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  // Explore holds only the top of each list; a search looks through everything that is on.
  const { data: found } = useLiveData<LivePage>(
    asked ? `?${new URLSearchParams({ q: asked, ...(category ? { category } : {}) })}` : null,
  );
  if (!data)
    return error ? (
      <LiveState
        kind="error"
        title="Couldn’t load Explore"
        description={error}
        action={{ label: 'Try again', onClick: () => void reload() }}
      />
    ) : (
      <LoadingCards n={8} />
    );
  const has = (...t: (string | undefined)[]) =>
    t.join(' ').toLowerCase().includes(q.trim().toLowerCase());
  const pick = <T extends { category: LiveCategory }>(list: T[], text: (x: T) => string) =>
    list.filter((x) => (!category || x.category === category) && has(text(x)));
  const live = (l: LiveExplore['trending']) => pick(l, (x) => `${x.title} ${x.host.displayName}`);
  const trending = live(data.trending);
  const following = live(data.following);
  const forYou = live(data.forYou);
  const upcoming = pick(data.upcoming, (x) => `${x.title} ${x.host.displayName}`);
  const rooms = pick(data.rooms, (x) => `${x.name} ${x.description}`);
  const replays = pick(data.replays, (x) => `${x.title} ${x.host.displayName}`);
  const watched = pick(data.watched, (x) => `${x.title} ${x.host.displayName}`);
  const creators = category
    ? []
    : data.creators.filter((c) => has(c.person.displayName, c.person.handle));
  const hits = asked && q.trim() ? (found?.items ?? []) : null;
  const doors = pick(
    asked ? (found?.doors ?? []) : data.doors,
    (x) => `${x.title} ${x.host.displayName}`,
  );
  const nothing = ![hits ?? [], doors, trending, upcoming, rooms, replays, watched, creators].some(
    (l) => l.length,
  );
  return (
    <div className="mx-auto max-w-6xl space-y-8" data-testid="live-explore">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <LiveSearch value={q} onChange={setQ} label="Search Explore" />
          <Button variant="secondary" className="ms-auto" onClick={() => setAlerts(true)}>
            <Bell /> Alerts
          </Button>
          <Button variant="secondary" onClick={() => setPrefs(true)}>
            <SlidersHorizontal /> My choices
          </Button>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Category">
          {data.categories.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={category === c.id}
              className={liveChip(category === c.id)}
              onClick={() => setCategory(category === c.id ? null : c.id)}
            >
              {liveCategoryLabel(c.id)}
              {c.live ? ` ${c.live} live` : ''}
            </button>
          ))}
        </div>
      </div>
      {alerts ? <AlertsDialog onClose={() => setAlerts(false)} /> : null}
      {hits?.length ? (
        <Section title="Live now">
          <div className={GRID}>
            {hits.map((l) => (
              <LiveCard key={l.liveId} live={l} onOpen={() => nav.watch(l.liveId)} />
            ))}
          </div>
        </Section>
      ) : null}
      {!hits && trending.length ? (
        <Section title="Trending now" hint="By the people watching at this moment">
          <div className={GRID}>
            {trending.map((l) => (
              <LiveCard key={l.liveId} live={l} onOpen={() => nav.watch(l.liveId)} />
            ))}
          </div>
        </Section>
      ) : null}
      {!hits && following.length ? (
        <Section title="People you follow">
          <div className={GRID}>
            {following.map((l) => (
              <LiveCard key={l.liveId} live={l} onOpen={() => nav.watch(l.liveId)} />
            ))}
          </div>
        </Section>
      ) : null}
      {!hits && forYou.length ? (
        <Section title="Recommended for you" hint="From your categories and connections">
          <div className={GRID}>
            {forYou.map((l) => (
              <LiveCard key={l.liveId} live={l} onOpen={() => nav.watch(l.liveId)} />
            ))}
          </div>
        </Section>
      ) : null}
      {doors.length ? (
        <Section title="Ask to watch" hint="For other people, but the host lets you ask">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {doors.map((d) => (
              <DoorCard key={d.liveId} door={d} onOpen={() => nav.watch(d.liveId)} />
            ))}
          </div>
        </Section>
      ) : null}
      {upcoming.length ? (
        <Section title="Coming up">
          <div className={GRID}>
            {upcoming.map((e) => (
              <EventCard key={e.eventId} event={e} onOpen={() => nav.event(e.eventId)} />
            ))}
          </div>
        </Section>
      ) : null}
      {creators.length ? (
        <Section title="Creators">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {creators.map((c) => (
              <CreatorCard
                key={c.person.userId}
                creator={c}
                onOpen={() => nav.creator(c.person.userId)}
              />
            ))}
          </div>
        </Section>
      ) : null}
      {rooms.length ? (
        <Section title="Community rooms">
          <div className={GRID}>
            {rooms.map((r) => (
              <RoomCard key={r.roomId} room={r} onOpen={() => nav.room(r.roomId)} />
            ))}
          </div>
        </Section>
      ) : null}
      {replays.length ? (
        <Section title="Replays">
          <div className={GRID}>
            {replays.map((r) => (
              <ReplayCard key={r.replayId} replay={r} onOpen={() => nav.replay(r.replayId)} />
            ))}
          </div>
        </Section>
      ) : null}
      {watched.length ? (
        <Section title="You watched" hint="Only you see this">
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
            {watched.map((p) => (
              <PastRow key={p.liveId} past={p} nav={nav} />
            ))}
          </ul>
        </Section>
      ) : null}
      {nothing ? (
        <LiveState
          kind="empty"
          title={category || q ? 'Nothing matches' : 'Nothing to explore yet'}
          description={
            category || q
              ? 'Try another category or search.'
              : inConnect(
                  'Broadcasts, plans, rooms and creators appear here as people start using Vibe Live.',
                )
          }
        />
      ) : null}
      {prefs ? (
        <PrefsDialog
          prefs={data.prefs}
          onClose={() => setPrefs(false)}
          onSave={async (p) => {
            await api.req('PUT', '/prefs', p);
            await reload();
          }}
        />
      ) : null}
    </div>
  );
}

function PrefsDialog({
  prefs,
  onClose,
  onSave,
}: {
  prefs: LivePrefs;
  onClose: () => void;
  onSave: (p: LivePrefs) => Promise<void>;
}) {
  const [v, setV] = React.useState(prefs);
  const [busy, setBusy] = React.useState(false);
  const { toast } = useToast();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="What Explore shows you" description="Only you see these choices.">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Categories you like">
            {LIVE_CATEGORIES.map((c) => {
              const on = v.categories.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  className={liveChip(on)}
                  onClick={() =>
                    setV({
                      ...v,
                      categories: on
                        ? v.categories.filter((x) => x !== c.id)
                        : [...v.categories, c.id],
                    })
                  }
                >
                  {c.label}
                </button>
              );
            })}
          </div>
          {(
            [
              [
                'personal',
                'Suggest from what I watch',
                'Uses your connections and the categories you watch most',
              ],
              ['history', 'Keep what I watched', 'Shown to nobody else'],
            ] as const
          ).map(([k, label, hint]) => (
            <div key={k} className="flex items-center gap-3">
              <span className="flex-1 text-label text-text">
                {label}
                <span className="block text-meta font-normal text-text-muted">{hint}</span>
              </span>
              <Switch label={label} checked={v[k]} onChange={(on) => setV({ ...v, [k]: on })} />
            </div>
          ))}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              loading={busy}
              onClick={() => {
                setBusy(true);
                void onSave(v)
                  .then(onClose)
                  .catch((e) => toast({ title: liveError(e), tone: 'danger' }))
                  .finally(() => setBusy(false));
              }}
            >
              Save
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── creators ───────────────────────────────────────────────────────────────

export function CreatorPage({
  userId,
  nav,
  onMessage,
}: {
  userId: string;
  nav: LiveNav;
  onMessage: (userId: string) => void;
}) {
  const { data: c, error, reload } = useLiveData<LiveCreator>(`/creators/${userId}`, 30_000);
  const { openProfile } = useProfileViewer();
  const net = useNetwork();
  const { toast } = useToast();
  const [bell, setBell] = React.useState(false);
  if (!c)
    return error ? (
      <LiveState
        kind="error"
        title="This page can’t be opened"
        description={error}
        action={{ label: 'Try again', onClick: () => void reload() }}
      />
    ) : (
      <div className="h-64 animate-pulse rounded-2xl bg-surface-raised" role="status" />
    );
  const rel = c.relationship;
  const BellNow = BELL_ICON[c.bell];
  const on = !!rel && (rel.following || rel.followRequested);
  return (
    <div className="mx-auto max-w-6xl space-y-8" data-testid="live-creator-page">
      <div className={CARD}>
        <div className="flex flex-wrap items-start gap-4">
          <Avatar
            name={c.person.displayName}
            src={c.person.avatarUrl ? toApiUrl(c.person.avatarUrl) : null}
            size="lg"
            userId={c.person.userId}
          />
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="font-display text-h2 text-text">{c.person.displayName}</h2>
            <p className="text-meta text-text-muted">
              @{c.person.handle}
              {c.person.organizationName ? `, ${c.person.organizationName}` : ''}
            </p>
            {c.bio ? <p className="text-label font-normal text-text">{c.bio}</p> : null}
            <p className="flex flex-wrap gap-x-4 text-meta text-text-muted">
              <span>
                <b className="text-text">{liveCount(c.followers)}</b> followers
              </span>
              <span>
                <b className="text-text">{liveCount(c.following)}</b> following
              </span>
              <span>
                <b className="text-text">{c.broadcasts}</b>{' '}
                {c.broadcasts === 1 ? 'broadcast' : 'broadcasts'}
              </span>
            </p>
            <p className="flex flex-wrap gap-2 pt-1">
              {c.badges.map((b) => (
                <Badge key={b.id} tone="accent">
                  <span title={b.rule} className="inline-flex items-center gap-1">
                    <Award className="size-3.5" aria-hidden /> {b.label}
                  </span>
                </Badge>
              ))}
              {c.categories.map((x) => (
                <Badge key={x} tone="neutral">
                  {liveCategoryLabel(x)}
                </Badge>
              ))}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {rel ? (
              <>
                <Button
                  variant={on ? 'secondary' : 'primary'}
                  onClick={() =>
                    void net
                      .act({
                        method: on ? 'DELETE' : 'PUT',
                        path: `/v1/network/follows/user/${userId}`,
                        label: `${on ? 'Unfollow' : 'Follow'} ${c.person.displayName}`,
                        scopes: ['follows'],
                      })
                      .then(() => reload())
                      .catch((e) => toast({ title: liveError(e), tone: 'danger' }))
                  }
                >
                  <UserPlus />{' '}
                  {rel.following ? 'Following' : rel.followRequested ? 'Requested' : 'Follow'}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setBell(true)}
                  data-testid="live-creator-bell"
                >
                  <BellNow />{' '}
                  {c.bell === 'on' ? 'Alerts on' : c.bell === 'off' ? 'Alerts off' : 'Alerts'}
                </Button>
                <Button variant="secondary" onClick={() => onMessage(c.person.userId)}>
                  <MessageSquare /> Message
                </Button>
              </>
            ) : null}
            <Button variant="ghost" onClick={() => openProfile(c.person.userId)}>
              Full profile
            </Button>
          </div>
        </div>
      </div>
      {bell ? (
        <BellDialog
          host={c.person}
          bell={c.bell}
          onChange={() => setTimeout(() => void reload(), 300)}
          onClose={() => setBell(false)}
        />
      ) : null}
      {c.live ? (
        <Section title="Live now">
          <div className={GRID}>
            <LiveCard live={c.live} onOpen={() => nav.watch(c.live!.liveId)} />
          </div>
        </Section>
      ) : null}
      {c.upcoming.length ? (
        <Section title="Coming up">
          <div className={GRID}>
            {c.upcoming.map((e) => (
              <EventCard key={e.eventId} event={e} onOpen={() => nav.event(e.eventId)} />
            ))}
          </div>
        </Section>
      ) : null}
      {c.replays.length ? (
        <Section title="Replays">
          <div className={GRID}>
            {c.replays.map((r) => (
              <ReplayCard key={r.replayId} replay={r} onOpen={() => nav.replay(r.replayId)} />
            ))}
          </div>
        </Section>
      ) : null}
      {c.rooms.length ? (
        <Section title="Rooms">
          <div className={GRID}>
            {c.rooms.map((r) => (
              <RoomCard key={r.roomId} room={r} onOpen={() => nav.room(r.roomId)} />
            ))}
          </div>
        </Section>
      ) : null}
      {c.recent.length ? (
        <Section title="Recent broadcasts">
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
            {c.recent.map((p) => (
              <PastRow key={p.liveId} past={p} nav={nav} />
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
