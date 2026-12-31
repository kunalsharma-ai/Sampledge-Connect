import { Ionicons } from '@expo/vector-icons';
import { Browse } from '../../components/games/center/Browse';
import { CenterHead, CenterLinks, useCenterTab } from '../../components/games/center/Head';
import { RewardsPolicyCard, RewardsPolicyFirst } from '../../components/rewards/Policy';
import { OnlinePlayersCard } from '../../components/games/match/Online';
import { WeeklyCups } from '../../components/games/WeeklyCups';
import { FindOpponentHero } from '../../components/games/match/Hero';
import {
  BRAIN_CATEGORY_BY_ID,
  arenaHiddenGames,
  brainGamesIn,
  gamesOfDivision,
  tenantCan,
  type BrainCategoryId,
  type BrainOverview,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Block } from '../../components/games/Prize';
import { PlayerRankCard } from '../../components/ranks/PlayerRankCard';
import { RankCard } from '../../components/rankings/RankCard';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { BattleList, DailyCard } from '../../components/brain/Stages';
import { useBrainOverview } from '../../lib/brain';
import { useGamesHub } from '../../lib/gamesHub';
import { useTenantRole } from '../../state/hooks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

export const openBrainGame = (id: string) =>
  router.push({ pathname: '/brain/game', params: { id } });

/**
 * Brain & Skills Arena on the phone (docs/brain-arena.md), on the Connect side next to Games.
 * `/brain` is the landing; `/brain?category=<id>` opens one arena.
 */
function BrainArena() {
  const { category } = useLocalSearchParams<{ category?: string }>();
  const cat = category && category in BRAIN_CATEGORY_BY_ID ? (category as BrainCategoryId) : null;
  const { data, error, reload } = useBrainOverview();
  const [refreshing, setRefreshing] = useState(false);
  const { theme } = useTheme();
  const c = theme.colors;

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: cat ? BRAIN_CATEGORY_BY_ID[cat].short : 'Brain Arena' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await reload();
              setRefreshing(false);
            }}
          />
        }
      >
        {error && !data ? (
          <View style={[styles.panel, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text variant="bodyStrong">Couldn’t load the arena</Text>
            <Text tone="muted">{error}</Text>
            <Pressable onPress={() => void reload()}>
              <Text tone="accent" variant="bodyStrong">
                Try again
              </Text>
            </Pressable>
          </View>
        ) : null}
        {cat ? (
          <CategoryPage id={cat} data={data} />
        ) : (
          <>
            <CenterHead division="brain" />
            <Landing data={data} />
            <RewardsPolicyFirst about="games" />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
export default withSection('games', BrainArena);

const category = (id: string) =>
  router.push({ pathname: '/brain', params: { category: id } } as never);
const profileAt = (tab: string) => router.push({ pathname: '/games/profile', params: { tab } });

/** Brain Arena, the second half of the Gaming Center; five pages as on the web. */
function Landing({ data }: { data: BrainOverview | null }) {
  const tab = useCenterTab();
  const { hub } = useGamesHub();
  const owner = tenantCan(useTenantRole(), 'tenant.manage');
  const games = useMemo(
    () =>
      gamesOfDivision('brain', hub?.games ?? [], {
        brain: true,
        brainOff: data ? arenaHiddenGames(data) : undefined,
      }),
    [hub?.games, data],
  );
  if (tab === 'multiplayer')
    return (
      <>
        <FindOpponentHero section="brain" />
        <OnlinePlayersCard section="brain" />
        <CenterLinks
          links={[
            {
              id: 'arena',
              icon: 'enter',
              title: 'Players and rooms',
              sub: 'Open rooms, a room by code, your connections and matches to watch',
              onPress: () =>
                router.push({ pathname: '/games/arena', params: { section: 'brain' } }),
            },
            {
              id: 'battles',
              icon: 'flash',
              title: 'Brain battles',
              sub: 'The same round for everyone, best checked score wins',
              onPress: () => category('battles'),
            },
          ]}
        />
      </>
    );
  if (tab === 'tournaments')
    return (
      <>
        <WeeklyCups section="brain" />
        <CenterLinks
          links={[
            {
              id: 'tournaments',
              icon: 'trophy',
              title: 'All tournaments and the season',
              sub: 'Join, see the draw and the places',
              onPress: () =>
                router.push({ pathname: '/games/tournaments', params: { section: 'brain' } }),
            },
          ]}
        />
      </>
    );
  if (tab === 'achievements')
    return (
      <>
        <PlayerRankCard system="brain" />
        <CenterLinks
          links={[
            {
              id: 'badges',
              icon: 'ribbon',
              title: 'Achievements',
              sub: 'Earned and still to earn',
              onPress: () => profileAt('achievements'),
            },
            {
              id: 'performance',
              icon: 'pulse',
              title: 'Performance centre',
              sub: 'Your score and each skill, private until you share it',
              onPress: () => router.push('/brain/performance'),
            },
            {
              id: 'progress',
              icon: 'stats-chart',
              title: 'Results, game by game',
              sub: 'Everything you played in Brain Arena',
              onPress: () => profileAt('brain'),
            },
          ]}
        />
      </>
    );
  if (tab === 'leaderboard')
    return (
      <>
        <RankCard board="brain" />
        <CenterLinks
          links={[
            {
              id: 'boards',
              icon: 'podium',
              title: 'Players by rank, week, month and all time',
              sub: 'Every board, and each skill’s own',
              onPress: () => profileAt('boards'),
            },
          ]}
        />
      </>
    );
  return (
    <>
      <FindOpponentHero section="brain" slim />
      <Browse
        division="brain"
        games={games}
        discover={hub?.discover}
        best={(id) => data?.games[id]?.bestSummary ?? undefined}
      >
        <DailyCard />
      </Browse>
      <CenterLinks
        links={[
          {
            id: 'guide',
            icon: 'book',
            title: 'Game guide',
            sub: 'Rules, controls and tips of every game',
            onPress: () => router.push('/games/guide?scope=brain' as Href),
          },
          ...(owner
            ? [
                {
                  id: 'content',
                  icon: 'create' as const,
                  title: 'Arena content',
                  sub: 'Your workspace’s own questions and texts',
                  onPress: () => router.push('/brain/content'),
                },
              ]
            : []),
        ]}
      />
      <RewardsPolicyCard about="games" />
    </>
  );
}

function CategoryPage({ id, data }: { id: BrainCategoryId; data: BrainOverview | null }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const cat = BRAIN_CATEGORY_BY_ID[id];
  const hidden = data ? arenaHiddenGames(data) : new Set<string>();
  const games = id === 'battles' ? [] : brainGamesIn(id).filter((g) => !hidden.has(g.id));
  return (
    <>
      <LinearGradient
        colors={cat.colors as [string, string]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <Text style={{ fontSize: 34 }}>{cat.emoji}</Text>
        <Text variant="title" style={{ color: '#fff' }}>
          {cat.title}
        </Text>
        <Text style={{ color: 'rgba(255,255,255,0.9)' }}>{cat.tagline}</Text>
      </LinearGradient>
      {id === 'battles' ? null : <RankCard board="brain" skill={id} />}
      {id === 'daily' ? <DailyCard full /> : null}
      {id === 'battles' ? (
        <>
          <Pressable
            onPress={() => router.push('/brain/battle')}
            style={[styles.gameRow, { backgroundColor: c.surface, borderColor: c.border }]}
            testID="brain-battle-new"
          >
            <LinearGradient colors={['#E11D48', '#F97316']} style={styles.gameIcon}>
              <Ionicons name="flash" size={26} color="#fff" />
            </LinearGradient>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">Start a battle</Text>
              <Text variant="meta" tone="muted">
                Same round for everyone, one go each, best checked score wins.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.textSubtle} />
          </Pressable>
          <Text variant="heading">Your battles</Text>
          <BattleList />
        </>
      ) : null}
      {id === 'battles' ? null : games.length ? (
        games.map((g) => {
          const st = data?.games[g.id];
          return (
            <Pressable
              key={g.id}
              onPress={() => openBrainGame(g.id)}
              style={[styles.gameRow, { backgroundColor: c.surface, borderColor: c.border }]}
              testID={`brain-game-${g.id}`}
            >
              <Block emoji={g.emoji} colors={g.colors} size={50} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">{g.title}</Text>
                <Text variant="meta" tone="muted" numberOfLines={2}>
                  {g.blurb}
                </Text>
                {st ? (
                  <Text variant="meta" tone="accent" numberOfLines={1}>
                    Best: {st.bestSummary ?? st.best} · {st.played} played
                  </Text>
                ) : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textSubtle} />
            </Pressable>
          );
        })
      ) : (
        <View
          style={[
            styles.panel,
            { backgroundColor: alpha(cat.colors[0], 0.08), borderColor: c.border },
          ]}
        >
          <Text variant="bodyStrong">Games for this arena are being added</Text>
          <Text tone="muted">
            Meanwhile, try Typing Master or the maths games: they count towards your streak.
          </Text>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: space.xl, gap: space.sm },
  panel: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    gap: space.sm,
  },
  gameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
  },
  gameIcon: {
    width: 54,
    height: 54,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
