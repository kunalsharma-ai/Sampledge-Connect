'use client';
import * as React from 'react';
import {
  Activity,
  Bell,
  CircleDashed,
  CloudOff,
  Copy,
  MessagesSquare,
  RotateCcw,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  Community,
  ConnectionRequest,
  MyNetworkProfile,
  Notification,
  StatusFeed,
} from '@sampledge/contracts';
import { Badge, Button, useToast } from '@sampledge/ui';
import { useNet, useNetwork, useNetworkOutbox } from '@/lib/network';
import { sectionGradient } from '@sampledge/design-tokens';
import { StatusComposer, StatusRail, StatusRingLegend, StatusViewer, onOpenStatus } from './status';
import { PersonLine, Section } from './ui';
import { avatarUrl, relativeShort } from '../workspace/helpers';
import { useProfileViewer } from '../profile/profile-viewer';
import {
  CountUp,
  DashPanel,
  EmptyLine,
  HomeHero,
  LoadingLines,
  Rise,
  Stagger,
  StatTile,
  TimelineRow,
} from '../home/dashboard';
import { FeatureHelp } from '../feature-help';
import { BirthdayTakeover } from '../celebrations/birthday-page';
import { BirthdaysTodayCard } from '../celebrations/celebrations-screen';

/**
 * Personal home (SampConnect Network): greeting, your profile at a glance, animated counters,
 * status updates, what happened (requests, follows, messages), requests and communities.
 * Same dashboard design as the work Home so both accounts feel like one app.
 */
export function NetworkHome({
  onGo,
  onMessage,
  unreadTotal = 0,
  notifications = null,
  onOpenNotification,
  onOpenMessages,
  onOpenBirthday,
}: {
  onGo: (m: 'people' | 'communities') => void;
  onMessage: (userId: string) => void;
  unreadTotal?: number;
  notifications?: Notification[] | null;
  onOpenNotification?: (n: Notification) => void;
  onOpenMessages?: () => void;
  onOpenBirthday?: (userId: string) => void;
}) {
  const [viewing, setViewing] = React.useState<string | null>(null);
  const [composing, setComposing] = React.useState(false);
  // A status notification (bell, pop-up) opens the viewer here.
  const feedRef = React.useRef<StatusFeed | undefined>(undefined);
  React.useEffect(
    () =>
      onOpenStatus(({ authorId, statusId }) => {
        const f = feedRef.current;
        const owner = statusId
          ? f?.mine.some((x) => x.statusId === statusId)
            ? f.mine[0]!.author.userId
            : f?.people.find((p) => p.statuses.some((x) => x.statusId === statusId))?.person.userId
          : undefined;
        setViewing(owner ?? authorId);
      }),
    [],
  );
  const { data: me } = useNet<MyNetworkProfile>('/v1/network/me', ['profile']);
  const viewer = useProfileViewer();
  const { data: req } = useNet<{ incoming: ConnectionRequest[] }>('/v1/network/requests', [
    'requests',
  ]);
  const { data: communities } = useNet<Community[]>('/v1/network/communities', ['communities']);
  const { data: feed } = useNet<StatusFeed>('/v1/network/statuses', ['statuses']);
  feedRef.current = feed;
  const net = useNetwork();
  const { toast } = useToast();
  const [now] = React.useState(() => new Date());

  const newStatuses = feed ? feed.people.reduce((n, p) => n + p.unseen, 0) : null;
  const requests = req ? req.incoming.length : null;
  const summary = [
    unreadTotal ? `${unreadTotal} unread message${unreadTotal === 1 ? '' : 's'}` : null,
    newStatuses ? `${newStatuses} new status update${newStatuses === 1 ? '' : 's'}` : null,
    requests ? `${requests} connection request${requests === 1 ? '' : 's'}` : null,
  ].filter((x): x is string => !!x);
  const activity = (notifications ?? []).slice(0, 8);
  const copyId = () =>
    me &&
    void navigator.clipboard
      ?.writeText(`@${me.handle}`)
      .then(() => toast({ title: 'Connect ID copied', tone: 'success' }));

  return (
    <main className="min-w-0 flex-1 overflow-y-auto pb-20 md:pb-0" data-testid="network-home">
      <Stagger className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 sm:px-8 sm:py-8">
        <BirthdayTakeover />
        {onOpenBirthday ? <BirthdaysTodayCard onOpen={onOpenBirthday} /> : null}
        <Rise>
          <HomeHero
            name={me?.displayName ?? 'there'}
            avatarSrc={avatarUrl(me?.avatarUrl) ?? undefined}
            onAvatarClick={me ? () => viewer.openProfile(me.userId) : undefined}
            context={`${now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}${me ? ` · @${me.handle}` : ''}`}
            statusLine={me?.headline || null}
            summary={summary}
            offline={!net.online}
            help={<FeatureHelp id="network" />}
            actions={
              <>
                <Button size="sm" onClick={() => setComposing(true)}>
                  <Sparkles /> New status
                </Button>
                <Button size="sm" variant="secondary" onClick={() => onGo('people')}>
                  <UserPlus /> Find people
                </Button>
                {me ? (
                  <Button size="sm" variant="ghost" onClick={copyId} aria-label="Copy Connect ID">
                    <Copy /> @{me.handle}
                  </Button>
                ) : null}
              </>
            }
          />
        </Rise>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile
            section="messages"
            icon={MessagesSquare}
            label="Unread messages"
            value={unreadTotal}
            sub={unreadTotal ? 'from your connections' : 'All read'}
            onClick={onOpenMessages}
          />
          <StatTile
            section="statuses"
            icon={CircleDashed}
            label="New status updates"
            value={newStatuses}
            sub={feed ? `${feed.people.length} people sharing` : 'Loading'}
            onClick={() => {
              const first = feed?.people.find((p) => p.unseen) ?? feed?.people[0];
              if (first) setViewing(first.person.userId);
            }}
          />
          <StatTile
            section="network"
            icon={UserPlus}
            label="Connection requests"
            value={requests}
            sub={requests ? 'waiting for you' : 'None waiting'}
            onClick={() => onGo('people')}
          />
          <StatTile
            section="communities"
            icon={Users}
            label="Connections"
            value={me ? me.counts.connections : null}
            sub={
              me
                ? `${me.counts.followers} follower${me.counts.followers === 1 ? '' : 's'} · ${me.counts.following} following`
                : ''
            }
            onClick={() => onGo('people')}
          />
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
          <div className="flex min-w-0 flex-col gap-5">
            <DashPanel
              section="statuses"
              icon={CircleDashed}
              title="Status updates"
              count={newStatuses ?? undefined}
              help={<FeatureHelp id="status-updates" size="sm" />}
            >
              <StatusRail onOpen={setViewing} onCompose={() => setComposing(true)} />
              <div className="mt-3 border-t border-border pt-3">
                <StatusRingLegend />
              </div>
            </DashPanel>
            <DashPanel
              section="notifications"
              icon={Activity}
              title="Activity"
              count={activity.filter((n) => !n.readAt).length}
              testId="network-activity"
            >
              {notifications === null ? (
                <LoadingLines />
              ) : activity.length === 0 ? (
                <EmptyLine text="Nothing new from your connections yet." icon={Sparkles} />
              ) : (
                <ul className="flex flex-col">
                  {activity.map((n) => {
                    const x = n as Notification & { actorName?: string | null };
                    return (
                      <TimelineRow
                        key={n.notificationId}
                        section={String(n.kind) === 'message' ? 'messages' : 'network'}
                        icon={NET_ICON[n.kind] ?? Bell}
                        title={
                          <>
                            <span className="font-medium">{x.actorName ?? 'Someone'}</span>{' '}
                            <span className="font-normal text-text-muted">
                              {NET_VERB[n.kind] ?? 'sent you an update'}
                            </span>
                          </>
                        }
                        detail={n.preview}
                        when={relativeShort(n.createdAt)}
                        unread={!n.readAt}
                        onClick={() => onOpenNotification?.(n)}
                      />
                    );
                  })}
                </ul>
              )}
            </DashPanel>
            <DashPanel
              section="network"
              icon={UserPlus}
              title="Requests waiting for you"
              count={requests ?? undefined}
              action={{ label: 'See all', run: () => onGo('people') }}
            >
              {req?.incoming.length ? (
                req.incoming.slice(0, 4).map((r) => (
                  <div key={r.requestId} className="flex items-center gap-3 rounded-md px-2 py-2">
                    <div className="min-w-0 flex-1">
                      <PersonLine person={r.person} />
                    </div>
                    <Button size="sm" onClick={() => onGo('people')}>
                      Review
                    </Button>
                  </div>
                ))
              ) : (
                <EmptyLine text="No requests right now." />
              )}
            </DashPanel>
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            {me ? (
              <Rise>
                <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-md">
                  <div className="h-16" style={{ background: sectionGradient('network', 120) }} />
                  <div className="p-4">
                    <PersonLine person={me} size="lg" />
                    <div className="mt-3 flex items-center gap-2 rounded-lg border border-border bg-surface-raised px-3 py-2">
                      <span className="text-meta text-text-subtle">Connect ID</span>
                      <span className="min-w-0 flex-1 truncate text-label text-text">
                        @{me.handle}
                      </span>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Copy Connect ID"
                        onClick={copyId}
                      >
                        <Copy />
                      </Button>
                    </div>
                    <div className="mt-3 grid grid-cols-3 text-center">
                      {(['connections', 'followers', 'following'] as const).map((k) => (
                        <div key={k}>
                          <CountUp value={me.counts[k]} className="block text-h3 text-text" />
                          <p className="text-meta capitalize text-text-subtle">{k}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              </Rise>
            ) : null}
            <DashPanel
              section="communities"
              icon={Users}
              title="Your communities"
              action={{ label: 'Open', run: () => onGo('communities') }}
            >
              {communities?.length ? (
                communities.slice(0, 5).map((c) => (
                  <button
                    key={c.communityId}
                    onClick={() => onGo('communities')}
                    className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-surface-raised"
                  >
                    <span
                      className="grid size-9 place-items-center rounded-xl text-label text-white"
                      style={{ background: c.avatarColor }}
                    >
                      {c.name.slice(0, 1)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-label text-text">{c.name}</span>
                    <Badge>
                      <Users className="size-3" /> {c.memberCount}
                    </Badge>
                  </button>
                ))
              ) : (
                <EmptyLine
                  text="Join or create a community for your industry, clients or friends."
                  icon={Sparkles}
                />
              )}
            </DashPanel>
            <PendingActions />
          </div>
        </div>
      </Stagger>
      <StatusComposer open={composing} onOpenChange={setComposing} />
      <StatusViewer authorId={viewing} onClose={() => setViewing(null)} onReplied={onMessage} />
    </main>
  );
}

const NET_ICON: Record<string, typeof Users> = {
  request: UserPlus,
  connected: Users,
  follow: UserPlus,
  message: MessagesSquare,
  mention: MessagesSquare,
  reply: MessagesSquare,
};
const NET_VERB: Record<string, string> = {
  request: 'wants to connect',
  connected: 'accepted your request',
  follow: 'started following you',
  message: 'messaged you',
  mention: 'mentioned you',
  reply: 'replied to you',
};

/** What's waiting to be sent from this device (offline queue), with retry and discard. */
function PendingActions() {
  const outbox = useNetworkOutbox();
  const net = useNetwork();
  if (!outbox.length) return null;
  return (
    <Section title={`Waiting to sync · ${outbox.length}`}>
      {outbox.map((a) => (
        <div key={a.id} className="flex items-center gap-2 rounded-md px-2 py-2">
          <CloudOff className="size-4 shrink-0 text-warning" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-label text-text">{a.label}</p>
            <p className="truncate text-meta text-text-subtle">
              {a.state === 'failed'
                ? `Not sent: ${a.lastError}`
                : net.online
                  ? 'Sending…'
                  : 'Sends when you’re back online'}
            </p>
          </div>
          {a.state === 'failed' ? (
            <>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Retry"
                onClick={() => void net.retry(a.id)}
              >
                <RotateCcw />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Discard"
                onClick={() => void net.discard(a.id)}
              >
                <Trash2 />
              </Button>
            </>
          ) : null}
        </div>
      ))}
    </Section>
  );
}
