import { TeamPulseCard } from '../../components/team/TeamPulseCard';
import { Ionicons } from '@expo/vector-icons';
import type { ConnectionRequest, MyNetworkProfile } from '@sampledge/contracts';
import { SECTION_COLORS, type SectionId } from '@sampledge/design-tokens';
import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { PersonAvatar } from '../../components/Avatar';
import { ConnectivityBanner } from '../../components/Connectivity';
import { Screen } from '../../components/Screen';
import { StatusStrip } from '../../components/StatusStrip';
import { PostCard } from '../../components/posts/PostCard';
import { POSTS } from '../../lib/posts';
import { usePostFeed } from '../../state/usePosts';
import type { FeedItem as PostFeedItem } from '@sampledge/contracts';
import { BirthdaysTodayCard, BirthdayTakeover } from '../../components/Celebrations';
import { Text } from '../../components/Text';
import { isUnjoinedChannel } from '../../lib/access';
import { createActionsFor, openCreateSheet } from '../../lib/createActions';
import { withPendingRequests } from '../../lib/network';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { useConversations, useMeetings, useNotifications, useNow } from '../../state/hooks';
import { useInNetwork, useNet, useNetPending } from '../../state/useNetwork';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { AppHeader, HeaderButton } from '../../ui/AppHeader';
import { EmptyState } from '../../ui/EmptyState';
import { GradientIcon } from '../../ui/GradientIcon';
import { PressableScale } from '../../ui/PressableScale';
import { Rise } from '../../components/home/Dashboard';
import {
  ExploreFeedCard,
  GrowthCard,
  JoinNetworkCard,
  MoodHero,
  SocialStats,
  WhatsNewCard,
  useHomeLook,
  useHomeSummary,
} from '../../components/home/MoodHome';

/** Home's feed is posts only: no activity log on Home (Kunal); that lives in Notifications. */
type FeedItem = { kind: 'post'; at: string; post: PostFeedItem };

/**
 * Home: stories along the top, the mood hero (live clock, greeting, your photo and mood), your
 * connections/followers at a glance with Explore Feed and a growth teaser, a "What's
 * happening?" prompt, then the newest posts. Activity lives in Notifications (docs/home.md).
 */
export default function HomeFeed() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { session, sessionState, engineState, space: where } = useApp();
  const { engine, selfId } = useWorkspace();
  const network = useInNetwork();
  const demo = sessionState === 'demo';
  const { conversations } = useConversations();
  const notes = useNotifications();
  const now = useNow();
  const pending = useNetPending();
  const me = useNet<MyNetworkProfile>(demo ? null : '/v1/network/me');
  const req = useNet<{ incoming: ConnectionRequest[]; outgoing: ConnectionRequest[] }>(
    network ? '/v1/network/requests' : null,
  );
  const incoming = req.data ? withPendingRequests(req.data, pending).incoming : [];
  const win = useMemo(
    () => ({
      from: new Date(Date.now() - 60 * 60_000).toISOString(),
      to: new Date(Date.now() + 86_400_000).toISOString(),
    }),
    [],
  );
  const { meetings } = useMeetings(win.from, win.to);
  const [refreshing, setRefreshing] = useState(false);

  const joined = conversations.filter((x) => !isUnjoinedChannel(x));
  const unreadConvs = joined.filter((x) => x.unread > 0);
  const unread = unreadConvs.reduce((n, x) => n + x.unread, 0);
  const forYou = notes.items.filter((n) => !n.readAt).length;
  const meetingsToday = network
    ? 0
    : meetings.filter(
        (m) =>
          m.status === 'scheduled' &&
          Date.parse(m.endsAt) > now &&
          new Date(m.startsAt).toDateString() === new Date(now).toDateString(),
      ).length;

  // Posts from people you follow (and your own), newest first. The offline demo has none.
  const posts = usePostFeed(demo ? null : `${POSTS}/feed`);
  // Home shows posts only: the activity list made Home messy (Kunal); it lives in Notifications.
  const feed = useMemo<FeedItem[]>(
    () =>
      posts.items.slice(0, 15).map((p) => ({
        kind: 'post' as const,
        at: p.repostedAt ?? p.post.publishAt ?? p.post.createdAt,
        post: p,
      })),
    [posts.items],
  );
  const look = useHomeLook();
  const summary = useHomeSummary(!demo);
  const linked = summary.data?.linked ?? false;
  const fresh = feed.filter(
    (x) =>
      x.kind === 'post' &&
      x.post.post.author.userId !== summary.data?.profile?.userId &&
      Date.parse(x.at) > now - 86_400_000,
  ).length;

  const name = demo ? 'Demo user' : (me.data?.displayName ?? session?.user.displayName ?? 'You');
  const quick = createActionsFor(where, demo).filter((a) => a.quick);
  const refresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        engine.refreshNotifications(),
        req.reload(),
        me.reload(),
        summary.reload(),
      ]);
    } catch {
      // Offline: the cached feed stays.
    } finally {
      setRefreshing(false);
    }
  };

  const day: {
    key: string;
    section: SectionId;
    icon: keyof typeof Ionicons.glyphMap;
    n: number;
    label: string;
    href: Href;
  }[] = [
    {
      key: 'unread',
      section: 'messages',
      icon: 'chatbubbles',
      n: unread,
      label: 'Unread',
      href: '/messages',
    },
    {
      key: 'you',
      section: 'notifications',
      icon: 'at',
      n: forYou,
      label: 'For you',
      href: '/activity',
    },
    ...(network
      ? [
          {
            key: 'req',
            section: 'network' as const,
            icon: 'person-add' as const,
            n: incoming.length,
            label: 'Requests',
            href: '/people' as Href,
          },
        ]
      : [
          {
            key: 'meet',
            section: 'meetings' as const,
            icon: 'videocam' as const,
            n: meetingsToday,
            label: 'Meetings today',
            href: '/calendar' as Href,
          },
        ]),
  ];

  const header = (
    <View style={{ gap: space.md }}>
      <ConnectivityBanner />
      {!demo ? (
        <Rise index={0}>
          <View style={[styles.stories, { borderBottomColor: c.border }]}>
            <StatusStrip me={me.data ?? null} />
          </View>
        </Rise>
      ) : null}
      <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
        <BirthdayTakeover />
        <BirthdaysTodayCard />
      </View>

      <Rise index={1} style={{ paddingHorizontal: space.lg }}>
        <MoodHero
          look={look}
          name={look.profile?.displayName ?? name}
          context={me.data ? `@${me.data.handle}` : (session?.tenant.name ?? 'SampConnect')}
          chips={[
            ...(unread ? [{ label: `💬 ${unread} unread`, href: '/messages' as Href }] : []),
            ...(forYou ? [{ label: `🔔 ${forYou} for you`, href: '/activity' as Href }] : []),
            ...(meetingsToday
              ? [{ label: `📅 ${meetingsToday} today`, href: '/calendar' as Href }]
              : []),
          ]}
        />
      </Rise>

      <Rise index={2} style={{ paddingHorizontal: space.lg, gap: space.md }}>
        {demo ? null : <TeamPulseCard />}
        {demo ? null : linked ? (
          <>
            <SocialStats summary={summary.data} />
            <WhatsNewCard summary={summary.data} look={look} />
            <ExploreFeedCard theme={look.theme} fresh={fresh} />
            <GrowthCard summary={summary.data} accent={look.theme.accent} />
          </>
        ) : summary.data ? (
          <JoinNetworkCard theme={look.theme} />
        ) : null}
      </Rise>

      <Rise index={3} style={{ paddingHorizontal: space.lg }}>
        <View style={[styles.compose, { backgroundColor: c.surface, borderColor: c.border }]}>
          <PressableScale
            onPress={openCreateSheet}
            scaleTo={0.98}
            accessibilityRole="button"
            accessibilityLabel="Create. What's happening? Share something with your network"
            style={styles.composeRow}
          >
            <PersonAvatar userId={selfId} name={name} size={40} />
            <View style={[styles.composeField, { backgroundColor: c.surfaceSunken }]}>
              <Text tone="subtle" numberOfLines={1}>
                What's happening? Share with your network…
              </Text>
            </View>
          </PressableScale>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
            {quick.map((a) => (
              <PressableScale
                key={a.id}
                onPress={() => router.push(a.href as Href)}
                haptic
                accessibilityRole="button"
                accessibilityLabel={a.title}
                style={[
                  styles.chip,
                  { backgroundColor: alpha(SECTION_COLORS[a.section].from, 0.1) },
                ]}
              >
                <Ionicons name={a.icon} size={16} color={SECTION_COLORS[a.section].from} />
                <Text variant="label">{a.title}</Text>
              </PressableScale>
            ))}
            <PressableScale
              onPress={openCreateSheet}
              accessibilityRole="button"
              accessibilityLabel="More ways to create"
              style={[styles.chip, { backgroundColor: c.surfaceSunken }]}
            >
              <Ionicons name="apps-outline" size={16} color={c.textMuted} />
              <Text variant="label" tone="muted">
                More
              </Text>
            </PressableScale>
          </ScrollView>
        </View>
      </Rise>

      <Rise index={4}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dayRow}
        >
          {day.map((d) => (
            <PressableScale
              key={d.key}
              onPress={() => router.push(d.href)}
              accessibilityRole="button"
              accessibilityLabel={`${d.label}: ${d.n}`}
              style={[styles.dayChip, { backgroundColor: c.surface, borderColor: c.border }]}
            >
              <GradientIcon section={d.section} icon={d.icon} size={30} />
              <View>
                <Text variant="heading" style={{ fontVariant: ['tabular-nums'] }}>
                  {d.n}
                </Text>
                <Text variant="meta" tone="muted" numberOfLines={1}>
                  {d.label}
                </Text>
              </View>
            </PressableScale>
          ))}
          <PressableScale
            onPress={() => router.push('/your-day')}
            accessibilityRole="button"
            accessibilityLabel="Open your day"
            style={[
              styles.dayChip,
              { backgroundColor: alpha(c.accent, 0.1), borderColor: alpha(c.accent, 0.3) },
            ]}
          >
            <Ionicons name="sunny-outline" size={22} color={c.accent} />
            <Text variant="label" tone="accent">
              Your day
            </Text>
            <Ionicons name="chevron-forward" size={14} color={c.accent} />
          </PressableScale>
        </ScrollView>
      </Rise>

      {feed.length ? (
        <Text
          variant="overline"
          tone="subtle"
          style={{ paddingHorizontal: space.lg, marginTop: space.xs }}
        >
          Latest posts
        </Text>
      ) : null}
    </View>
  );

  return (
    <Screen>
      <AppHeader
        brand
        right={
          <>
            <HeaderButton icon="search" label="Search" onPress={() => router.push('/search')} />
            <HeaderButton
              icon="paper-plane-outline"
              label="Chats"
              count={unread}
              onPress={() => router.push('/messages')}
            />
          </>
        }
      />
      <FlatList
        data={feed}
        keyExtractor={(x) => `p:${x.post.key}`}
        ListHeaderComponent={header}
        contentContainerStyle={{ gap: space.md, paddingBottom: 120 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.accent} />
        }
        initialNumToRender={6}
        windowSize={7}
        removeClippedSubviews
        renderItem={({ item, index }) => (
          <Rise index={Math.min(index, 6) + 5} style={{ paddingHorizontal: space.lg }}>
            <PostCard item={item.post} compact />
          </Rise>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="sparkles"
            title="You're all caught up"
            body={
              engineState?.connectivity === 'offline'
                ? 'You are offline. New updates appear here when you reconnect.'
                : 'Mentions, replies and new messages from your people show up here.'
            }
          >
            <PressableScale
              onPress={openCreateSheet}
              accessibilityRole="button"
              style={[styles.cta, { backgroundColor: c.accent }]}
            >
              <Ionicons name="add" size={18} color={c.onAccent} />
              <Text variant="label" style={{ color: c.onAccent }}>
                Create
              </Text>
            </PressableScale>
          </EmptyState>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stories: {
    paddingHorizontal: space.md,
    paddingBottom: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  compose: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
    gap: space.md,
  },
  composeRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  composeField: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  chips: { gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 16,
  },
  dayRow: { gap: space.sm, paddingHorizontal: space.lg },
  dayChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
    height: 40,
    borderRadius: 20,
  },
});
