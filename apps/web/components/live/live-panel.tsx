'use client';
import * as React from 'react';
import { DoorOpen, Hand, UserPlus } from 'lucide-react';
import {
  liveCount,
  liveDuration,
  liveMilestones,
  liveTopReactions,
  type LiveComment,
  type LiveDoorQueue,
  type LiveMilestone,
  type LivePulse,
  type LiveStageQueue,
  type LiveView,
  type LiveViewer,
  type MyNetworkProfile,
  type NetworkPerson,
} from '@sampledge/contracts';
import { Avatar, Button, cn, useToast } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useNet } from '@/lib/network';
import { liveError, useLiveApi, useLiveData, useSince, type LiveRoom } from '@/lib/live';
import { QuestionsPanel } from './live-activities';
import { LiveComments, LiveComposer, type CommentActions } from './live-chat';
import { ReactionChips } from './live-ui';

export type PanelTab = 'chat' | 'questions' | 'people' | 'numbers';

/** Who asked to watch and who asked to come on screen; null for whoever can't answer them. */
export function useAsking(live: LiveView | null) {
  const id = live?.liveId ?? '';
  const mayDoor = !!live && live.state === 'live' && live.me.rights.includes('viewers');
  const mayGuests = !!live && live.me.rights.includes('guests') && live.maxGuests > 0;
  const door = useLiveData<LiveDoorQueue>(
    mayDoor && live.allow.watchRequests ? `/${id}/door/asked` : null,
    0,
    { liveId: id, of: 'door' },
  );
  const guests = useLiveData<LiveStageQueue>(mayGuests ? `/${id}/stage` : null, 0, {
    liveId: id,
    of: 'guests',
  });
  return { door, guests, count: (door.data?.asked.length ?? 0) + (guests.data?.asked.length ?? 0) };
}
export type Asking = ReturnType<typeof useAsking>;

/** The side of the broadcast: comments, questions, people, and the host's numbers. */
export function LivePanel({
  room,
  actions,
  asking,
  pulse,
  tab,
  onTab,
  onInvite,
  onGuests,
  onShare,
}: {
  room: LiveRoom;
  actions: CommentActions;
  asking: Asking;
  /** Only the host has it. */
  pulse?: LivePulse | null;
  tab: PanelTab;
  onTab: (t: PanelTab) => void;
  onInvite?: () => void;
  onGuests?: () => void;
  /** Only the host has numbers to share. */
  onShare?: (m: LiveMilestone) => void;
}) {
  const live = room.live!;
  const user = useAuth().session!.user;
  const { data: profile } = useNet<MyNetworkProfile>('/v1/network/me', ['profile']);
  const handle = profile?.handle ?? '';
  const me = React.useMemo(() => ({ userId: user.userId, handle }), [user.userId, handle]);
  const [replyTo, setReplyTo] = React.useState<LiveComment | null>(null);
  const [emojiFor, setEmojiFor] = React.useState<LiveComment | null>(null);
  const seen = React.useRef(room.comments.length);
  if (tab === 'chat') seen.current = room.comments.length;
  const unread = Math.max(0, room.comments.length - seen.current);
  const rights = live.me.rights;
  const tabs: { id: PanelTab; label: string; count?: number }[] = [
    { id: 'chat', label: 'Chat', count: unread },
    ...(live.allow.questions || rights.includes('questions')
      ? [{ id: 'questions' as const, label: 'Q&A' }]
      : []),
    ...(live.allow.audienceList || rights.includes('viewers') || asking.guests.data
      ? [{ id: 'people' as const, label: 'People', count: asking.count }]
      : []),
    ...(live.isHost ? [{ id: 'numbers' as const, label: 'Numbers' }] : []),
  ];
  const at = tabs.some((t) => t.id === tab) ? tab : 'chat';
  /** Named with @: the host, the people on screen, and whoever wrote something. */
  const people = React.useMemo(() => {
    const by = new Map<string, NetworkPerson>();
    for (const p of [
      live.host,
      ...live.stage.map((s) => s.person),
      ...[...room.comments].reverse().map((c) => c.author),
    ])
      if (p.userId !== user.userId && p.handle) by.set(p.userId, p);
    return [...by.values()];
  }, [live.host, live.stage, room.comments, user.userId]);
  return (
    <>
      <div
        className="flex shrink-0 gap-1 rounded-full bg-black/45 p-1 ring-1 ring-white/10 lg:bg-white/5"
        role="tablist"
        aria-label="Beside the broadcast"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={at === t.id}
            onClick={() => onTab(t.id)}
            className={cn(
              'flex min-w-0 flex-1 items-center justify-center gap-1 rounded-full px-1 py-1.5 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-white',
              at === t.id
                ? 'bg-white text-[#0b1220]'
                : 'text-white/85 hover:bg-white/15 hover:text-white',
            )}
            data-testid={`live-tab-${t.id}`}
          >
            <span className="truncate">{t.label}</span>
            {t.count ? (
              <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#F9A825] px-1 text-[11px] font-bold text-[#1b1200]">
                {t.count > 99 ? '99+' : t.count}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {at === 'chat' ? (
        <>
          <LiveComments
            room={room}
            me={me}
            actions={actions}
            onReply={setReplyTo}
            onAllEmoji={setEmojiFor}
            className="sc-live-fade min-h-0 flex-1"
          />
          <LiveComposer
            room={room}
            people={people}
            replyTo={replyTo}
            onReplyDone={() => setReplyTo(null)}
            emojiFor={emojiFor}
            onEmojiFor={setEmojiFor}
          />
        </>
      ) : (
        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain max-lg:rounded-2xl max-lg:bg-[#0b1020]/95 max-lg:p-3 [scrollbar-width:thin]"
          role="tabpanel"
        >
          {at === 'questions' ? (
            <QuestionsPanel live={live} className="h-full" />
          ) : at === 'people' ? (
            <People
              live={live}
              asking={asking}
              onHide={room.hide}
              onInvite={onInvite}
              onGuests={onGuests}
            />
          ) : (
            <Numbers live={live} pulse={pulse ?? null} onShare={onShare ?? (() => undefined)} />
          )}
        </div>
      )}
    </>
  );
}

function PersonRow({
  person,
  note,
  children,
}: {
  person: NetworkPerson;
  note: string;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-2 py-2">
      <Avatar
        name={person.displayName}
        src={person.avatarUrl}
        size="sm"
        profileId={person.userId}
      />
      <span className="min-w-24 flex-1">
        <span className="block truncate text-label text-text">{person.displayName}</span>
        <span className="block truncate text-meta text-text-muted">{note}</span>
      </span>
      {children ? <span className="flex flex-wrap gap-1.5">{children}</span> : null}
    </li>
  );
}

function Title({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="flex items-center gap-2 text-label font-semibold text-text [&_svg]:size-4">
      {children}
    </h3>
  );
}

/** Who asks to come in, who asks to come on screen, and who is watching. */
function People({
  live,
  asking,
  onHide,
  onInvite,
  onGuests,
}: {
  live: LiveView;
  asking: Asking;
  onHide: (id: string) => void;
  onInvite?: () => void;
  onGuests?: () => void;
}) {
  const api = useLiveApi();
  const { toast } = useToast();
  const me = useAuth().session!.user.userId;
  const manage = live.me.rights.includes('viewers');
  const { data, error, reload } = useLiveData<{ viewers: LiveViewer[] }>(
    live.allow.audienceList || manage ? `/${live.liveId}/viewers` : null,
    10_000,
  );
  const [busy, setBusy] = React.useState<string | null>(null);
  const run = async (id: string, path: string, body: object, after: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await api.req('POST', `/${live.liveId}/${path}/${id}`, body);
      await after();
    } catch (e) {
      toast({ title: liveError(e), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const act = (v: LiveViewer, action: string) =>
    void run(v.person.userId, 'viewers', { action }, async () => {
      if (action === 'remove' || action === 'block') onHide(v.person.userId);
      await reload();
    });
  const door = asking.door.data?.asked ?? [];
  const guests = asking.guests.data?.asked ?? [];
  const list = data?.viewers ?? [];
  return (
    <div className="space-y-4" data-testid="live-people-panel">
      {onInvite ? (
        <Button className="w-full" variant="secondary" onClick={onInvite}>
          <UserPlus /> Invite people to watch
        </Button>
      ) : null}
      {door.length ? (
        <section className="rounded-xl border border-[#F9A825]/50 bg-[#F9A825]/10 p-3">
          <Title>
            <DoorOpen aria-hidden /> Asking to watch
          </Title>
          <ul className="divide-y divide-border">
            {door.map(({ person }) => (
              <PersonRow
                key={person.userId}
                person={person}
                note={person.headline || person.organizationName || `@${person.handle}`}
              >
                {([true, false] as const).map((accept) => (
                  <Button
                    key={String(accept)}
                    size="sm"
                    variant={accept ? 'primary' : 'secondary'}
                    disabled={busy === person.userId}
                    onClick={() =>
                      void run(person.userId, 'door', { accept }, async () => {
                        await Promise.all([asking.door.reload(), reload()]);
                      })
                    }
                    data-testid={accept ? 'live-door-accept' : 'live-door-decline'}
                  >
                    {accept ? 'Let in' : 'Decline'}
                  </Button>
                ))}
              </PersonRow>
            ))}
          </ul>
        </section>
      ) : null}
      {guests.length ? (
        <section className="rounded-xl border border-border bg-surface-raised p-3">
          <Title>
            <Hand aria-hidden /> Asking to come on screen
          </Title>
          <ul className="divide-y divide-border">
            {guests.map(({ person }) => (
              <PersonRow key={person.userId} person={person} note={`@${person.handle}`}>
                <Button
                  size="sm"
                  disabled={busy === person.userId || !asking.guests.data?.places}
                  onClick={() =>
                    void run(person.userId, 'stage', { action: 'accept' }, asking.guests.reload)
                  }
                >
                  Bring on
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy === person.userId}
                  onClick={() =>
                    void run(person.userId, 'stage', { action: 'reject' }, asking.guests.reload)
                  }
                >
                  Decline
                </Button>
              </PersonRow>
            ))}
          </ul>
        </section>
      ) : null}
      {onGuests && asking.guests.data ? (
        <Button className="w-full" variant="outline" size="sm" onClick={onGuests}>
          Guests and moderators
        </Button>
      ) : null}
      <section>
        <Title>{liveCount(live.viewers)} watching now</Title>
        {error ? <p className="py-2 text-label text-danger">{error}</p> : null}
        {data && !list.length ? (
          <p className="py-4 text-center text-label font-normal text-text-muted">
            Nobody has joined yet.
          </p>
        ) : null}
        <ul className="divide-y divide-border">
          {list.map((v) => (
            <PersonRow
              key={v.person.userId}
              person={v.person}
              note={
                v.removed
                  ? 'Removed'
                  : v.mutedUntil
                    ? 'Comments stopped'
                    : v.online
                      ? 'Watching'
                      : 'Left'
              }
            >
              {!manage || v.person.userId === me ? null : (
                <>
                  {(v.removed
                    ? [['Let back in', 'let_back']]
                    : [
                        [
                          v.mutedUntil ? 'Allow comments' : 'Stop comments',
                          v.mutedUntil ? 'unmute' : 'mute',
                        ],
                        ['Remove', 'remove'],
                        ...(live.isHost ? [['Block', 'block']] : []),
                      ]
                  ).map(([label, action]) => (
                    <Button
                      key={action}
                      size="sm"
                      variant={action === 'block' ? 'ghost' : 'secondary'}
                      className={action === 'block' ? 'text-danger' : undefined}
                      disabled={busy === v.person.userId}
                      onClick={() => act(v, action!)}
                    >
                      {label}
                    </Button>
                  ))}
                </>
              )}
            </PersonRow>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** People watching at each minute, as a filled line. */
function Spark({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const x = (i: number) => (values.length > 1 ? (i / (values.length - 1)) * 300 : 0);
  const y = (v: number) => 66 - (v / max) * 58;
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`);
  return (
    <svg
      viewBox="0 0 300 70"
      preserveAspectRatio="none"
      className="h-20 w-full text-accent"
      role="img"
      aria-label={`People watching each minute, at most ${max}`}
    >
      <path d={`${line.join('')}L300 70L0 70Z`} fill="currentColor" opacity="0.18" />
      <path
        d={line.join('')}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function Numbers({
  live,
  pulse: p,
  onShare,
}: {
  live: LiveView;
  pulse: LivePulse | null;
  onShare: (m: LiveMilestone) => void;
}) {
  const seconds = useSince(live.startedAt);
  if (!p) return <div className="h-48 animate-pulse rounded-xl bg-surface-raised" role="status" />;
  const reached = pulseMilestones(p, seconds);
  return (
    <div className="space-y-4" data-testid="live-numbers">
      <dl className="grid grid-cols-3 gap-2">
        {[
          ['Watching', liveCount(live.viewers)],
          ['Most at once', liveCount(p.peakViewers)],
          ['Came by', liveCount(p.uniqueViewers)],
          ['Comments', liveCount(p.comments)],
          ['Reactions', liveCount(p.reactionTotal)],
          ['New followers', liveCount(p.newFollowers)],
          ['Stay on average', liveDuration(p.averageWatchSeconds)],
          ['Questions', liveCount(p.questions)],
          ['Time live', liveDuration(seconds)],
        ].map(([label, value]) => (
          <div
            key={label}
            className="flex flex-col-reverse justify-end rounded-xl bg-surface-raised px-2.5 py-2"
          >
            <dt className="text-[11px] leading-tight text-text-muted">{label}</dt>
            <dd className="text-[17px] font-bold text-text tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {p.timeline.length > 1 ? (
        <section>
          <Title>Viewers over time</Title>
          <Spark values={p.timeline} />
        </section>
      ) : null}
      {p.reactionTotal ? (
        <section className="space-y-2">
          <Title>Reactions</Title>
          <ReactionChips list={liveTopReactions(p.reactions, 8)} />
        </section>
      ) : null}
      {p.fans.length ? (
        <section>
          <Title>Most active</Title>
          <ol className="divide-y divide-border">
            {p.fans.map((f, i) => (
              <PersonRow
                key={f.person.userId}
                person={f.person}
                note={`${liveCount(f.comments)} ${f.comments === 1 ? 'comment' : 'comments'}, ${liveCount(f.taps)} ${f.taps === 1 ? 'reaction' : 'reactions'}`}
              >
                <span aria-hidden className="text-[18px]">
                  {['🥇', '🥈', '🥉'][i] ?? ''}
                </span>
              </PersonRow>
            ))}
          </ol>
        </section>
      ) : null}
      {reached.length ? (
        <section className="space-y-2">
          <Title>Reached in this broadcast</Title>
          <ul className="space-y-1.5">
            {reached.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => onShare(m)}
                  className="flex w-full items-center gap-2.5 rounded-xl bg-surface-raised px-3 py-2 text-start hover:ring-1 hover:ring-accent focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <span aria-hidden className="text-[20px]">
                    {m.emoji}
                  </span>
                  <span className="min-w-0 flex-1 text-label text-text">{m.title}</span>
                  <span className="text-meta font-semibold text-accent">Share</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export const pulseMilestones = (p: LivePulse, seconds: number): LiveMilestone[] =>
  liveMilestones({ ...p, durationSeconds: seconds });
