import { Ionicons } from '@expo/vector-icons';
import {
  HUB_CATEGORIES,
  HUB_GAME_BY_ID,
  filterHubGames,
  hubGameTitle,
  type HubCategory,
  type HubGame,
  type LeaderboardRow,
  type MyGames,
  type RoomView,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { PersonAvatar } from '../../components/Avatar';
import { AvatarArt, useAvatarLookup, useAvatarMotion } from '../../lib/avatar';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useGamesApi, useGamesHub } from '../../lib/gamesHub';
import { useWorkspace } from '../../state/AppProvider';
import { usePeople } from '../../state/hooks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

type Tab = 'play' | 'rooms' | 'board' | 'me';

/** Games (docs/games-hub.md): daily challenges, solo, vs computer and multiplayer, leaderboards. */
function GamesHome() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { hub, error, reload } = useGamesHub();
  const [tab, setTab] = useState<Tab>('play');
  const [refreshing, setRefreshing] = useState(false);
  const me = hub?.me;

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Games' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void reload().finally(() => setRefreshing(false));
            }}
          />
        }
        testID="games-hub"
      >
        <LinearGradient
          colors={['#4F46E5', '#7C3AED', '#DB2777']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text variant="overline" style={{ color: '#fff', opacity: 0.9 }}>
            ✨ GAMES
          </Text>
          <Text variant="display" style={{ color: '#fff' }}>
            Play, puzzle and compete
          </Text>
          {me ? (
            <View style={styles.heroStats}>
              <HeroStat label="This week" value={`${me.pointsThisWeek} pts`} />
              <HeroStat label="Rank" value={me.rankThisWeek ? `#${me.rankThisWeek}` : '–'} />
              <HeroStat label="Streak" value={`🔥 ${me.streak}`} />
              <HeroStat label="Wins" value={String(me.wins)} />
            </View>
          ) : null}
          <View style={styles.tabs}>
            {(
              [
                ['play', 'Play'],
                ['rooms', `My games${hub?.rooms.length ? ` (${hub.rooms.length})` : ''}`],
                ['board', 'Leaderboard'],
                ['me', 'My stats'],
              ] as [Tab, string][]
            ).map(([id, label]) => (
              <Pressable
                key={id}
                onPress={() => setTab(id)}
                style={[
                  styles.tab,
                  { backgroundColor: tab === id ? '#fff' : 'rgba(255,255,255,0.18)' },
                ]}
              >
                <Text variant="label" style={{ color: tab === id ? '#4F46E5' : '#fff' }}>
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
        </LinearGradient>
        {error && !hub ? <Text tone="danger">{error}</Text> : null}
        {!hub && !error ? <Text tone="muted">Loading games…</Text> : null}
        {hub && !hub.settings.enabled ? (
          <Text tone="muted">Your workspace owner has turned games off.</Text>
        ) : null}
        {hub && hub.settings.enabled && tab === 'play' ? (
          <PlayTab hubGames={hub.games} hub={hub} />
        ) : null}
        {hub && tab === 'rooms' ? <Rooms rooms={[...hub.rooms, ...hub.openRooms]} /> : null}
        {hub && tab === 'board' ? <Board /> : null}
        {hub && tab === 'me' ? <Me /> : null}
      </ScrollView>
    </Screen>
  );
}
export default withSection('games', GamesHome);

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.heroStat}>
      <Text variant="meta" style={{ color: '#fff', opacity: 0.85 }}>
        {label}
      </Text>
      <Text variant="bodyStrong" style={{ color: '#fff' }}>
        {value}
      </Text>
    </View>
  );
}

function Section({
  title,
  sub,
  children,
}: {
  title: string;
  sub?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <Text variant="title">{title}</Text>
        {sub ? (
          <Text variant="meta" tone="muted">
            {sub}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function PlayTab({
  hub,
  hubGames,
}: {
  hub: NonNullable<ReturnType<typeof useGamesHub>['hub']>;
  hubGames: HubGame[];
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { selfId } = useWorkspace();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<HubCategory | 'all'>('all');
  const list = filterHubGames(hubGames, { q, category: cat });
  const invites = hub.rooms.filter(
    (r) =>
      r.status === 'lobby' && r.members.some((m) => m.userId === selfId && m.status === 'invited'),
  );
  return (
    <>
      {invites.map((r) => (
        <Pressable
          key={r.roomId}
          onPress={() => router.push({ pathname: '/games/room/[id]', params: { id: r.roomId } })}
          style={[
            styles.invite,
            { borderColor: alpha(c.accent, 0.5), backgroundColor: alpha(c.accent, 0.12) },
          ]}
        >
          <Text style={{ fontSize: 24 }}>{HUB_GAME_BY_ID[r.game]?.emoji}</Text>
          <Text variant="bodyStrong" style={{ flex: 1 }}>
            You’re invited to {hubGameTitle(r.game)}
          </Text>
          <Text tone="accent">Open</Text>
        </Pressable>
      ))}
      {hub.settings.dailyChallenges && hub.daily.games.length ? (
        <Section
          title="Today’s challenges"
          sub={hub.daily.streak ? `🔥 ${hub.daily.streak}-day streak` : 'Same puzzle for everyone'}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: space.sm }}
          >
            {hub.daily.games.map((d) => {
              const g = HUB_GAME_BY_ID[d.game];
              if (!g) return null;
              return (
                <Pressable
                  key={d.game}
                  disabled={d.done}
                  onPress={() =>
                    router.push({
                      pathname: '/games/play',
                      params: { game: g.id, mode: 'solo', daily: '1' },
                    })
                  }
                  testID={`daily-${d.game}`}
                >
                  <LinearGradient
                    colors={g.colors}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.daily}
                  >
                    <Text style={{ fontSize: 30 }}>{g.emoji}</Text>
                    <Text variant="bodyStrong" style={{ color: '#fff' }}>
                      {g.title}
                    </Text>
                    <Text variant="meta" style={{ color: '#fff', opacity: 0.9 }}>
                      {d.done
                        ? `✓ ${d.score}${d.rank ? ` · #${d.rank}` : ''}`
                        : `${d.players} played · Play`}
                    </Text>
                  </LinearGradient>
                </Pressable>
              );
            })}
          </ScrollView>
        </Section>
      ) : null}
      <View style={[styles.search, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}>
        <Ionicons name="search" size={16} color={c.textSubtle} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={`Search ${hubGames.length} games`}
          placeholderTextColor={c.textSubtle}
          style={{ flex: 1, color: c.text, paddingVertical: 10 }}
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {[
          { id: 'all' as const, title: 'All', emoji: '🎮' },
          ...HUB_CATEGORIES.filter((x) => !hub.settings.hiddenCategories.includes(x.id)),
        ].map((x) => (
          <Pressable
            key={x.id}
            onPress={() => setCat(x.id)}
            style={[
              styles.chip,
              { backgroundColor: cat === x.id ? c.accent : c.surfaceRaised, borderColor: c.border },
            ]}
          >
            <Text variant="label" style={{ color: cat === x.id ? c.onAccent : c.text }}>
              {x.emoji} {x.title}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.grid}>
        {list.map((g) => (
          <Tile key={g.id} g={g} />
        ))}
      </View>
    </>
  );
}

function Tile({ g }: { g: HubGame }) {
  const { theme } = useTheme();
  const multi = g.modes.some((m) => m === 'two' || m === 'group' || m === 'teams');
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/games/game/[id]', params: { id: g.id } })}
      style={[
        styles.tile,
        { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.border },
      ]}
      testID={`game-tile-${g.id}`}
    >
      <LinearGradient
        colors={g.colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.tileArt}
      >
        <Text style={{ fontSize: 34 }}>{g.emoji}</Text>
        <View style={styles.tileBadge}>
          <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>
            {multi ? 'Multiplayer' : 'Solo'}
          </Text>
        </View>
      </LinearGradient>
      <View style={{ padding: 8, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {g.title}
        </Text>
        <Text variant="meta" tone="muted" numberOfLines={2}>
          {g.blurb}
        </Text>
        <Text variant="meta" tone="subtle">
          ⏱ {g.minutes}
          {g.players.max > 1 ? ` · ${g.players.min}-${g.players.max} players` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

function Rooms({ rooms }: { rooms: RoomView[] }) {
  const { theme } = useTheme();
  const { selfId } = useWorkspace();
  const nameOf = usePeople();
  if (!rooms.length)
    return <Text tone="muted">No games going on. Pick a multiplayer game and invite people.</Text>;
  return (
    <View style={{ gap: space.sm }}>
      {rooms.map((r) => {
        const g = HUB_GAME_BY_ID[r.game];
        const mine = r.members.find((m) => m.userId === selfId);
        const turn = r.status === 'active' && r.toMove.includes(selfId);
        return (
          <Pressable
            key={r.roomId}
            onPress={() => router.push({ pathname: '/games/room/[id]', params: { id: r.roomId } })}
            style={[
              styles.room,
              { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.border },
            ]}
            testID="room-row"
          >
            <Text style={{ fontSize: 26 }}>{g?.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{hubGameTitle(r.game)}</Text>
              <Text variant="meta" tone="muted">
                {r.hostId === selfId ? 'You host' : `${nameOf(r.hostId).split(' ')[0]} hosts`} ·{' '}
                {r.members.filter((m) => m.status === 'joined').length}/{r.max} joined
              </Text>
            </View>
            <Text variant="label" tone={turn || mine?.status === 'invited' ? 'accent' : 'muted'}>
              {turn
                ? 'Your turn'
                : mine?.status === 'invited'
                  ? 'Invited'
                  : !mine
                    ? 'Open'
                    : r.status === 'lobby'
                      ? 'Waiting'
                      : 'Playing'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Board() {
  const api = useGamesApi();
  const { theme } = useTheme();
  const nameOf = usePeople();
  const [period, setPeriod] = useState<'week' | 'month' | 'all'>('week');
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  useEffect(() => {
    void api.leaderboard(period).then((r) => setRows(r.enabled ? r.rows : []));
  }, [api, period]);
  // Avatar Studio looks where each person's avatar privacy allows (docs/avatar-studio.md).
  const avatarFor = useAvatarLookup(rows?.map((r) => r.id) ?? []);
  const motion = useAvatarMotion();
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['week', 'month', 'all'] as const).map((p) => (
          <Pressable
            key={p}
            onPress={() => setPeriod(p)}
            style={[
              styles.chip,
              {
                backgroundColor: period === p ? theme.colors.accent : theme.colors.surfaceRaised,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Text
              variant="label"
              style={{ color: period === p ? theme.colors.onAccent : theme.colors.text }}
            >
              {p === 'week' ? 'This week' : p === 'month' ? 'This month' : 'All time'}
            </Text>
          </Pressable>
        ))}
      </View>
      {rows?.map((r) => (
        <View
          key={r.id}
          style={[
            styles.room,
            {
              backgroundColor: r.me ? alpha(theme.colors.accent, 0.14) : theme.colors.surfaceRaised,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <Text variant="title" style={{ width: 40 }}>
            {r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : `#${r.rank}`}
          </Text>
          {avatarFor(r.id) ? (
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                overflow: 'hidden',
                backgroundColor: theme.colors.surfaceSunken,
              }}
            >
              <AvatarArt
                spec={avatarFor(r.id)!}
                size={40}
                idPrefix={`lb${r.id}`}
                animate={motion && r.rank === 1 ? 'bounce' : 'none'}
                label={`${r.name ?? nameOf(r.id)}’s avatar`}
              />
            </View>
          ) : (
            <PersonAvatar userId={r.id} name={r.name ?? nameOf(r.id)} size={32} />
          )}
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{r.me ? 'You' : (r.name ?? nameOf(r.id))}</Text>
            <Text variant="meta" tone="muted">
              {r.wins} wins · {r.played} played
            </Text>
          </View>
          <Text variant="bodyStrong">{r.points} pts</Text>
        </View>
      ))}
      {rows && !rows.length ? <Text tone="muted">No scores yet.</Text> : null}
    </View>
  );
}

function Me() {
  const api = useGamesApi();
  const { theme } = useTheme();
  const { engine } = useWorkspace();
  const [me, setMe] = useState<MyGames | null>(null);
  const load = useCallback(() => void api.me().then(setMe), [api]);
  useEffect(() => {
    load();
    return engine.events.on('games', load);
  }, [load, engine]);
  if (!me) return <Text tone="muted">Loading…</Text>;
  const s = me.stats;
  return (
    <View style={{ gap: space.lg }}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {[
          ['Points', s.points, '#6366F1'],
          ['Wins', s.wins, '#16A34A'],
          ['Played', s.played, '#0EA5E9'],
          ['Best streak', s.bestStreak, '#F59E0B'],
        ].map(([l, v, col]) => (
          <View
            key={l as string}
            style={[
              styles.big,
              {
                backgroundColor: theme.colors.surfaceRaised,
                borderColor: theme.colors.border,
                borderTopColor: col as string,
              },
            ]}
          >
            <Text variant="overline" tone="subtle">
              {l as string}
            </Text>
            <Text variant="display" style={{ color: col as string }}>
              {v as number}
            </Text>
          </View>
        ))}
      </View>
      {me.saved.length ? (
        <Section title="Carry on">
          {me.saved.map((x) => (
            <Pressable
              key={x.sessionId}
              onPress={() =>
                router.push({
                  pathname: '/games/play',
                  params: {
                    game: x.game,
                    mode: 'solo',
                    difficulty: x.difficulty,
                    resume: x.sessionId,
                  },
                })
              }
              style={[
                styles.room,
                { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.border },
              ]}
            >
              <Text style={{ fontSize: 22 }}>{HUB_GAME_BY_ID[x.game]?.emoji}</Text>
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                {hubGameTitle(x.game)}
              </Text>
              <Text tone="accent">Resume</Text>
            </Pressable>
          ))}
        </Section>
      ) : null}
      <Section
        title="Badges"
        sub={`${me.achievements.filter((a) => a.earnedAt).length} of ${me.achievements.length}`}
      >
        <View style={styles.grid}>
          {me.achievements.map((a) => (
            <View
              key={a.id}
              style={[
                styles.badge,
                {
                  backgroundColor: a.earnedAt ? alpha('#F59E0B', 0.14) : theme.colors.surfaceRaised,
                  borderColor: a.earnedAt ? alpha('#F59E0B', 0.5) : theme.colors.border,
                  opacity: a.earnedAt ? 1 : 0.5,
                },
              ]}
            >
              <Text style={{ fontSize: 26 }}>{a.emoji}</Text>
              <Text variant="label" style={{ textAlign: 'center' }}>
                {a.title}
              </Text>
            </View>
          ))}
        </View>
      </Section>
      <Section title="Recent games">
        {me.history.slice(0, 12).map((h) => (
          <View
            key={h.id}
            style={[
              styles.room,
              { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.border },
            ]}
          >
            <Text style={{ fontSize: 20 }}>{HUB_GAME_BY_ID[h.game]?.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{hubGameTitle(h.game)}</Text>
              <Text variant="meta" tone="muted" numberOfLines={1}>
                {h.summary}
              </Text>
            </View>
            <Text variant="label" tone={h.won ? 'accent' : 'muted'}>
              {h.won ? 'Won' : h.draw ? 'Draw' : 'Played'} · +{h.points}
            </Text>
          </View>
        ))}
      </Section>
      <Section title="Game privacy">
        <Pressable
          onPress={() =>
            void api
              .setPrefs({ ...me.prefs, leaderboards: !me.prefs.leaderboards })
              .then((prefs) => setMe({ ...me, prefs }))
          }
        >
          <Text>{me.prefs.leaderboards ? '☑' : '☐'} Show me on leaderboards</Text>
        </Pressable>
        <Pressable
          onPress={() =>
            void api
              .setPrefs({
                ...me.prefs,
                invites: me.prefs.invites === 'everyone' ? 'nobody' : 'everyone',
              })
              .then((prefs) => setMe({ ...me, prefs }))
          }
        >
          <Text>{me.prefs.invites === 'everyone' ? '☑' : '☐'} Let people invite me to games</Text>
        </Pressable>
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 24, padding: space.lg, gap: space.sm },
  heroStats: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  heroStat: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  tab: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  invite: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  daily: {
    width: 150,
    height: 120,
    borderRadius: 18,
    padding: 12,
    justifyContent: 'flex-end',
    gap: 2,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
  },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: StyleSheet.hairlineWidth,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    width: '48%',
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  tileArt: { height: 78, alignItems: 'center', justifyContent: 'center' },
  tileBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  room: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  big: {
    width: '48%',
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 3,
    padding: 12,
  },
  badge: {
    width: '30%',
    alignItems: 'center',
    gap: 4,
    padding: 10,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
});
