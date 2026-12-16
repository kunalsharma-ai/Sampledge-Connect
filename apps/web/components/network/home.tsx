'use client';
import * as React from 'react';
import {
  CloudOff,
  Copy,
  MessagesSquare,
  Newspaper,
  RotateCcw,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { MyNetworkProfile, Notification, StatusFeed } from '@sampledge/contracts';
import { Button, useToast } from '@sampledge/ui';
import { useNet, useNetwork, useNetworkOutbox } from '@/lib/network';
import type { NotificationsApi } from '@/lib/notifications';
import { StatusComposer, StatusViewer, onOpenStatus } from './status';
import { Section } from './ui';
import { SectionIcon } from '../home/dashboard';
import { HeroButton, MoodHero, moodVars, useHomeLook } from '../home/mood-hero';
import { useHomeSummary, type PeopleListKind, type QuickTarget } from '../home/social-overview';
import {
  AttentionCard,
  CatchUpCard,
  HomeBlock,
  HomeGrid,
  NetworkCard,
  UpcomingCard,
  notificationItems,
  requestItems,
  scrollToAttention,
  upcomingFrom,
  useBirthdayItems,
} from '../home/home-dashboard';
import { FeatureHelp } from '../feature-help';

/**
 * Personal home (SampConnect Network), same layout as the work Home (docs/home.md): welcome,
 * Needs you (birthdays, requests, mentions; done items leave on their own), Catch up (new
 * statuses and posts), Coming up (birthdays) and Your network. No activity timeline (Kunal).
 */
export function NetworkHome({
  onGo,
  onMessage,
  unreadTotal = 0,
  notifications = null,
  onOpenNotification,
  onOpenMessages,
  onOpenBirthday,
  onOpenList,
  onNavigate,
}: {
  onGo: (m: 'people' | 'communities') => void;
  onMessage: (userId: string) => void;
  unreadTotal?: number;
  notifications?: NotificationsApi | null;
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
  const { data: feed } = useNet<StatusFeed>('/v1/network/statuses', ['statuses']);
  const { data: summary } = useHomeSummary();
  feedRef.current = feed;
  const net = useNetwork();
  const look = useHomeLook();
  const { toast } = useToast();
  const myId = me?.userId ?? summary?.profile?.userId ?? '';

  const birthdays = useBirthdayItems({
    me: myId,
    look,
    notifications,
    onOpenBirthday,
  });
  const attention = [
    ...birthdays.items,
    ...requestItems(summary, onOpenList),
    ...notificationItems(notifications, {
      me: myId,
      nameOf: (n) => ({ name: n.actorName ?? 'Someone', src: n.actorAvatarUrl }),
      onOpen: (n) => onOpenNotification?.(n),
    }),
  ];
  const upcoming = upcomingFrom({
    birthdays: birthdays.soon,
    formatTime: (iso) =>
      new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    onOpenBirthday,
  });

  const statuses = summary?.updates?.statuses;
  const posts = summary?.updates?.posts;
  const extras = [
    ...(statuses?.unseen
      ? [
          {
            key: 'statuses',
            icon: <SectionIcon section="statuses" icon={Sparkles} />,
            title: `${statuses.unseen} new status${statuses.unseen === 1 ? '' : 'es'}`,
            detail: statuses.people
              .filter((x) => x.unseen)
              .slice(0, 3)
              .map((x) => x.displayName)
              .join(', '),
            run: () => {
              const first = feed?.people.find((x) => x.unseen);
              if (first) setViewing(first.person.userId);
            },
          },
        ]
      : []),
    ...(posts?.count
      ? [
          {
            key: 'posts',
            icon: <SectionIcon section="statuses" icon={Newspaper} />,
            title: `${posts.count} new post${posts.count === 1 ? '' : 's'} in your feed`,
            detail: posts.people
              .slice(0, 3)
              .map((x) => x.displayName)
              .join(', '),
            run: () => onNavigate('feed'),
          },
        ]
      : []),
    ...(unreadTotal
      ? [
          {
            key: 'chats',
            icon: <SectionIcon section="messages" icon={MessagesSquare} />,
            title: `${unreadTotal} unread message${unreadTotal === 1 ? '' : 's'}`,
            detail: 'Open Messages to catch up',
            run: () => onOpenMessages?.(),
          },
        ]
      : []),
  ];
  const needs = attention.length;
  const chips = [
    needs
      ? { label: `🎯 ${needs} need${needs === 1 ? 's' : ''} you`, onClick: scrollToAttention }
      : { label: '✅ All caught up' },
    unreadTotal ? { label: `💬 ${unreadTotal} unread`, onClick: onOpenMessages } : null,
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
      <HomeGrid className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-5 sm:gap-5 sm:px-6 sm:py-7 lg:px-8">
        <HomeBlock>
          <MoodHero
            look={look}
            name={look.profile.data?.displayName ?? me?.displayName ?? 'there'}
            avatarSrc={look.profile.data?.avatarUrl ?? me?.avatarUrl ?? summary?.profile?.avatarUrl}
            context={me ? `@${me.handle}` : 'SampConnect'}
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
                  <Newspaper /> Feed
                </HeroButton>
                <HeroButton onClick={() => onGo('people')}>
                  <UserPlus /> Find people
                </HeroButton>
                <HeroButton onClick={() => onGo('communities')}>
                  <Users /> Communities
                </HeroButton>
                {me ? (
                  <HeroButton onClick={copyId} aria-label="Copy Connect ID">
                    <Copy /> @{me.handle}
                  </HeroButton>
                ) : null}
              </>
            }
          />
        </HomeBlock>

        <div className="grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
            <HomeBlock>
              <AttentionCard items={attention} loading={birthdays.loading && !summary} />
            </HomeBlock>
            <HomeBlock>
              <CatchUpCard chats={[]} extras={extras} onOpenMessages={onOpenMessages} />
            </HomeBlock>
          </div>
          <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
            <HomeBlock>
              <UpcomingCard entries={upcoming} emptyText="No birthdays in the next 7 days." />
            </HomeBlock>
            <HomeBlock>
              <NetworkCard
                summary={summary}
                onOpenList={onOpenList}
                onOpenInsights={() => onNavigate('insights')}
              />
            </HomeBlock>
            <PendingActions />
          </div>
        </div>
      </HomeGrid>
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
