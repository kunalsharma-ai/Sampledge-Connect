import { Ionicons } from '@expo/vector-icons';
import { WalletButton } from '../../components/coin/Wallet';
import { PointsNote, RewardsPolicyCard, RewardsPolicyFirst } from '../../components/rewards/Policy';
import { OnlinePlayersCard } from '../../components/games/match/Online';
import { WeeklyCups } from '../../components/games/WeeklyCups';
import { FindOpponentHero, FloatingFind } from '../../components/games/match/Hero';
import {
  CATEGORY_LOOKS,
  OUTCOME_LABELS,
  anyGameById,
  HUB_CATEGORIES,
  HUB_GAME_BY_ID,
  filterHubGames,
  genresIn,
  mixGames,
  type GameGenre,
  hubGameTitle,
  type HubCategory,
  type HubGame,
  type LeaderboardRow,
  type MyGames,
  type RoomView,
} from '@sampledge/contracts';
import { WORLDS_3D } from '@sampledge/game-boards/look';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Dimensions,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { PersonAvatar } from '../../components/Avatar';
import { CompanyBoard } from '../../components/games/CompanyBoard';
import { GameArt, GameCard } from '../../components/games/GameArt';
import { ContinuePlaying } from '../../components/games/ContinuePlaying';
import { ShareResult } from '../../components/games/ShareResult';
import { PerGameRecords, RecordCard } from '../../components/games/MyRecord';
import { PlayerNameCard } from '../../components/games/PlayerName';
import { PerformanceDashboard } from '../../components/brain/performance/PerformanceDashboard';
import { RankCard } from '../../components/rankings/RankCard';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useGamesApi, useGamesHub, useGamePeople } from '../../lib/gamesHub';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

/** Featured slides fill the screen width minus the page padding. */
const heroWidth = Dimensions.get('window').width - 32;
type Tab =
  | 'play'
  | 'arena'
  | 'rooms'
  | 'missions'
  | 'teams'
  | 'tournaments'
  | 'trophies'
  | 'fame'
  | 'challenges'
  | 'guide'
  | 'board'
  | 'me';

/** Games (docs/games-hub.md): daily challenges, solo, vs computer and multiplayer, leaderboards. */
function GamesHome() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { hub, error, reload } = useGamesHub();
  const [tab, setTab] = useState<Tab>('play');
  const [refreshing, setRefreshing] = useState(false);
  const [away, setAway] = useState(false);
  const me = hub?.me;

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Games' }} />
      <ScrollView
        onScroll={(e) => setAway(e.nativeEvent.contentOffset.y > 300)}
        scrollEventThrottle={100}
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
        {tab === 'play' && hub?.settings.enabled ? (
          <>
            <FindOpponentHero section="games" />
            <OnlinePlayersCard section="games" />
            <WeeklyCups section="games" />
          </>
        ) : null}
        {hub?.settings.enabled && (tab === 'play' || tab === 'board') ? (
          <RankCard board="games" />
        ) : null}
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
              <HeroStat label="This week" value={`${me.pointsThisWeek} SC`} />
              <HeroStat label="Rank" value={me.rankThisWeek ? `#${me.rankThisWeek}` : '–'} />
              <HeroStat label="Streak" value={`🔥 ${me.streak}`} />
              <HeroStat label="Wins" value={String(me.wins)} />
            </View>
          ) : null}
          <WalletButton />
          <PointsNote onColour />
          <View style={styles.tabs}>
            {(
              [
                ['play', 'Play'],
                ['arena', 'Gaming Arena'],
                ['rooms', `My games${hub?.rooms.length ? ` (${hub.rooms.length})` : ''}`],
                ['missions', 'Missions'],
                ['teams', 'Teams'],
                ['tournaments', 'Tournaments'],
                ['trophies', 'Trophies'],
                ['fame', 'Hall of Fame'],
                ['challenges', 'Challenges'],
                ['board', 'Leaderboard'],
                ['me', 'My dashboard'],
                ['guide', 'Game guide'],
              ] as [Tab, string][]
            ).map(([id, label]) => (
              <Pressable
                key={id}
                onPress={() =>
                  id === 'arena'
                    ? router.push('/games/arena')
                    : id === 'challenges'
                      ? router.push('/games/challenges')
                      : id === 'missions'
                        ? router.push('/games/missions')
                        : id === 'teams'
                          ? router.push('/games/teams')
                          : id === 'tournaments'
                            ? router.push('/games/tournaments')
                            : id === 'trophies'
                              ? router.push('/games/trophies')
                              : id === 'fame'
                                ? router.push('/games/fame')
                                : id === 'guide'
                                  ? router.push('/games/guide')
                                  : setTab(id)
                }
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
          <>
            <RewardsPolicyCard about="games" />
            <PlayTab hubGames={hub.games} hub={hub} />
          </>
        ) : null}
        {hub && tab === 'rooms' ? <Rooms rooms={[...hub.rooms, ...hub.openRooms]} /> : null}
        {hub && tab === 'board' ? <Board /> : null}
        {hub && tab === 'me' ? (
          <>
            <PerformanceDashboard
              onGame={(id) => router.push({ pathname: '/brain/game', params: { id } } as never)}
            />
            <Me />
          </>
        ) : null}
      </ScrollView>
      <RewardsPolicyFirst about="games" />
      <FloatingFind section="games" show={tab === 'play' && away && !!hub?.settings.enabled} />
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
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 }}
      >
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

const minutesOf = (g: HubGame) => parseInt(g.minutes, 10) || 99;
const isMulti = (g: HubGame) => g.modes.some((m) => m === 'two' || m === 'group' || m === 'teams');
type Sort = 'recommended' | 'popular' | 'newest' | 'quick' | 'az';
const SORTS: [Sort, string][] = [
  ['recommended', 'Recommended'],
  ['popular', 'Most played'],
  ['newest', 'Newest'],
  ['quick', 'Quickest'],
  ['az', 'A to Z'],
];
const openGame = (g: HubGame) =>
  router.push({ pathname: '/games/game/[id]', params: { id: g.id } });

/** The Games dashboard (docs/games-hub.md → Dashboard), same rows as on the web. */
function PlayTab({
  hub,
  hubGames,
}: {
  hub: NonNullable<ReturnType<typeof useGamesHub>['hub']>;
  hubGames: HubGame[];
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useGamesApi();
  const { selfId } = useWorkspace();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<HubCategory | 'all'>('all');
  const [sort, setSort] = useState<Sort>('recommended');
  const [genre, setGenre] = useState<GameGenre | 'all'>('all');
  const [favs, setFavs] = useState<Set<string>>(() => new Set(hub.discover?.favourites ?? []));
  useEffect(() => setFavs(new Set(hub.discover?.favourites ?? [])), [hub.discover?.favourites]);
  const visible = useMemo(
    () => hubGames.filter((g) => !g.retired && !hub.settings.hiddenCategories.includes(g.category)),
    [hubGames, hub.settings.hiddenCategories],
  );
  const byId = (ids: string[]) =>
    ids.map((id) => visible.find((g) => g.id === id)).filter((g): g is HubGame => !!g);
  const d = hub.discover;
  const plays = new Map((d?.popular ?? []).map((p) => [p.game, p.plays]));
  const recent = byId(d?.recent ?? []);
  const recommended = useMemo(() => {
    const score = new Map<HubCategory, number>();
    for (const g of recent) score.set(g.category, (score.get(g.category) ?? 0) + 1);
    const seen = new Set(recent.map((g) => g.id));
    return visible
      .filter((g) => !seen.has(g.id))
      .sort(
        (a, b) =>
          (score.get(b.category) ?? 0) - (score.get(a.category) ?? 0) ||
          Number(!!b.featured) - Number(!!a.featured),
      )
      .slice(0, 12);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, d]);
  const newest = visible
    .filter((g) => g.addedAt)
    .sort((a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? ''));
  const filtering = !!q || cat !== 'all' || genre !== 'all' || sort !== 'recommended';
  const rec = new Map(recommended.map((g, i) => [g.id, i]));
  const cmp: Record<Sort, (a: HubGame, b: HubGame) => number> = {
    recommended: (a, b) => (rec.get(a.id) ?? 99) - (rec.get(b.id) ?? 99),
    popular: (a, b) => (plays.get(b.id) ?? 0) - (plays.get(a.id) ?? 0),
    newest: (a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? ''),
    quick: (a, b) => minutesOf(a) - minutesOf(b),
    az: (a, b) => a.title.localeCompare(b.title),
  };
  const list = [...filterHubGames(visible, { q, category: cat, genre })].sort(cmp[sort]);
  const invites = hub.rooms.filter(
    (r) =>
      r.status === 'lobby' && r.members.some((m) => m.userId === selfId && m.status === 'invited'),
  );
  const toggle = (g: HubGame, on: boolean) => {
    const flip = (add: boolean) =>
      setFavs((s) => {
        const n = new Set(s);
        if (add) n.add(g.id);
        else n.delete(g.id);
        return n;
      });
    flip(on);
    void api.setFavourite(g.id, on).catch(() => flip(!on));
  };
  const card = (g: HubGame, extra?: { badge?: string; sub?: string }) => (
    <GameCard
      key={g.id}
      game={g}
      onPress={() => openGame(g)}
      favourite={favs.has(g.id)}
      onFavourite={(on) => toggle(g, on)}
      badge={extra?.badge}
      sub={extra?.sub}
    />
  );
  const row = (title: string, games: HubGame[], sub?: string, render = (g: HubGame) => card(g)) =>
    games.length ? (
      <Section title={title} sub={sub}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.sm }}
        >
          {games.map(render)}
        </ScrollView>
      </Section>
    ) : null;
  const featured = newest
    .filter((g) => g.featured)
    .concat(visible.filter((g) => g.featured && !g.addedAt))
    .slice(0, 8);
  return (
    <>
      {featured.length ? (
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          style={{ borderRadius: 22 }}
          testID="games-hero"
        >
          {featured.map((g) => {
            const look = CATEGORY_LOOKS[g.category];
            return (
              <Pressable key={g.id} onPress={() => openGame(g)} style={{ width: heroWidth }}>
                <LinearGradient
                  colors={[look.from, look.to]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.feature}
                >
                  <GameArt game={g} style={StyleSheet.absoluteFill} />
                  <LinearGradient
                    colors={['rgba(0,0,0,0.65)', 'rgba(0,0,0,0.05)']}
                    start={{ x: 0, y: 1 }}
                    end={{ x: 0, y: 0 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <View style={{ padding: 14, gap: 2 }}>
                    <Text variant="meta" style={{ color: look.accent, fontWeight: '800' }}>
                      {g.addedAt ? 'NEW · FEATURED' : 'FEATURED'}
                    </Text>
                    <Text variant="title" style={{ color: '#fff' }}>
                      {g.emoji} {g.title}
                    </Text>
                    <Text variant="meta" style={{ color: '#fff', opacity: 0.9 }} numberOfLines={1}>
                      {g.blurb}
                    </Text>
                  </View>
                </LinearGradient>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      <ContinuePlaying />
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
            {hub.daily.games.map((x) => {
              const g = HUB_GAME_BY_ID[x.game];
              if (!g) return null;
              return (
                <Pressable
                  key={x.game}
                  disabled={x.done}
                  onPress={() =>
                    router.push({
                      pathname: '/games/play',
                      params: { game: g.id, mode: 'solo', daily: '1' },
                    })
                  }
                  testID={`daily-${x.game}`}
                  style={styles.daily}
                >
                  <GameArt game={g} style={StyleSheet.absoluteFill} />
                  <LinearGradient
                    colors={['rgba(0,0,0,0.7)', 'rgba(0,0,0,0)']}
                    start={{ x: 0, y: 1 }}
                    end={{ x: 0, y: 0.2 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <Text variant="bodyStrong" style={{ color: '#fff' }}>
                    {g.title}
                  </Text>
                  <Text variant="meta" style={{ color: '#fff', opacity: 0.9 }}>
                    {x.done
                      ? `✓ ${x.score}${x.rank ? ` · #${x.rank}` : ''}`
                      : `${x.players} played · Play`}
                  </Text>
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
          placeholder={`Search ${visible.length} games`}
          placeholderTextColor={c.textSubtle}
          style={{ flex: 1, color: c.text, paddingVertical: 10 }}
          testID="games-search"
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {[
          { id: 'all' as const, title: 'All', emoji: '✨' },
          ...HUB_CATEGORIES.filter((x) => !hub.settings.hiddenCategories.includes(x.id)),
        ].map((x) => {
          const on = cat === x.id;
          const look = x.id === 'all' ? null : CATEGORY_LOOKS[x.id];
          return (
            <Pressable key={x.id} onPress={() => setCat(on && x.id !== 'all' ? 'all' : x.id)}>
              <LinearGradient
                colors={
                  on
                    ? look
                      ? [look.from, look.to]
                      : [c.accent, c.accent]
                    : [c.surfaceRaised, c.surfaceRaised]
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.chip, { borderColor: c.border }]}
              >
                <Text variant="label" style={{ color: on ? '#fff' : c.text }}>
                  {x.emoji} {x.title}
                </Text>
              </LinearGradient>
            </Pressable>
          );
        })}
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6, alignItems: 'center' }}
        accessibilityLabel="Kind of game"
      >
        <Text variant="meta" tone="muted">
          Kind
        </Text>
        {genresIn(visible).map((k) => {
          const on = genre === k.id;
          return (
            <Pressable
              key={k.id}
              testID={`kind-${k.id}`}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => setGenre(on ? 'all' : k.id)}
              style={[
                styles.chip,
                {
                  paddingVertical: 4,
                  backgroundColor: on ? c.accent : 'transparent',
                  borderColor: on ? c.accent : c.border,
                },
              ]}
            >
              <Text variant="meta" style={{ color: on ? c.onAccent : c.text }}>
                {k.emoji} {k.title}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {SORTS.map(([id, label]) => (
          <Pressable
            key={id}
            onPress={() => setSort(id)}
            style={[
              styles.chip,
              {
                paddingVertical: 4,
                backgroundColor: sort === id ? alpha(c.accent, 0.18) : 'transparent',
                borderColor: sort === id ? c.accent : c.border,
              },
            ]}
          >
            <Text variant="meta" style={{ color: sort === id ? c.accent : c.textMuted }}>
              {label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      {filtering ? (
        <Section
          title={`${list.length} game${list.length === 1 ? '' : 's'}`}
          sub={cat !== 'all' ? CATEGORY_LOOKS[cat].tagline : undefined}
        >
          <View style={styles.grid}>
            {list.map((g) => (
              <GameCard
                key={g.id}
                game={g}
                width="48%"
                onPress={() => openGame(g)}
                favourite={favs.has(g.id)}
                onFavourite={(on) => toggle(g, on)}
              />
            ))}
          </View>
          {!list.length ? <Text tone="muted">No games match. Try another word.</Text> : null}
        </Section>
      ) : (
        <>
          {row('⭐ Your favourites', byId([...favs]))}
          {row('🕘 Recently played', recent)}
          {row('✨ Recommended for you', recommended)}
          {row(
            '📈 Trending this week',
            byId((d?.trending ?? []).map((t) => t.game)),
            undefined,
            (g) => card(g, { badge: 'Trending' }),
          )}
          {row('🔥 Most played', byId((d?.popular ?? []).map((p) => p.game)), 'Last 30 days', (g) =>
            card(g, { sub: `${plays.get(g.id) ?? 0} plays` }),
          )}
          {row('🆕 Recently added', newest, undefined, (g) => card(g, { badge: 'New' }))}
          {row(
            '🧊 3D worlds',
            mixGames(
              visible.filter((g) => WORLDS_3D.includes(g.id)),
              '3d',
            ),
            'Every game plays in 3D or 2D',
          )}
          {row('👥 Play with others', mixGames(visible.filter(isMulti), 'others'))}
          {row(
            '⚡ Quick games',
            mixGames(
              visible.filter((g) => minutesOf(g) <= 3),
              'quick',
            ),
            '3 min or less',
          )}
          {row(
            '🧩 Puzzles and brain training',
            visible.filter((g) => g.category === 'brain' || g.category === 'jigsaw'),
          )}
          <Section title="Browse by category">
            <View style={styles.grid}>
              {HUB_CATEGORIES.filter((x) => !hub.settings.hiddenCategories.includes(x.id)).map(
                (x) => {
                  const look = CATEGORY_LOOKS[x.id];
                  return (
                    <Pressable key={x.id} onPress={() => setCat(x.id)} style={{ width: '48%' }}>
                      <LinearGradient
                        colors={[look.from, look.to]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={styles.catCard}
                      >
                        <Text style={{ fontSize: 26 }}>{x.emoji}</Text>
                        <Text variant="bodyStrong" style={{ color: look.ink }}>
                          {x.title}
                        </Text>
                        <Text
                          variant="meta"
                          style={{ color: look.ink, opacity: 0.9 }}
                          numberOfLines={1}
                        >
                          {look.tagline}
                        </Text>
                      </LinearGradient>
                    </Pressable>
                  );
                },
              )}
            </View>
          </Section>
        </>
      )}
    </>
  );
}

function Rooms({ rooms }: { rooms: RoomView[] }) {
  const { theme } = useTheme();
  const { selfId } = useWorkspace();
  const nameOf = useGamePeople();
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
  return <CompanyBoard />;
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
      <PlayerNameCard />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {[
          ['SampCoins', s.points, '#6366F1'],
          ['Wins', s.wins, '#16A34A'],
          ['Played', s.played, '#0EA5E9'],
          ['Best daily streak', s.bestStreak, '#F59E0B'],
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
      <Section title="My record">
        <RecordCard stats={s} />
        <Text variant="label">Share outside SampConnect</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <ShareResult kind="record" label="My record" disabled={!s.record.completed} />
          <ShareResult
            kind="streak"
            label="My streak"
            disabled={s.streak < 2 && s.record.winStreak < 2}
          />
          <ShareResult kind="rank" label="My place this week" disabled={!s.rankThisWeek} />
        </View>
      </Section>
      {s.perGame.length ? (
        <Section title="By game">
          <PerGameRecords stats={s} />
        </Section>
      ) : null}
      <ContinuePlaying />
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
              {a.earnedAt ? <ShareResult kind="achievement" refId={a.id} what={a.title} /> : null}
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
            <Text style={{ fontSize: 20 }}>{anyGameById(h.game)?.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{hubGameTitle(h.game)}</Text>
              <Text variant="meta" tone="muted" numberOfLines={1}>
                {h.summary}
              </Text>
            </View>
            <Text variant="label" tone={h.won ? 'accent' : 'muted'}>
              {OUTCOME_LABELS[h.outcome]} · +{h.points}
            </Text>
            {h.outcome === 'left' ? null : (
              <ShareResult kind="result" refId={h.id} what={hubGameTitle(h.game)} />
            )}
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
        {(
          [
            ['pointAlerts', 'Tell me what each game earned'],
            ['rankAlerts', 'Tell me about top 10, #1 and being overtaken'],
            ['competitionAlerts', 'Tell me about tournaments, team invites and battles'],
            ['cheerAlerts', 'Tell me when someone cheers for me'],
          ] as const
        ).map(([k, label]) => (
          <Pressable
            key={k}
            onPress={() =>
              void api
                .setPrefs({ ...me.prefs, [k]: !me.prefs[k] })
                .then((prefs) => setMe({ ...me, prefs }))
            }
          >
            <Text>
              {me.prefs[k] ? '☑' : '☐'} {label}
            </Text>
          </Pressable>
        ))}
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
  feature: { height: 170, justifyContent: 'flex-end', borderRadius: 22, overflow: 'hidden' },
  catCard: { borderRadius: radius.lg, padding: 12, gap: 2, minHeight: 96 },
  daily: {
    width: 160,
    overflow: 'hidden',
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
