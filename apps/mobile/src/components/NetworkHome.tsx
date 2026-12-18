import { Ionicons } from '@expo/vector-icons';
import { useI18n, useT } from '@sampledge/i18n/react';
import type {
  Community,
  ConnectionRequest,
  MyNetworkProfile,
  StatusFeed,
} from '@sampledge/contracts';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { isUnjoinedChannel } from '../lib/access';
import {
  count,
  pendingForCommunity,
  withPendingCommunities,
  withPendingProfile,
  withPendingRequests,
} from '../lib/network';
import { useApp, useWorkspace } from '../state/AppProvider';
import { useConversations, usePeople } from '../state/hooks';
import { useNet, useNetPending } from '../state/useNetwork';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { ConnectivityBanner } from './Connectivity';
import { ConversationRow } from './ConversationRow';
import { FeatureHelp } from './FeatureHelp';
import { HomeHero, StatTile } from './home/Dashboard';
import { BirthdaysTodayCard, BirthdayTakeover } from './Celebrations';
import { Glass } from './Glass';
import {
  CommunityAvatar,
  Empty,
  PersonRow,
  QueuedTag,
  Section,
  SmallButton,
  Tag,
} from './NetworkBits';
import { Screen } from './Screen';
import { StatusStrip } from './StatusStrip';
import { Text } from './Text';

/** Home in SampConnect Network: requests waiting, recent chats and the way back to work. */
export function NetworkHome() {
  const t = useT();
  const { fmt } = useI18n();
  const { theme, org } = useTheme();
  const c = theme.colors;
  const { sessions } = useApp();
  const { selfId } = useWorkspace();
  const nameOf = usePeople();
  const { conversations } = useConversations();
  const pending = useNetPending();
  const me = useNet<MyNetworkProfile>('/v1/network/me');
  const req = useNet<{ incoming: ConnectionRequest[]; outgoing: ConnectionRequest[] }>(
    '/v1/network/requests',
  );
  const communities = useNet<Community[]>('/v1/network/communities');
  const mine = withPendingCommunities(communities.data ?? [], pending).slice(0, 3);
  const profile = me.data ? withPendingProfile(me.data, pending) : null;
  const incoming = req.data ? withPendingRequests(req.data, pending).incoming : [];
  const recent = conversations.filter((x) => !isUnjoinedChannel(x)).slice(0, 5);
  const work = sessions.isPersonal ? null : sessions.primary;
  const feed = useNet<StatusFeed>('/v1/network/statuses');
  const newStatuses = feed.data ? feed.data.people.reduce((n, p) => n + p.unseen, 0) : 0;
  const unread = conversations
    .filter((x) => !isUnjoinedChannel(x))
    .reduce((n, x) => n + x.unread, 0);

  return (
    <Screen edges={[]}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 120 }}>
        <HomeHero
          name={profile?.displayName ?? t('there')}
          userId={selfId}
          context={`${fmt.dayMonth(new Date())}${profile ? ` · @${profile.handle}` : ''}`}
          statusLine={profile?.headline || null}
          summary={[
            unread
              ? t('{n, plural, one {# unread message} other {# unread messages}}', { n: unread })
              : null,
            newStatuses
              ? t('{n, plural, one {# new status update} other {# new status updates}}', {
                  n: newStatuses,
                })
              : null,
            incoming.length
              ? t('{n, plural, one {# connection request} other {# connection requests}}', {
                  n: incoming.length,
                })
              : null,
          ].filter((x): x is string => !!x)}
          right={<FeatureHelp id="network" size={22} />}
          style={{ marginHorizontal: 0, marginTop: 0 }}
        />
        <View style={styles.stats}>
          <StatTile
            index={0}
            section="messages"
            icon="chatbubble-ellipses"
            label="Unread"
            value={unread}
            sub={unread ? 'from your connections' : 'All read'}
            onPress={() => router.push('/messages')}
          />
          <StatTile
            index={1}
            section="statuses"
            icon="aperture"
            label="New statuses"
            value={feed.data ? newStatuses : null}
            sub={feed.data ? `${feed.data.people.length} people sharing` : 'Loading'}
          />
        </View>
        <View style={styles.stats}>
          <StatTile
            index={2}
            section="network"
            icon="person-add"
            label="Requests"
            value={req.data ? incoming.length : null}
            sub={incoming.length ? 'waiting for you' : 'None waiting'}
            onPress={() => router.push({ pathname: '/people', params: { tab: 'requests' } })}
          />
          <StatTile
            index={3}
            section="communities"
            icon="people"
            label="Connections"
            value={profile ? profile.counts.connections : null}
            sub={
              profile
                ? `${count(profile.counts.followers, 'follower')} · ${profile.counts.following} following`
                : ''
            }
            onPress={() => router.push({ pathname: '/people', params: { tab: 'connections' } })}
          />
        </View>
        <ConnectivityBanner />
        <BirthdayTakeover />
        <StatusStrip me={profile} />
        <BirthdaysTodayCard />

        {work ? (
          <Pressable
            onPress={() => void sessions.openWork()}
            accessibilityRole="button"
            accessibilityLabel={`Switch to Work: ${org?.organizationName ?? work.tenant.name}`}
          >
            <Glass style={styles.space}>
              <Ionicons name="business-outline" size={20} color={c.accent} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">Work: {org?.organizationName ?? work.tenant.name}</Text>
                <Text variant="meta" tone="muted">
                  Back to your organization. Each space keeps its own chats, offline too.
                </Text>
              </View>
              <Ionicons name="swap-horizontal" size={18} color={c.textSubtle} />
            </Glass>
          </Pressable>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.quick}
        >
          {(
            [
              ['search', 'Find people', () => router.push('/people')],
              ['person-add-outline', 'Invite', () => router.push('/network/invite')],
              [
                'chatbubble-outline',
                'Message a connection',
                () => router.push({ pathname: '/people', params: { tab: 'connections' } }),
              ],
              ['people-circle-outline', 'Communities', () => router.push('/network/communities')],
              ['id-card-outline', 'My profile', () => router.push('/network/profile')],
            ] as const
          ).map(([icon, label, go]) => (
            <Pressable
              key={label}
              onPress={go}
              accessibilityRole="button"
              accessibilityLabel={label}
              style={[
                styles.q,
                { backgroundColor: alpha(c.accent, 0.1), borderColor: alpha(c.accent, 0.25) },
              ]}
            >
              <Ionicons name={icon} size={18} color={c.accent} />
              <Text variant="label" tone="accent">
                {label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        <Section
          title={`Requests waiting for you (${incoming.length})`}
          right={
            incoming.length ? (
              <SmallButton
                title="See all"
                onPress={() => router.push({ pathname: '/people', params: { tab: 'requests' } })}
              />
            ) : null
          }
        >
          {incoming.length ? (
            incoming
              .slice(0, 3)
              .map((r, i) => (
                <PersonRow
                  key={r.requestId}
                  person={r.person}
                  divider={i > 0}
                  tags={r.message ? <Tag text={`“${r.message.slice(0, 40)}”`} /> : undefined}
                />
              ))
          ) : (
            <Empty
              icon="people-outline"
              title="No requests waiting"
              body="Find people by their Connect ID, or invite someone who isn’t here yet."
            />
          )}
        </Section>

        <Section title="Recent chats">
          {recent.length ? (
            recent.map((x) => (
              <ConversationRow key={x.conversationId} c={x} nameOf={nameOf} selfId={selfId} />
            ))
          ) : (
            <Empty
              icon="chatbubbles-outline"
              title="No chats yet"
              body="Message a connection to start."
            />
          )}
        </Section>

        <Section
          title="Communities"
          right={
            <SmallButton title="See all" onPress={() => router.push('/network/communities')} />
          }
        >
          {mine.length ? (
            mine.map((x, i) => (
              <Pressable
                key={x.communityId}
                onPress={() =>
                  router.push({
                    pathname: '/network/communities/[id]',
                    params: { id: x.communityId },
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={x.name}
                style={[
                  styles.community,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                ]}
              >
                <CommunityAvatar name={x.name} color={x.avatarColor} size={38} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {x.name}
                  </Text>
                  <Text variant="meta" tone="muted">
                    {count(x.memberCount, 'member')}
                    {x.myStatus === 'pending' ? ' · waiting for approval' : ''}
                  </Text>
                </View>
                {pendingForCommunity(x.communityId, pending) ? <QueuedTag /> : null}
              </Pressable>
            ))
          ) : (
            <Empty
              icon="people-circle-outline"
              title="No communities yet"
              body="Create one, or discover public communities."
            />
          )}
        </Section>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  space: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  quick: { gap: space.sm },
  stats: { flexDirection: 'row', gap: space.md },
  q: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  community: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
});
