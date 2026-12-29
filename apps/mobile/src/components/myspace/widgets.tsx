import { Ionicons } from '@expo/vector-icons';
import {
  HUB_GAME_BY_ID,
  MYSPACE_CIRCLE_TEMPLATES,
  MYSPACE_COLORS,
  MYSPACE_FEED_TABS,
  mySpaceFeedPath,
  profileStrength,
  uuidv7,
  type BirthdayPerson,
  type Community,
  type DailyMission,
  type HomeSummary,
  type MyNetworkProfile,
  type MySpaceFeedTab,
  type MySpacePerson,
  type MySpaceSummary,
  type MySpaceWidgetId,
  RADAR_REL_COLORS,
  RADAR_REL_LABELS,
  compactCount,
  radarPlacement,
  radarPrimaryRel,
  type RadarBlip,
  type RadarRelation,
  type StatusList,
  type SuggestedPerson,
} from '@sampledge/contracts';
import { router, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Alert, Animated, Easing, StyleSheet, View } from 'react-native';
import { isUnjoinedChannel } from '../../lib/access';
import { AvatarArt, useAvatarStudio } from '../../lib/avatar';
import { useGamesHub } from '../../lib/gamesHub';
import { POSTS } from '../../lib/posts';
import { useShareAchievement, useStreaks } from '../../lib/streaks';
import { useWorkspace } from '../../state/AppProvider';
import { conversationTitle, useConversations, usePeople } from '../../state/hooks';
import { useNet } from '../../state/useNetwork';
import { usePostFeed } from '../../state/usePosts';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PressableScale } from '../../ui/PressableScale';
import { PersonAvatar } from '../Avatar';
import { StatusStrip } from '../StatusStrip';
import { Text } from '../Text';
import { NeedsYouCard, type PhoneAttention } from '../home/HomeDashboard';
import type { HomeLook } from '../home/MoodHome';
import { PostCard } from '../posts/PostCard';
import {
  ago,
  CardEmpty,
  CardError,
  CardLoading,
  Chips,
  Emoji,
  Meter,
  MyCard,
  Row,
  type IconName,
} from './parts';
import { JourneyWidget } from './JourneyWidget';

/** What every phone widget gets from the MySpace screen. */
export interface MySpaceEnv {
  /** Has a SampConnect Network identity (people, posts, communities work). */
  linked: boolean;
  compact: boolean;
  me: MyNetworkProfile | undefined;
  look: HomeLook;
  summary: HomeSummary | undefined;
  extras: MySpaceSummary | undefined;
  extrasFailed: boolean;
  reloadExtras: () => void;
  attention: PhoneAttention[];
  soonBirthdays: BirthdayPerson[];
  feedTab: MySpaceFeedTab;
  setFeedTab: (t: MySpaceFeedTab) => void;
  /** Customise MySpace → Animations (reduced motion always wins). */
  animate?: boolean;
}
type P = { env: MySpaceEnv };

const go = (href: Href) => router.push(href);
const openPerson = (id: string) =>
  router.push({ pathname: '/network/person/[id]', params: { id } });
const openGame = (game: string | null, daily = false) =>
  game
    ? router.push(
        daily
          ? { pathname: '/games/play', params: { game, daily: '1' } }
          : { pathname: '/games/game/[id]', params: { id: game } },
      )
    : router.push('/games');

const fail = (what: string) => (e: unknown) =>
  Alert.alert(`Couldn’t ${what}`, (e as Error).message);

// ─── Stories ────────────────────────────────────────────────────────────────

export function StoriesWidget({ env }: P) {
  if (!env.linked) return null;
  return (
    <View testID="myspace-stories">
      <StatusStrip me={env.me ?? null} />
    </View>
  );
}

// ─── Quick actions ──────────────────────────────────────────────────────────

export function ActionsWidget({ env }: P) {
  const { theme } = useTheme();
  const { share, busy } = useShareAchievement();
  const tiles: {
    id: string;
    label: string;
    icon: IconName;
    colors: readonly [string, string];
    run: () => void;
    needs?: boolean;
  }[] = [
    {
      id: 'post',
      label: 'Create post',
      icon: 'create',
      colors: ['#7C3AED', '#EC4899'],
      run: () => go('/posts/new'),
      needs: true,
    },
    {
      id: 'story',
      label: 'Upload story',
      icon: 'aperture',
      colors: ['#C026D3', '#F59E0B'],
      run: () => go('/network/status/new'),
      needs: true,
    },
    {
      id: 'message',
      label: 'Send message',
      icon: 'paper-plane',
      colors: ['#2563EB', '#0891B2'],
      run: () => go('/new-conversation'),
    },
    {
      id: 'friends',
      label: 'Find friends',
      icon: 'person-add',
      colors: ['#DB2777', '#F97316'],
      run: () => go('/people'),
      needs: true,
    },
    {
      id: 'community',
      label: 'Join community',
      icon: 'people',
      colors: ['#0D9488', '#84CC16'],
      run: () => go('/network/communities'),
      needs: true,
    },
    {
      id: 'games',
      label: 'Play games',
      icon: 'game-controller',
      colors: ['#7C3AED', '#22C55E'],
      run: () => openGame(null),
    },
    {
      id: 'challenge',
      label: 'Start challenge',
      icon: 'trophy',
      colors: ['#D97706', '#FACC15'],
      run: () => go('/games'),
    },
    {
      id: 'flame',
      label: busy ? 'Sharing…' : 'Share streak',
      icon: 'flame',
      colors: ['#F97316', '#EF4444'],
      run: () => void share('flame', { what: 'flame' }),
      needs: true,
    },
    {
      id: 'poll',
      label: 'Create poll',
      icon: 'stats-chart',
      colors: ['#0EA5E9', '#6366F1'],
      run: () => router.push({ pathname: '/posts/new', params: { format: 'poll' } }),
      needs: true,
    },
    {
      id: 'avatar',
      label: '3D Avatar Studio',
      icon: 'happy',
      colors: ['#8B5CF6', '#EC4899'],
      run: () => go('/avatar'),
    },
  ];
  const shown = tiles.filter((t) => env.linked || !t.needs);
  return (
    <View style={styles.actions} testID="myspace-actions" accessibilityLabel="Quick social actions">
      {shown.map((t) => (
        <PressableScale
          key={t.id}
          onPress={t.run}
          haptic
          accessibilityRole="button"
          accessibilityLabel={t.label}
          style={[
            styles.action,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          <View style={[styles.actionIcon, { backgroundColor: t.colors[0] }]}>
            <Ionicons name={t.icon} size={18} color="#fff" />
          </View>
          <Text variant="meta" numberOfLines={2} style={{ textAlign: 'center' }}>
            {t.label}
          </Text>
        </PressableScale>
      ))}
    </View>
  );
}

// ─── For you now (birthdays to wish, requests, mentions) ──────────────────

export function ForYouWidget({ env }: P) {
  if (env.attention.length) return <NeedsYouCard items={env.attention} />;
  return (
    <MyCard tone="for-you" icon="sparkles" title="For you now" testID="myspace-for-you">
      <CardEmpty
        emoji="✨"
        text="All caught up. Birthdays to wish, requests and mentions show up here."
      />
    </MyCard>
  );
}

// ─── Today's Social Mission ────────────────────────────────────────────────

export function MissionWidget({ env }: P) {
  const { data, error, reload } = useStreaks();
  const missions = data?.missions ?? [];
  const done = missions.filter((m) => m.done).length;
  const open = (m: DailyMission) => {
    switch (m.open) {
      case 'status':
        return go(env.linked ? '/network/status/new' : '/streaks');
      case 'compose':
        return go(env.linked ? '/posts/new' : '/streaks');
      case 'feed':
        return env.setFeedTab('for-you');
      case 'games':
        return openGame(null);
      case 'daily':
        return go('/games');
      case 'communities':
        return go('/network/communities');
      case 'messages':
        return go('/messages');
    }
  };
  return (
    <MyCard
      tone="mission"
      icon="rocket"
      title="Today’s Social Mission"
      subtitle={missions.length ? `${done} of ${missions.length} done · just for fun` : undefined}
      action={{ label: 'Rewards', run: () => go('/streaks') }}
      testID="myspace-mission"
    >
      {error && !data ? (
        <CardError text="Missions didn’t load." retry={() => void reload()} />
      ) : !data ? (
        <CardLoading />
      ) : !missions.length ? (
        <CardEmpty emoji="🌤️" text="No missions today. Enjoy your day!" />
      ) : (
        <>
          <Meter value={done / missions.length} tone="mission" />
          {missions.slice(0, env.compact ? 3 : 6).map((m) => (
            <Row
              key={m.id}
              lead={<Emoji>{m.done ? '✅' : m.emoji}</Emoji>}
              title={m.title}
              detail={`${Math.min(m.progress, m.goal)}/${m.goal} · +${m.xp} XP`}
              onPress={m.done ? undefined : () => open(m)}
            />
          ))}
        </>
      )}
    </MyCard>
  );
}

// ─── Feed ──────────────────────────────────────────────────────────────────

export function FeedWidget({ env }: P) {
  const posts = usePostFeed(env.linked ? mySpaceFeedPath(POSTS, env.feedTab) : null);
  if (!env.linked) return null;
  const items = posts.items.slice(0, env.compact ? 3 : 5);
  return (
    <MyCard
      tone="feed"
      icon="newspaper"
      title="Your feed"
      action={{ label: 'All posts', run: () => go('/posts') }}
      testID="myspace-feed"
    >
      <Chips
        options={MYSPACE_FEED_TABS}
        value={env.feedTab}
        onChange={env.setFeedTab}
        tone="feed"
      />
      {posts.loading && !items.length ? (
        <CardLoading />
      ) : items.length ? (
        items.map((p) => <PostCard key={p.key} item={p} compact />)
      ) : (
        <CardEmpty
          emoji="🌱"
          text={
            env.feedTab === 'friends'
              ? 'No posts from friends yet. Add friends to fill this up.'
              : 'Nothing here yet. Share something or follow more people.'
          }
        />
      )}
    </MyCard>
  );
}

// ─── Social Activity Radar ─────────────────────────────────────────────────

const WHAT: Record<RadarBlip['what'], string> = {
  status: 'shared a status',
  post: 'posted',
  follow: 'followed you',
  connect: 'connected with you',
};
const RADAR_RINGS = { 1: 0.38, 2: 0.66, 3: 0.92 } as const;

/** A soft ring that grows and fades round someone active in the last 24 hours. */
function Pulse({ color, size }: { color: string; size: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!live || reduce) return;
      loop = Animated.loop(
        Animated.timing(v, {
          toValue: 1,
          duration: 1800,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      );
      loop.start();
    });
    return () => {
      live = false;
      loop?.stop();
    };
  }, [v]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 2,
        borderColor: color,
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
        transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] }) }],
      }}
    />
  );
}

export function RadarWidget({ env }: P) {
  const { theme } = useTheme();
  if (!env.linked) return null;
  const radar = env.extras?.radar;
  const blips = radar?.blips ?? [];
  const people = radar?.people ?? [];
  const totals = radar?.totals;
  const size = 228;
  const { placed, more } = radarPlacement(people);
  const openRadar = (filter?: RadarRelation) =>
    router.push({ pathname: '/myspace/radar', params: filter ? { filter } : {} });
  const relOf = (userId: string, ring: 1 | 2 | 3) =>
    radarPrimaryRel(
      people.find((p) => p.person.userId === userId)?.rels ?? [
        ring === 1 ? 'friend' : ring === 2 ? 'following' : 'follower',
      ],
    );
  return (
    <MyCard
      tone="radar"
      icon="radio"
      title="Social Activity Radar"
      subtitle={
        totals?.all
          ? `${totals.all} people · ${totals.active} active today`
          : 'Everyone around you, and who’s active'
      }
      count={totals?.all || null}
      action={people.length ? { label: 'See everyone', run: () => openRadar() } : undefined}
      testID="myspace-radar"
    >
      {env.extrasFailed && !env.extras ? (
        <CardError text="Radar didn’t load." retry={env.reloadExtras} />
      ) : !env.extras ? (
        <CardLoading />
      ) : !people.length && !blips.length ? (
        <CardEmpty
          emoji="📡"
          text="No one here yet. Connect with friends, follow people or invite colleagues."
        />
      ) : (
        <>
          {people.length ? (
            <View
              style={{ alignSelf: 'center', width: size, height: size }}
              accessibilityLabel={`${totals?.all ?? people.length} people around you, ${totals?.active ?? 0} active`}
            >
              {([3, 2, 1] as const).map((ring) => {
                const d = size * RADAR_RINGS[ring];
                return (
                  <View
                    key={ring}
                    style={{
                      position: 'absolute',
                      width: d,
                      height: d,
                      left: (size - d) / 2,
                      top: (size - d) / 2,
                      borderRadius: size,
                      borderWidth: 1,
                      borderColor: alpha(MYSPACE_COLORS.radar[0], 0.35),
                      backgroundColor: alpha(MYSPACE_COLORS.radar[0], ring === 1 ? 0.12 : 0.04),
                    }}
                  />
                );
              })}
              {placed.map(({ p, angle }) => {
                const r = (size * RADAR_RINGS[p.ring]) / 2;
                const dot = p.ring === 3 ? 22 : 28;
                const color = RADAR_REL_COLORS[radarPrimaryRel(p.rels)];
                return (
                  <PressableScale
                    key={p.person.userId}
                    onPress={() => openPerson(p.person.userId)}
                    accessibilityLabel={
                      p.active
                        ? `${p.person.displayName} ${WHAT[p.active.what]}`
                        : p.person.displayName
                    }
                    style={[
                      styles.blip,
                      {
                        width: dot,
                        height: dot,
                        borderRadius: dot / 2,
                        left: size / 2 + r * Math.cos(angle) - dot / 2,
                        top: size / 2 + r * Math.sin(angle) - dot / 2,
                        borderColor: p.active ? color : theme.colors.border,
                      },
                    ]}
                  >
                    {p.active && env.animate !== false ? <Pulse color={color} size={dot} /> : null}
                    {/* Quiet people stay dim (PressableScale owns the outer opacity). */}
                    <View style={{ opacity: p.active ? 1 : 0.4 }}>
                      <PersonAvatar
                        userId={p.person.userId}
                        name={p.person.displayName}
                        uri={p.person.avatarUrl}
                        size={dot - 4}
                        presence={false}
                      />
                    </View>
                  </PressableScale>
                );
              })}
              <View
                style={[
                  styles.blipMe,
                  { left: size / 2 - 7, top: size / 2 - 7, backgroundColor: theme.colors.accent },
                ]}
              />
              {more > 0 ? (
                <PressableScale
                  onPress={() => openRadar()}
                  accessibilityLabel={`See ${more} more people`}
                  style={[
                    styles.radarMore,
                    {
                      backgroundColor: theme.colors.surfaceRaised,
                      borderColor: theme.colors.border,
                    },
                  ]}
                >
                  <Text variant="meta" style={{ fontWeight: '700' }}>
                    +{compactCount(more)}
                  </Text>
                </PressableScale>
              ) : null}
            </View>
          ) : null}
          {blips.slice(0, env.compact ? 3 : 5).map((b) => (
            <Row
              key={b.person.userId}
              lead={
                <PersonAvatar
                  userId={b.person.userId}
                  name={b.person.displayName}
                  uri={b.person.avatarUrl}
                  size={32}
                />
              }
              title={b.person.displayName}
              detail={`${WHAT[b.what]} · ${ago(b.at)}`}
              onPress={() => openPerson(b.person.userId)}
              right={
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: RADAR_REL_COLORS[relOf(b.person.userId, b.ring)] },
                  ]}
                />
              }
            />
          ))}
          {env.extras.radar.communities.slice(0, 2).map((c) => (
            <Row
              key={c.communityId}
              lead={<Emoji tint={c.avatarColor}>💬</Emoji>}
              title={c.name}
              detail={`${c.activeGroups} busy group${c.activeGroups === 1 ? '' : 's'} · ${ago(c.lastAt)}`}
              onPress={() =>
                router.push({
                  pathname: '/network/communities/[id]',
                  params: { id: c.communityId },
                })
              }
            />
          ))}
          {totals ? (
            <View style={styles.radarLegend}>
              {(['friend', 'colleague', 'following', 'follower'] as const).map((rel) => (
                <PressableScale
                  key={rel}
                  onPress={() => openRadar(rel)}
                  disabled={!totals[rel]}
                  accessibilityLabel={`${RADAR_REL_LABELS[rel]} ${totals[rel]}`}
                  style={styles.radarLegendItem}
                >
                  <View style={[styles.dot, { backgroundColor: RADAR_REL_COLORS[rel] }]} />
                  <Text variant="meta" tone="subtle">
                    {RADAR_REL_LABELS[rel]} {compactCount(totals[rel])}
                  </Text>
                </PressableScale>
              ))}
            </View>
          ) : null}
        </>
      )}
    </MyCard>
  );
}

// ─── Friends & connections ─────────────────────────────────────────────────

export function FriendsWidget({ env }: P) {
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const suggestions = useNet<SuggestedPerson[]>(env.linked ? '/v1/network/suggestions' : null);
  if (!env.linked) return null;
  const counts = env.summary?.counts;
  const u = env.summary?.updates;
  const requests = u?.requests.count ?? 0;
  const tiles = [
    { k: 'connections', label: 'Friends', value: counts?.connections ?? 0 },
    { k: 'followers', label: 'Followers', value: counts?.followers ?? 0 },
    { k: 'following', label: 'Following', value: counts?.following ?? 0 },
  ] as const;
  const newPeople = [...(u?.newConnections.people ?? []), ...(u?.newFollowers.people ?? [])].slice(
    0,
    6,
  );
  return (
    <MyCard
      tone="friends"
      icon="heart"
      title="Friends & connections"
      count={requests || null}
      action={{ label: 'People', run: () => go('/people') }}
      testID="myspace-friends"
    >
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {tiles.map((t) => (
          <PressableScale
            key={t.k}
            onPress={() => router.push({ pathname: '/people-list/[kind]', params: { kind: t.k } })}
            accessibilityRole="button"
            accessibilityLabel={`${t.value} ${t.label}`}
            style={[styles.stat, { backgroundColor: alpha(MYSPACE_COLORS.friends[0], 0.08) }]}
          >
            <Text variant="title">{t.value}</Text>
            <Text variant="meta" tone="muted">
              {t.label}
            </Text>
          </PressableScale>
        ))}
      </View>
      {requests ? (
        <Row
          lead={<Emoji tint={MYSPACE_COLORS.friends[0]}>🤝</Emoji>}
          title={`${requests} request${requests === 1 ? '' : 's'} waiting`}
          detail="Accept or decline"
          onPress={() => router.push({ pathname: '/people', params: { tab: 'requests' } })}
        />
      ) : null}
      {newPeople.length ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flexDirection: 'row' }}>
            {newPeople.map((p, i) => (
              <View
                key={p.userId}
                style={{
                  marginLeft: i ? -10 : 0,
                  borderRadius: 20,
                  borderWidth: 2,
                  borderColor: theme.colors.surface,
                }}
              >
                <PersonAvatar
                  userId={p.userId}
                  name={p.displayName}
                  uri={p.avatarUrl}
                  size={28}
                  presence={false}
                />
              </View>
            ))}
          </View>
          <Text variant="meta" tone="muted" style={{ flex: 1 }}>
            New this week
          </Text>
        </View>
      ) : null}
      {(suggestions.data ?? []).slice(0, env.compact ? 2 : 3).map((s) => (
        <Row
          key={s.person.userId}
          lead={
            <PersonAvatar
              userId={s.person.userId}
              name={s.person.displayName}
              uri={s.person.avatarUrl}
              size={32}
            />
          }
          title={s.person.displayName}
          detail={s.reason}
          onPress={() => openPerson(s.person.userId)}
          right={
            s.relationship.canRequest ? (
              <SmallButton
                label="Add"
                onPress={() =>
                  engine
                    .netAct({
                      method: 'POST',
                      path: '/v1/network/requests',
                      body: {
                        clientActionId: uuidv7(),
                        toUserId: s.person.userId,
                        circle: 'friends',
                        message: '',
                      },
                      label: `Connect with ${s.person.displayName}`,
                      scopes: ['requests', 'connections'],
                    })
                    .catch(fail('send the request'))
                }
              />
            ) : s.relationship.canFollow &&
              !s.relationship.following &&
              !s.relationship.followRequested ? (
              <SmallButton
                label="Follow"
                quiet
                onPress={() =>
                  engine
                    .netAct({
                      method: 'PUT',
                      path: `/v1/network/follows/user/${s.person.userId}`,
                      label: `Follow ${s.person.displayName}`,
                      scopes: ['follows'],
                    })
                    .catch(fail('follow'))
                }
              />
            ) : null
          }
        />
      ))}
    </MyCard>
  );
}

function SmallButton({
  label,
  onPress,
  quiet,
}: {
  label: string;
  onPress: () => void;
  quiet?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.small, { backgroundColor: quiet ? c.surfaceSunken : c.accent }]}
    >
      <Text variant="label" style={{ color: quiet ? c.text : c.onAccent }}>
        {label}
      </Text>
    </PressableScale>
  );
}

// ─── Messages ──────────────────────────────────────────────────────────────

export function MessagesWidget({ env }: P) {
  const { selfId } = useWorkspace();
  const { conversations } = useConversations();
  const nameOf = usePeople();
  const [tab, setTab] = useState<'recent' | 'unread' | 'groups'>('recent');
  const joined = useMemo(
    () =>
      conversations
        .filter((x) => !isUnjoinedChannel(x) && !x.archivedAt)
        .sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? '')),
    [conversations],
  );
  const rows = joined
    .filter((x) => (tab === 'unread' ? x.unread > 0 : tab === 'groups' ? x.kind !== 'dm' : true))
    .slice(0, env.compact ? 3 : 5);
  const unread = joined.reduce((n, x) => n + x.unread, 0);
  return (
    <MyCard
      tone="messages"
      icon="chatbubbles"
      title="Messages"
      count={unread || null}
      action={{ label: 'Open', run: () => go('/messages') }}
      testID="myspace-messages"
    >
      <Chips
        options={[
          { id: 'recent', label: 'Recent' },
          { id: 'unread', label: 'Unread' },
          { id: 'groups', label: 'Groups' },
        ]}
        value={tab}
        onChange={setTab}
        tone="messages"
      />
      {rows.length ? (
        rows.map((x) => {
          const title = conversationTitle(x, nameOf, selfId);
          const other = x.kind === 'dm' ? (x.memberIds.find((m) => m !== selfId) ?? null) : null;
          return (
            <Row
              key={x.conversationId}
              lead={<PersonAvatar userId={other} name={title} size={34} />}
              title={title}
              detail={x.lastPreview ?? 'No messages yet'}
              onPress={() =>
                router.push({ pathname: '/conversation/[id]', params: { id: x.conversationId } })
              }
              right={
                x.unread ? (
                  <View style={[styles.badge, { backgroundColor: MYSPACE_COLORS.messages[0] }]}>
                    <Text variant="meta" style={{ color: '#fff', fontWeight: '700' }}>
                      {x.unread}
                    </Text>
                  </View>
                ) : null
              }
            />
          );
        })
      ) : (
        <CardEmpty
          emoji="💬"
          text={tab === 'unread' ? 'No unread messages.' : 'No chats here yet.'}
        />
      )}
      <SmallButton label="New chat" quiet onPress={() => go('/new-conversation')} />
    </MyCard>
  );
}

// ─── Games & challenges ────────────────────────────────────────────────────

export function GamesWidget({ env }: P) {
  const { hub, error, reload } = useGamesHub();
  return (
    <MyCard
      tone="games"
      icon="game-controller"
      title="Games & challenges"
      action={{ label: 'Games', run: () => openGame(null) }}
      testID="myspace-games"
    >
      {error && !hub ? (
        <CardError text="Games didn’t load." retry={() => void reload()} />
      ) : !hub ? (
        <CardLoading />
      ) : !hub.settings.enabled ? (
        <CardEmpty emoji="🎮" text="Games are switched off in this workspace." />
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {[
              { label: 'Points this week', value: `${hub.me.pointsThisWeek}` },
              { label: 'Rank', value: hub.me.rankThisWeek ? `#${hub.me.rankThisWeek}` : '–' },
              { label: 'Wins', value: `${hub.me.wins}` },
            ].map((s) => (
              <View
                key={s.label}
                style={[styles.stat, { backgroundColor: alpha(MYSPACE_COLORS.games[0], 0.08) }]}
              >
                <Text variant="title">{s.value}</Text>
                <Text variant="meta" tone="muted" numberOfLines={1}>
                  {s.label}
                </Text>
              </View>
            ))}
          </View>
          <Text variant="overline" tone="subtle">
            Daily challenges{hub.daily.streak ? ` · 🔥 ${hub.daily.streak} day streak` : ''}
          </Text>
          {hub.daily.games.slice(0, env.compact ? 2 : 3).map((d) => {
            const g = HUB_GAME_BY_ID[d.game];
            if (!g) return null;
            return (
              <Row
                key={d.game}
                lead={<Emoji tint={g.colors[0]}>{g.emoji}</Emoji>}
                title={g.title}
                detail={
                  d.done
                    ? `Done · ${d.score ?? 0} points${d.rank ? ` · #${d.rank} of ${d.players}` : ''}`
                    : `${d.players} played today`
                }
                onPress={() => openGame(g.id, !d.done)}
              />
            );
          })}
          {hub.openRooms.length ? (
            <Row
              lead={<Emoji tint={MYSPACE_COLORS.games[1]}>🚪</Emoji>}
              title={`${hub.openRooms.length} room${hub.openRooms.length === 1 ? '' : 's'} waiting for players`}
              detail="Jump in"
              onPress={() => openGame(null)}
            />
          ) : null}
        </>
      )}
    </MyCard>
  );
}

// ─── Streak Centre ─────────────────────────────────────────────────────────

export function StreaksWidget({ env }: P) {
  const { data, error, reload } = useStreaks();
  const { share, busy } = useShareAchievement();
  return (
    <MyCard
      tone="streaks"
      icon="flame"
      title="Streak Centre"
      action={{ label: 'Open', run: () => go('/streaks') }}
      testID="myspace-streaks"
    >
      {error && !data ? (
        <CardError text="Streaks didn’t load." retry={() => void reload()} />
      ) : !data ? (
        <CardLoading />
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Text style={{ fontSize: 40 }}>🔥</Text>
            <View style={{ flex: 1 }}>
              <Text variant="display">{data.flame}</Text>
              <Text variant="meta" tone="muted">
                Level {data.xp.level} {data.xp.tier.emoji} {data.xp.tier.title} · {data.xp.total} XP
              </Text>
            </View>
            {data.flame > 0 && env.linked ? (
              <SmallButton
                label={busy ? 'Sharing…' : 'Share'}
                quiet
                onPress={() => void share('flame', { what: 'flame' })}
              />
            ) : null}
          </View>
          {data.xp.nextLevel ? (
            <View style={{ gap: 4 }}>
              <Meter
                value={
                  (data.xp.total - data.xp.levelStart) /
                  Math.max(1, data.xp.nextLevel - data.xp.levelStart)
                }
                tone="streaks"
              />
              <Text variant="meta" tone="subtle">
                {data.xp.nextLevel - data.xp.total} XP to level {data.xp.level + 1}
              </Text>
            </View>
          ) : null}
          <View style={styles.grid}>
            {data.streaks.map((s) => (
              <PressableScale
                key={s.kind}
                onPress={() => go('/streaks')}
                accessibilityLabel={`${s.title}: ${s.current} days`}
                style={[styles.tile, { borderColor: alpha(MYSPACE_COLORS.streaks[0], 0.25) }]}
              >
                <Text style={{ fontSize: 18 }}>{s.emoji}</Text>
                <Text variant="meta" tone="muted" numberOfLines={1}>
                  {s.title}
                </Text>
                <Text variant="label">
                  {s.current} day{s.current === 1 ? '' : 's'}
                  {s.status === 'at_risk' ? ' · today!' : ''}
                </Text>
              </PressableScale>
            ))}
          </View>
          {data.friends.length ? (
            <Text variant="meta" tone="muted">
              ❤️ Friendship streaks:{' '}
              {data.friends
                .slice(0, 3)
                .map((f) => `${f.name.split(' ')[0]} ${f.current}🔥`)
                .join(' · ')}
            </Text>
          ) : null}
        </>
      )}
    </MyCard>
  );
}

// ─── Avatar Studio ─────────────────────────────────────────────────────────

export function AvatarWidget(_: P) {
  const { data, error, reload } = useAvatarStudio();
  return (
    <MyCard
      tone="avatar"
      icon="happy"
      title="3D Avatar Studio"
      action={{ label: 'Open', run: () => go('/avatar') }}
      testID="myspace-avatar"
    >
      {error && !data ? (
        <CardError text="Your avatar didn’t load." retry={() => void reload()} />
      ) : !data ? (
        <CardLoading />
      ) : data.avatar ? (
        <PressableScale
          onPress={() => go('/avatar')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
        >
          <AvatarArt spec={data.avatar} size={84} label="Your avatar" />
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="label">Your avatar</Text>
            <Text variant="meta" tone="muted">
              {data.looks.length} saved look{data.looks.length === 1 ? '' : 's'}
              {data.usedAsPhoto ? ' · your profile picture' : ''}
            </Text>
            <View style={{ flexDirection: 'row', gap: space.xs }}>
              <SmallButton label="Edit" onPress={() => go('/avatar')} />
              <SmallButton label="Stickers" quiet onPress={() => go('/avatar/stickers')} />
            </View>
          </View>
        </PressableScale>
      ) : (
        <Row
          lead={<Emoji tint={MYSPACE_COLORS.avatar[0]}>🧑‍🎨</Emoji>}
          title="Make your avatar"
          detail="Faces, hair, outfits and chat stickers"
          onPress={() => go('/avatar')}
        />
      )}
    </MyCard>
  );
}

// ─── Communities ───────────────────────────────────────────────────────────

export function CommunitiesWidget({ env }: P) {
  const { engine } = useWorkspace();
  const mine = useNet<Community[]>(env.linked ? '/v1/network/communities' : null);
  if (!env.linked) return null;
  const busy = new Map((env.extras?.radar.communities ?? []).map((c) => [c.communityId, c]));
  const joined = (mine.data ?? [])
    .filter((c) => c.myStatus === 'member')
    .sort((a, b) =>
      (busy.get(b.communityId)?.lastAt ?? '').localeCompare(busy.get(a.communityId)?.lastAt ?? ''),
    );
  const suggested = (env.extras?.communities ?? []).filter(
    (c) => !joined.some((j) => j.communityId === c.communityId),
  );
  const open = (id: string) =>
    router.push({ pathname: '/network/communities/[id]', params: { id } });
  return (
    <MyCard
      tone="communities"
      icon="people"
      title="Communities"
      action={{ label: 'All', run: () => go('/network/communities') }}
      testID="myspace-communities"
    >
      {mine.loading ? (
        <CardLoading />
      ) : joined.length ? (
        joined.slice(0, env.compact ? 2 : 4).map((c) => {
          const b = busy.get(c.communityId);
          return (
            <Row
              key={c.communityId}
              lead={<Emoji tint={c.avatarColor}>{c.name.slice(0, 1).toUpperCase()}</Emoji>}
              title={c.name}
              detail={
                b
                  ? `Active now · ${b.activeGroups} busy group${b.activeGroups === 1 ? '' : 's'}`
                  : `${c.memberCount} member${c.memberCount === 1 ? '' : 's'}`
              }
              onPress={() => open(c.communityId)}
            />
          );
        })
      ) : (
        <CardEmpty emoji="🏘️" text="You haven’t joined a community yet." />
      )}
      {suggested.slice(0, 2).map((c) => (
        <Row
          key={c.communityId}
          lead={<Emoji tint={c.avatarColor}>{c.name.slice(0, 1).toUpperCase()}</Emoji>}
          title={c.name}
          detail={`Popular · ${c.memberCount} member${c.memberCount === 1 ? '' : 's'}`}
          onPress={() => open(c.communityId)}
          right={
            <SmallButton
              label="Join"
              onPress={() =>
                engine
                  .netAct({
                    method: 'POST',
                    path: `/v1/network/communities/${c.communityId}/join`,
                    label: `Join ${c.name}`,
                    scopes: ['communities'],
                  })
                  .catch(fail('join'))
              }
            />
          }
        />
      ))}
    </MyCard>
  );
}

// ─── Discover ──────────────────────────────────────────────────────────────

export function DiscoverWidget({ env }: P) {
  const { theme } = useTheme();
  const shortcuts: { label: string; icon: IconName; run: () => void; needs?: boolean }[] = [
    { label: 'People', icon: 'search', run: () => go('/people'), needs: true },
    { label: 'Trending', icon: 'trending-up', run: () => env.setFeedTab('trending'), needs: true },
    { label: 'Reels', icon: 'film', run: () => go('/posts/reels'), needs: true },
    { label: 'Communities', icon: 'people', run: () => go('/network/communities'), needs: true },
    { label: 'Games', icon: 'game-controller', run: () => openGame(null) },
    { label: 'Find', icon: 'albums', run: () => go('/search') },
  ];
  const tags = env.extras?.trending ?? [];
  return (
    <MyCard tone="discover" icon="compass" title="Discover" testID="myspace-discover">
      <View style={styles.grid}>
        {shortcuts
          .filter((s) => env.linked || !s.needs)
          .map((s) => (
            <PressableScale
              key={s.label}
              onPress={s.run}
              accessibilityRole="button"
              accessibilityLabel={s.label}
              style={[styles.shortcut, { backgroundColor: theme.colors.surfaceSunken }]}
            >
              <Ionicons name={s.icon} size={16} color={MYSPACE_COLORS.discover[0]} />
              <Text variant="label">{s.label}</Text>
            </PressableScale>
          ))}
      </View>
      {env.linked && tags.length ? (
        <>
          <Text variant="overline" tone="subtle">
            Trending tags
          </Text>
          <View style={styles.grid}>
            {tags.slice(0, 8).map((t) => (
              <PressableScale
                key={t.tag}
                onPress={() => router.push({ pathname: '/posts', params: { tag: t.tag } })}
                accessibilityLabel={`#${t.tag}, ${t.posts} posts`}
                style={[styles.tag, { backgroundColor: alpha(MYSPACE_COLORS.discover[1], 0.12) }]}
              >
                <Text variant="label" style={{ color: MYSPACE_COLORS.discover[1] }}>
                  #{t.tag}
                </Text>
              </PressableScale>
            ))}
          </View>
        </>
      ) : null}
    </MyCard>
  );
}

// ─── Achievements & rewards ────────────────────────────────────────────────

export function AchievementsWidget({ env }: P) {
  const { data } = useStreaks();
  const profile = env.look.profile;
  const strength = profile ? profileStrength(profile) : null;
  const badges = [...(data?.badges ?? [])].sort((a, b) => b.earnedAt.localeCompare(a.earnedAt));
  return (
    <MyCard
      tone="achievements"
      icon="trophy"
      title="Achievements & rewards"
      count={badges.length || null}
      action={{ label: 'Rewards', run: () => go('/streaks') }}
      testID="myspace-achievements"
    >
      {strength ? (
        <PressableScale
          onPress={() => go('/profile/edit')}
          style={{ gap: 4 }}
          accessibilityLabel={`Profile ${strength.score}% complete`}
        >
          <Text variant="label">
            {strength.score >= 100 ? '🏅' : '🧩'} Profile {strength.score}% complete
          </Text>
          <Meter value={strength.score / 100} tone="achievements" />
          {strength.missing[0] ? (
            <Text variant="meta" tone="subtle">
              Next: {strength.missing[0].label}
            </Text>
          ) : null}
        </PressableScale>
      ) : null}
      {!data ? (
        <CardLoading />
      ) : badges.length ? (
        <View style={styles.grid}>
          {badges.slice(0, env.compact ? 3 : 6).map((b) => (
            <View
              key={b.id}
              style={[styles.badgeTile, { backgroundColor: alpha(b.color, 0.12) }]}
              accessibilityLabel={`${b.title}: ${b.description}`}
            >
              <Text style={{ fontSize: 22 }}>{b.emoji}</Text>
              <Text variant="meta" numberOfLines={2} style={{ textAlign: 'center' }}>
                {b.title}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <CardEmpty emoji="🏆" text="Badges appear as you keep streaks, play games and share." />
      )}
    </MyCard>
  );
}

// ─── Social Insights (only you) ────────────────────────────────────────────

export function InsightsWidget({ env }: P) {
  if (!env.linked) return null;
  const g = env.summary?.growth;
  const max = Math.max(1, ...(g?.daily ?? [0]));
  const trend = (now: number, before: number) =>
    before ? Math.round(((now - before) / before) * 100) : null;
  const rows = g
    ? [
        {
          label: 'New followers',
          value: g.followersGained,
          delta: trend(g.followersGained, g.followersGainedBefore),
        },
        {
          label: 'Profile visits',
          value: g.profileViews,
          delta: trend(g.profileViews, g.profileViewsBefore),
        },
        {
          label: 'Likes, comments, shares',
          value: g.engagements,
          delta: trend(g.engagements, g.engagementsBefore),
        },
      ]
    : [];
  return (
    <MyCard
      tone="insights"
      icon="bar-chart"
      title="Social Insights"
      subtitle="Only you can see this · last 7 days"
      action={{ label: 'Insights', run: () => go('/insights') }}
      testID="myspace-insights"
    >
      {!env.summary ? (
        <CardLoading />
      ) : !g ? (
        <CardEmpty emoji="📈" text="Your numbers appear after your first week of activity." />
      ) : (
        <>
          <View style={styles.bars} accessibilityLabel="Daily activity, last 7 days">
            {g.daily.map((v, i) => (
              <View
                key={i}
                style={{
                  flex: 1,
                  height: `${Math.max(6, (v / max) * 100)}%`,
                  borderRadius: 4,
                  backgroundColor: MYSPACE_COLORS.insights[i === g.daily.length - 1 ? 1 : 0],
                }}
              />
            ))}
          </View>
          {rows.map((r) => (
            <View key={r.label} style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text variant="meta" tone="muted" style={{ flex: 1 }}>
                {r.label}
              </Text>
              <Text variant="label">{r.value}</Text>
              {r.delta !== null ? (
                <Text
                  variant="meta"
                  style={{ marginLeft: 6, color: r.delta >= 0 ? '#16A34A' : '#DC2626' }}
                >
                  {r.delta >= 0 ? '▲' : '▼'} {Math.abs(r.delta)}%
                </Text>
              ) : null}
            </View>
          ))}
        </>
      )}
    </MyCard>
  );
}

// ─── Social Circles (status lists) ─────────────────────────────────────────

export function CirclesWidget({ env }: P) {
  const lists = useNet<StatusList[]>(env.linked ? '/v1/network/status-lists' : null);
  if (!env.linked) return null;
  const have = new Set((lists.data ?? []).map((l) => l.name.toLowerCase()));
  const templates = MYSPACE_CIRCLE_TEMPLATES.filter((t) => !have.has(t.name.toLowerCase()));
  const start = (name: string) =>
    router.push({ pathname: '/network/status/new', params: { group: name } });
  return (
    <MyCard
      tone="circles"
      icon="ellipse-outline"
      title="Social Circles"
      subtitle="Share stories with just the right people"
      testID="myspace-circles"
    >
      {lists.loading ? (
        <CardLoading />
      ) : (
        (lists.data ?? [])
          .slice(0, 4)
          .map((l) => (
            <Row
              key={l.listId}
              lead={<Emoji tint={MYSPACE_COLORS.circles[0]}>{l.emoji}</Emoji>}
              title={l.name}
              detail={`${l.members.length} ${l.members.length === 1 ? 'person' : 'people'} · share a story`}
              onPress={() => go('/network/status/new')}
            />
          ))
      )}
      {templates.length ? (
        <View style={styles.grid}>
          {templates.map((t) => (
            <PressableScale
              key={t.name}
              onPress={() => start(t.name)}
              accessibilityRole="button"
              accessibilityLabel={`Start ${t.name}`}
              style={[styles.tag, { backgroundColor: alpha(MYSPACE_COLORS.circles[1], 0.12) }]}
            >
              <Text variant="label">
                + {t.emoji} {t.name}
              </Text>
            </PressableScale>
          ))}
        </View>
      ) : null}
    </MyCard>
  );
}

// ─── Social Memory Lane ────────────────────────────────────────────────────

export function MemoriesWidget({ env }: P) {
  if (!env.linked) return null;
  const items = env.extras?.memories ?? [];
  const open = (m: MySpaceSummary['memories'][number]) =>
    m.kind === 'post'
      ? router.push({ pathname: '/posts/[id]', params: { id: m.refId } })
      : m.kind === 'connection'
        ? openPerson(m.refId)
        : router.push({ pathname: '/network/communities/[id]', params: { id: m.refId } });
  return (
    <MyCard tone="memories" icon="time" title="Social Memory Lane" testID="myspace-memories">
      {!env.extras ? (
        env.extrasFailed ? (
          <CardError text="Memories didn’t load." retry={env.reloadExtras} />
        ) : (
          <CardLoading />
        )
      ) : items.length ? (
        items
          .slice(0, env.compact ? 2 : 4)
          .map((m) => (
            <Row
              key={m.key}
              lead={
                m.person ? (
                  <PersonAvatar
                    userId={m.person.userId}
                    name={m.person.displayName}
                    uri={m.person.avatarUrl}
                    size={32}
                  />
                ) : (
                  <Emoji tint={MYSPACE_COLORS.memories[0]}>{m.kind === 'post' ? '📸' : '🏘️'}</Emoji>
                )
              }
              title={m.title}
              detail={m.when}
              onPress={() => open(m)}
            />
          ))
      ) : (
        <CardEmpty
          emoji="🕰️"
          text="No memories on this day yet. Posts and friendships come back here on their anniversaries."
        />
      )}
    </MyCard>
  );
}

// ─── Social Event Calendar ─────────────────────────────────────────────────

export function EventsWidget({ env }: P) {
  const day = (n: number) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`);
  type Item = {
    key: string;
    at: number;
    lead: ReactNode;
    title: string;
    detail: string;
    run: () => void;
  };
  const rows: Item[] = [
    ...env.soonBirthdays.map((b) => ({
      key: `b:${b.userId}`,
      at: Date.now() + b.daysUntil * 86_400_000,
      lead: <Emoji tint="#EC4899">🎂</Emoji>,
      title: `${b.displayName}’s birthday`,
      detail: day(b.daysUntil),
      run: () => router.push({ pathname: '/birthday/[id]', params: { id: b.userId } }),
    })),
    ...(env.extras?.events ?? []).map((e) => ({
      key: e.key,
      at: new Date(e.startsAt).getTime(),
      lead: <Emoji tint={MYSPACE_COLORS.events[0]}>📅</Emoji>,
      title: e.title,
      detail: `${new Date(e.startsAt).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}${e.where ? ` · ${e.where}` : ''} · ${hostName(e.host)}`,
      run: () => router.push({ pathname: '/posts/[id]', params: { id: e.postId } }),
    })),
  ].sort((a, b) => a.at - b.at);
  return (
    <MyCard
      tone="events"
      icon="calendar"
      title="Social Calendar"
      action={{ label: 'All', run: () => go('/celebrations') }}
      testID="myspace-events"
    >
      {rows.length ? (
        rows
          .slice(0, env.compact ? 3 : 5)
          .map((r) => (
            <Row key={r.key} lead={r.lead} title={r.title} detail={r.detail} onPress={r.run} />
          ))
      ) : (
        <CardEmpty
          emoji="📆"
          text="No birthdays or events coming up. Post an event to invite your people."
        />
      )}
    </MyCard>
  );
}

const hostName = (p: MySpacePerson) => p.displayName.split(' ')[0] ?? p.displayName;

/** Every widget by id (the screen renders them in the saved order). */
export const MYSPACE_PHONE_WIDGETS: Record<MySpaceWidgetId, (p: P) => ReactNode> = {
  stories: StoriesWidget,
  actions: ActionsWidget,
  'for-you': ForYouWidget,
  mission: MissionWidget,
  feed: FeedWidget,
  radar: RadarWidget,
  friends: FriendsWidget,
  messages: MessagesWidget,
  games: GamesWidget,
  streaks: StreaksWidget,
  avatar: AvatarWidget,
  communities: CommunitiesWidget,
  discover: DiscoverWidget,
  achievements: AchievementsWidget,
  insights: InsightsWidget,
  circles: CirclesWidget,
  memories: MemoriesWidget,
  events: EventsWidget,
  journey: JourneyWidget,
};

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  action: {
    width: '22%',
    minWidth: 72,
    flexGrow: 1,
    alignItems: 'center',
    gap: 6,
    paddingVertical: space.sm,
    paddingHorizontal: 4,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  actionIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blip: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blipMe: { position: 'absolute', width: 14, height: 14, borderRadius: 7 },
  radarMore: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1,
  },
  radarLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.xs },
  radarLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  stat: { flex: 1, alignItems: 'center', paddingVertical: space.sm, borderRadius: radius.md },
  small: {
    paddingHorizontal: 12,
    height: 30,
    borderRadius: 15,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  tile: {
    width: '31%',
    flexGrow: 1,
    padding: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: 2,
  },
  shortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
  },
  tag: { paddingHorizontal: 10, height: 30, borderRadius: 15, justifyContent: 'center' },
  badgeTile: {
    width: '31%',
    flexGrow: 1,
    alignItems: 'center',
    gap: 4,
    padding: space.sm,
    borderRadius: radius.md,
  },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 64 },
});
