'use client';
import * as React from 'react';
import {
  CircleDashed,
  CloudOff,
  Copy,
  Newspaper,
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
import { StatusComposer, StatusRail, StatusRingLegend, StatusViewer, onOpenStatus } from './status';
import { PersonLine, Section } from './ui';
import { DashPanel, EmptyLine, Rise, Stagger } from '../home/dashboard';
import { HeroButton, MoodHero, moodVars, useHomeLook } from '../home/mood-hero';
import {
  FeedSection,
  GrowthTeaser,
  Icon3D,
  QuickNav,
  SocialStats,
  useHomeSummary,
  type PeopleListKind,
  type QuickTarget,
} from '../home/social-overview';
import { FeatureHelp } from '../feature-help';
import { BirthdayTakeover } from '../celebrations/birthday-page';
import { BirthdaysTodayCard } from '../celebrations/celebrations-screen';

/**
 * Personal home (SampConnect Network): the mood hero (live clock, greeting, your photo and
 * mood), connection and follower cards that open the right lists, status and stories, the
 * newest posts with Explore Feed, a short growth teaser and shortcuts. No activity timeline
 * (Kunal: it made Home messy); notifications keep their own screen. Same design as the work
 * Home so both accounts feel like one app (docs/home.md).
 */
export function NetworkHome({
  onGo,
  onMessage,
  unreadTotal = 0,
  notifications = null,
  onOpenMessages,
  onOpenBirthday,
  onOpenList,
  onNavigate,
}: {
  onGo: (m: 'people' | 'communities') => void;
  onMessage: (userId: string) => void;
  unreadTotal?: number;
  notifications?: Notification[] | null;
  onOpenNotification?: (n: Notification) => void;
  onOpenMessages?: () => void;
  onOpenBirthday?: (userId: string) => void;
  /** Opens your connections, followers, following or requests list. */
  onOpenList: (kind: PeopleListKind) => void;
  /** Opens another part of the app (quick shortcuts, profile, feed, insights). */
  onNavigate: (to: QuickTarget) => void;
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
  const { data: req } = useNet<{ incoming: ConnectionRequest[] }>('/v1/network/requests', [
    'requests',
  ]);
  const { data: communities } = useNet<Community[]>('/v1/network/communities', ['communities']);
  const { data: feed } = useNet<StatusFeed>('/v1/network/statuses', ['statuses']);
  const { data: summary } = useHomeSummary();
  feedRef.current = feed;
  const net = useNetwork();
  const look = useHomeLook();
  const { toast } = useToast();

  const newStatuses = feed ? feed.people.reduce((n, p) => n + p.unseen, 0) : null;
  const unreadNotes = (notifications ?? []).filter((n) => !n.readAt).length;
  const chips = [
    unreadTotal ? { label: `💬 ${unreadTotal} unread`, onClick: onOpenMessages } : null,
    newStatuses
      ? {
          label: `⭕ ${newStatuses} new status${newStatuses === 1 ? '' : 'es'}`,
          onClick: () => {
            const first = feed?.people.find((p) => p.unseen);
            if (first) setViewing(first.person.userId);
          },
        }
      : null,
    unreadNotes
      ? {
          label: `🔔 ${unreadNotes} notification${unreadNotes === 1 ? '' : 's'}`,
          onClick: () => onNavigate('notifications'),
        }
      : null,
  ].filter((x): x is { label: string; onClick: () => void } => !!x);
  const copyId = () =>
    me &&
    void navigator.clipboard
      ?.writeText(`@${me.handle}`)
      .then(() => toast({ title: 'Connect ID copied', tone: 'success' }));

  return (
    <main
      className="min-w-0 flex-1 overflow-y-auto pb-20 md:pb-0"
      data-testid="network-home"
      style={moodVars(look.theme)}
    >
      <Stagger className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 sm:px-8 sm:py-8">
        <BirthdayTakeover />
        {onOpenBirthday ? <BirthdaysTodayCard onOpen={onOpenBirthday} /> : null}
        <Rise>
          <MoodHero
            look={look}
            name={look.profile.data?.displayName ?? me?.displayName ?? 'there'}
            avatarSrc={look.profile.data?.avatarUrl ?? me?.avatarUrl ?? summary?.profile?.avatarUrl}
            context={me ? `@${me.handle}${me.headline ? ` · ${me.headline}` : ''}` : 'SampConnect'}
            summary={chips}
            offline={!net.online}
            help={<FeatureHelp id="network" />}
            onOpenProfile={() => onNavigate('profile')}
            actions={
              <>
                <HeroButton onClick={() => setComposing(true)}>
                  <Sparkles /> New status
                </HeroButton>
                <HeroButton onClick={() => onNavigate('feed')}>
                  <Newspaper /> Explore Feed
                </HeroButton>
                <HeroButton onClick={() => onGo('people')}>
                  <UserPlus /> Find people
                </HeroButton>
                {me ? (
                  <HeroButton onClick={copyId} aria-label="Copy Connect ID">
                    <Copy /> @{me.handle}
                  </HeroButton>
                ) : null}
              </>
            }
          />
        </Rise>

        <SocialStats
          summary={summary}
          onOpenList={onOpenList}
          onOpenInsights={() => onNavigate('insights')}
        />

        <Rise>
          <section
            className="rounded-3xl border border-border bg-surface p-4 shadow-sm"
            data-testid="home-stories"
          >
            <div className="mb-2 flex items-center gap-2.5 px-1">
              <Icon3D icon={CircleDashed} from="#C026D3" to="#F59E0B" size="sm" />
              <h2 className="text-label text-text">Status & stories</h2>
              <FeatureHelp id="status-updates" size="sm" />
              {newStatuses ? (
                <span className="rounded-full bg-[#C026D3] px-1.5 text-meta font-medium tabular-nums text-white">
                  {newStatuses} new
                </span>
              ) : null}
            </div>
            <StatusRail onOpen={setViewing} onCompose={() => setComposing(true)} />
            <div className="mt-3 border-t border-border pt-3">
              <StatusRingLegend />
            </div>
          </section>
        </Rise>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-5">
            <FeedSection onExplore={() => onNavigate('feed')} meId={summary?.profile?.userId} />
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <GrowthTeaser summary={summary} onOpenInsights={() => onNavigate('insights')} />
            {req?.incoming.length ? (
              <DashPanel
                section="network"
                icon={UserPlus}
                title="Requests waiting for you"
                count={req.incoming.length}
                action={{ label: 'See all', run: () => onOpenList('requests') }}
              >
                {req.incoming.slice(0, 4).map((r) => (
                  <div key={r.requestId} className="flex items-center gap-3 rounded-md px-2 py-2">
                    <div className="min-w-0 flex-1">
                      <PersonLine person={r.person} />
                    </div>
                    <Button size="sm" onClick={() => onOpenList('requests')}>
                      Review
                    </Button>
                  </div>
                ))}
              </DashPanel>
            ) : null}
            <QuickNav
              onGo={onNavigate}
              hide={['meetings']}
              counts={{ messages: unreadTotal, notifications: unreadNotes }}
            />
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
