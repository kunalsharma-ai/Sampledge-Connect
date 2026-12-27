import { Ionicons } from '@expo/vector-icons';
import { withVoiceShortcut } from '../components/voice/VoiceShortcut';
import { AvatarNameBadge } from '../components/AvatarStatus';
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
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Avatar } from '../components/Avatar';
import { FeatureHelp } from '../components/FeatureHelp';
import { PresenceBadge } from '../components/PresenceBadge';
import { Text } from '../components/Text';
import { useApp, useWorkspace } from '../state/AppProvider';
import { useAvatarUri, useCalls, useConversations, useNow } from '../state/hooks';
import { usePresenceMap, useTeamStatus } from '../state/useTeamStatus';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { useCallChoices } from '../lib/features';

type IconName = keyof typeof Ionicons.glyphMap;

const TILES: { id: TeamFilter; label: string; icon: IconName; colors: [string, string] }[] = [
  { id: 'available', label: 'Available', icon: 'radio', colors: ['#16A34A', '#22C55E'] },
  { id: 'in_call', label: 'In a call', icon: 'call', colors: ['#6D28D9', '#A855F7'] },
  { id: 'busy', label: 'Busy', icon: 'remove-circle', colors: ['#BE123C', '#F43F5E'] },
  { id: 'away', label: 'Away', icon: 'time', colors: ['#D97706', '#FBBF24'] },
  { id: 'offline', label: 'Offline', icon: 'cloud-offline', colors: ['#475569', '#94A3B8'] },
  { id: 'today', label: 'Signed in today', icon: 'log-in', colors: ['#0369A1', '#06B6D4'] },
];

const tileCount = (id: TeamFilter, c: ReturnType<typeof teamCounts>) =>
  id === 'offline'
    ? c.byBucket.offline + c.byBucket.hidden
    : id === 'today'
      ? c.signedInToday
      : c.byBucket[id as TeamBucket];

/**
 * Team status (docs/team-status.md): colleagues (work account) or connections (personal
 * account) with live presence, last seen, counts, filters and one-tap Message / Call.
 */
export default function TeamStatus() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const calls = useCalls();
  const { conversations } = useConversations();
  const team = useTeamStatus();
  const now = new Date(useNow());
  const [filter, setFilter] = useState<TeamFilter>('all');
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const members = useMemo(() => team.data?.members ?? [], [team.data]);
  const ids = useMemo(() => members.map((m) => m.userId), [members]);
  const live = usePresenceMap(ids);
  const viewOf = (id: string): PresenceView | undefined =>
    live(id) ?? members.find((m) => m.userId === id)?.presence;
  const counts = teamCounts(ids.map(viewOf), now);
  const shown = sortTeam(
    members.filter(
      (m) => matchesTeamQuery(m, query) && matchesTeamFilter(m, viewOf(m.userId), filter, now),
    ),
    viewOf,
  );
  const network = team.data?.scope === 'connections';
  const offline = engineState?.connectivity === 'offline';
  const canCall = !offline && calls.config?.enabled !== false;

  const dmWith = async (userId: string) => {
    const dm = conversations.find(
      (x) => x.kind === 'dm' && x.memberIds.includes(userId) && x.memberIds.length === 2,
    );
    return (
      dm?.conversationId ?? (await engine.createConversation({ kind: 'dm', memberIds: [userId] }))
    );
  };
  const message = async (userId: string) => {
    const id = await dmWith(userId);
    router.push({ pathname: '/conversation/[id]', params: { id } });
  };
  const call = async (userId: string) => {
    const id = await dmWith(userId);
    const liveCall = calls.live[id];
    const cur = liveCall
      ? await engine.calls.join(liveCall.callId, 'audio')
      : await engine.calls.start(id, 'audio');
    if (cur) router.push({ pathname: '/call/[id]', params: { id: cur.call.callId } });
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Team status',
          headerRight: withVoiceShortcut(() => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <FeatureHelp id="team-status" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Online alerts"
                hitSlop={8}
                onPress={() => router.push('/settings/notifications')}
              >
                <Ionicons name="notifications-outline" size={22} color={c.text} />
              </Pressable>
            </View>
          )),
        }}
      />
      <ScrollView
        style={{ flex: 1, backgroundColor: c.background }}
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxxl }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await team.refresh();
              setRefreshing(false);
            }}
          />
        }
        testID="team-status"
      >
        {offline ? (
          <View style={[styles.note, { backgroundColor: alpha(c.warning, 0.12) }]}>
            <Ionicons name="cloud-offline-outline" size={16} color={c.warning} />
            <Text variant="meta" style={{ flex: 1 }}>
              Offline. Showing the team as it was at your last connection.
            </Text>
          </View>
        ) : null}

        <View style={styles.hero}>
          <LinearGradient
            colors={['#0F766E', '#0B4F4A', '#0B1E3A']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View style={styles.pct}>
              <Text variant="heading" style={{ color: '#fff' }}>
                {counts.total ? Math.round((counts.online / counts.total) * 100) : 0}%
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="overline" style={{ color: alpha('#FFFFFF', 0.7) }} numberOfLines={1}>
                {network ? 'Your connections' : (team.data?.name ?? 'Your team')}
              </Text>
              <Text variant="heading" style={{ color: '#fff' }}>
                {counts.online} of {counts.total} online now
              </Text>
              <Text variant="meta" style={{ color: alpha('#FFFFFF', 0.8) }}>
                {counts.signedInToday} signed in today · {counts.byBucket.in_call} in a call
              </Text>
            </View>
            <View style={styles.live}>
              <View style={[styles.dot, { backgroundColor: '#6EE7B7' }]} />
              <Text variant="meta" style={{ color: '#fff' }}>
                Live
              </Text>
            </View>
          </View>
          <View style={styles.tiles}>
            {TILES.map((t) => {
              const on = filter === t.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => setFilter(on ? 'all' : t.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${tileCount(t.id, counts)} ${t.label}`}
                  style={[styles.tile, on && { borderColor: '#fff', borderWidth: 2 }]}
                  testID={`team-count-${t.id}`}
                >
                  <LinearGradient colors={t.colors} style={styles.tileIcon}>
                    <Ionicons name={t.icon} size={16} color="#fff" />
                  </LinearGradient>
                  <View style={{ flex: 1 }}>
                    <Text variant="heading" style={{ color: '#fff' }}>
                      {tileCount(t.id, counts)}
                    </Text>
                    <Text variant="meta" style={{ color: alpha('#FFFFFF', 0.8) }} numberOfLines={1}>
                      {t.label}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={[styles.search, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Ionicons name="search" size={16} color={c.textSubtle} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={network ? 'Search connections' : 'Search name, title, team'}
            placeholderTextColor={c.textSubtle}
            style={{ flex: 1, color: c.text, paddingVertical: 8 }}
          />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.sm }}
        >
          {TEAM_FILTERS.map((f) => {
            const on = filter === f;
            const dot = f !== 'all' && f !== 'today' && f !== 'favourites';
            return (
              <Pressable
                key={f}
                onPress={() => setFilter(f)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={[
                  styles.chip,
                  {
                    borderColor: on ? c.accent : c.border,
                    backgroundColor: on ? c.accent : c.surface,
                  },
                ]}
              >
                {dot ? (
                  <View
                    style={[styles.dot, { backgroundColor: TEAM_BUCKET_COLOR[f as TeamBucket] }]}
                  />
                ) : f === 'favourites' ? (
                  <Ionicons name="star" size={12} color={on ? c.onAccent : c.warning} />
                ) : null}
                <Text variant="label" style={{ color: on ? c.onAccent : c.textMuted }}>
                  {TEAM_FILTER_LABEL[f]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {team.data && shown.length === 0 ? (
          <View style={{ alignItems: 'center', padding: space.xl, gap: space.xs }}>
            <Ionicons name="people-outline" size={36} color={c.textSubtle} />
            <Text variant="heading">
              {members.length === 0
                ? network
                  ? 'No connections yet'
                  : 'You’re the only one here'
                : 'Nobody matches'}
            </Text>
            <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
              {members.length === 0
                ? 'Connect with friends and colleagues to see when they’re online.'
                : 'Try another filter or search.'}
            </Text>
          </View>
        ) : null}

        {shown.map((m) => (
          <PersonCard
            key={m.userId}
            m={m}
            view={viewOf(m.userId)}
            now={now}
            canCall={canCall}
            onMessage={() => void message(m.userId)}
            onCall={() => void call(m.userId)}
            onStar={() => team.setFavourite(m.userId, !m.favourite)}
            onOpen={() =>
              router.push(
                network
                  ? { pathname: '/network/person/[id]', params: { id: m.userId } }
                  : { pathname: '/person/[id]', params: { id: m.userId } },
              )
            }
          />
        ))}
      </ScrollView>
    </>
  );
}

function PersonCard({
  m,
  view,
  now,
  canCall,
  onMessage,
  onCall,
  onStar,
  onOpen,
}: {
  m: TeamMember;
  view: PresenceView | undefined;
  now: Date;
  canCall: boolean;
  onMessage(): void;
  onCall(): void;
  onStar(): void;
  onOpen(): void;
}) {
  const voiceOn = useCallChoices().voice;
  const { theme } = useTheme();
  const c = theme.colors;
  const dirUri = useAvatarUri(m.userId);
  const bucket = teamBucketOf(view);
  const color = TEAM_BUCKET_COLOR[bucket];
  const line = presenceLine(view, now) ?? 'Presence hidden';
  return (
    <View
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
      testID={`team-card-${m.userId}`}
    >
      <LinearGradient
        colors={[alpha(color, 0.95), alpha(color, 0.45), alpha(color, 0.08)]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.band}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={`Open ${m.displayName}’s profile`}
        >
          <View style={[styles.ring, { borderColor: color, shadowColor: color }]}>
            <Avatar name={m.displayName} size={58} uri={dirUri ?? m.avatarUrl} />
          </View>
          {view?.status ? (
            <View style={{ position: 'absolute', right: 0, bottom: 0 }}>
              <PresenceBadge status={view.status} size={18} />
            </View>
          ) : null}
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
              {m.displayName}
            </Text>
            <AvatarNameBadge userId={m.userId} size={22} />
          </View>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {[m.title, m.department].filter(Boolean).join(' · ') || (m.guest ? 'Guest' : ' ')}
          </Text>
          <View style={[styles.pill, { backgroundColor: alpha(color, 0.14) }]}>
            <View style={[styles.dot, { backgroundColor: color }]} />
            <Text variant="meta" style={{ color, fontWeight: '600' }} numberOfLines={1}>
              {bucket === 'hidden' ? TEAM_BUCKET_LABEL.hidden : line}
            </Text>
          </View>
          {m.statusEmoji || m.statusText ? (
            <Text variant="meta" tone="subtle" numberOfLines={1}>
              {m.statusEmoji} {m.statusText}
            </Text>
          ) : null}
        </View>
        <Pressable
          onPress={onStar}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityState={{ selected: m.favourite }}
          accessibilityLabel={m.favourite ? 'Remove from favourites' : 'Add to favourites'}
          style={{ alignSelf: 'flex-start' }}
        >
          <Ionicons
            name={m.favourite ? 'star' : 'star-outline'}
            size={20}
            color={m.favourite ? '#F59E0B' : c.textSubtle}
          />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
        <Pressable
          onPress={onMessage}
          accessibilityRole="button"
          accessibilityLabel={`Message ${m.displayName}`}
          style={[styles.btn, { backgroundColor: c.accent }]}
        >
          <Ionicons name="chatbubble" size={15} color={c.onAccent} />
          <Text variant="label" style={{ color: c.onAccent }}>
            Message
          </Text>
        </Pressable>
        {voiceOn ? (
          <Pressable
            onPress={onCall}
            disabled={!canCall}
            accessibilityRole="button"
            accessibilityLabel={`Call ${m.displayName}`}
            style={[
              styles.btn,
              { backgroundColor: alpha(c.success, 0.14), opacity: canCall ? 1 : 0.4 },
            ]}
          >
            <Ionicons name="call" size={15} color={c.success} />
            <Text variant="label" style={{ color: c.success }}>
              Call
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.md,
  },
  hero: { borderRadius: radius.xl, overflow: 'hidden', padding: space.lg, gap: space.md },
  pct: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 5,
    borderColor: '#34D399',
    alignItems: 'center',
    justifyContent: 'center',
  },
  live: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    width: '48%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  tileIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  card: {
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space.md,
    paddingTop: space.lg,
    overflow: 'hidden',
  },
  band: { position: 'absolute', left: 0, right: 0, top: 0, height: 6 },
  ring: {
    borderWidth: 3,
    borderRadius: 40,
    padding: 2,
    shadowOpacity: 0.5,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    marginTop: 2,
  },
  btn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: radius.pill,
  },
});
