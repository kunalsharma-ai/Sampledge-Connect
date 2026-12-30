import { Ionicons } from '@expo/vector-icons';
import { CardButton } from '../../components/games/PlayerCard';
import { WalletButton } from '../../components/coin/Wallet';
import { PointsNote, RewardsPolicyCard, RewardsPolicyFirst } from '../../components/rewards/Policy';
import { OnlinePlayersCard } from '../../components/games/match/Online';
import { WeeklyCups } from '../../components/games/WeeklyCups';
import { FindOpponentHero, FloatingFind } from '../../components/games/match/Hero';
import {
  BRAIN_CATEGORIES,
  BRAIN_CATEGORY_BY_ID,
  BRAIN_GAME_BY_ID,
  arenaHiddenGames,
  brainGamesIn,
  tenantCan,
  type BrainCategoryId,
  type BrainGame,
  type BrainOverview,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Block } from '../../components/games/Prize';
import { ARENA_EXTRA_TILES } from '../../components/brain/arenaTiles';
import { PlayerRankCard } from '../../components/ranks/PlayerRankCard';
import { RankCard } from '../../components/rankings/RankCard';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { BattleList, DailyCard } from '../../components/brain/Stages';
import { useBrainOverview } from '../../lib/brain';
import { useTenantRole } from '../../state/hooks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

/**
 * Rule-based suggestions (labelled as such, not AI): one game from each area you haven't tried,
 * then your most played games. Same rules as the web.
 */
function recommendations(data: BrainOverview): BrainGame[] {
  const out: BrainGame[] = [];
  const seen = new Set<string>();
  for (const c of BRAIN_CATEGORIES) {
    if (data.categories[c.id]) continue;
    const g = brainGamesIn(c.id).find((x) => x.arena === c.id && !seen.has(x.id));
    if (g && !arenaHiddenGames(data).has(g.id)) {
      out.push(g);
      seen.add(g.id);
    }
  }
  for (const p of Object.values(data.games).sort((a, b) => b.played - a.played)) {
    const g = BRAIN_GAME_BY_ID[p.game];
    if (g && !seen.has(g.id)) {
      out.push(g);
      seen.add(g.id);
    }
  }
  return out.slice(0, 8);
}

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
  const [away, setAway] = useState(false);
  const { theme } = useTheme();
  const c = theme.colors;

  return (
    <Screen edges={[]}>
      <Stack.Screen
        options={{ title: cat ? BRAIN_CATEGORY_BY_ID[cat].short : 'Brain & Skills Arena' }}
      />
      <ScrollView
        onScroll={(e) => setAway(e.nativeEvent.contentOffset.y > 300)}
        scrollEventThrottle={100}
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
            <FindOpponentHero section="brain" />
            <OnlinePlayersCard section="brain" />
            <WeeklyCups section="brain" />
            <PlayerRankCard system="brain" />
            <RankCard board="brain" />
            <Landing data={data} />
            <RewardsPolicyFirst about="games" />
          </>
        )}
      </ScrollView>
      <FloatingFind section="brain" show={!cat && away} />
    </Screen>
  );
}
export default withSection('games', BrainArena);

function Landing({ data }: { data: BrainOverview | null }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const recs = data ? recommendations(data) : [];
  const owner = tenantCan(useTenantRole(), 'tenant.manage');
  return (
    <>
      <LinearGradient
        colors={['#4C1D95', '#BE185D', '#F59E0B']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <Text style={{ fontSize: 34 }}>🧠</Text>
        <Text variant="title" style={{ color: '#fff' }}>
          Brain & Skills Arena
        </Text>
        <Text style={{ color: 'rgba(255,255,255,0.9)' }}>
          Practice that makes you sharper: typing, maths, memory, logic and more. Every score is
          checked by the server.
        </Text>
        <View style={styles.heroStats}>
          <HeroStat label="Played" value={data?.totals.played ?? '–'} />
          <HeroStat label="SampCoins" value={data?.totals.points ?? '–'} />
          <HeroStat label="Days" value={data?.totals.days ?? '–'} />
          <HeroStat label="Streak" value={data ? `${data.totals.streak}🔥` : '–'} />
        </View>
        <View style={{ flexDirection: 'row', marginTop: space.sm }}>
          <CardButton
            title="My Gaming Profile"
            icon="game-controller"
            testID="open-gaming-profile"
            onPress={() => router.push('/games/profile')}
          />
        </View>
        <WalletButton style={{ marginTop: space.sm }} />
        <PointsNote onColour style={{ marginTop: space.sm }} />
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
          <Pressable
            onPress={() => router.push({ pathname: '/brain', params: { category: 'battles' } })}
            style={styles.heroBtn}
            testID="brain-open-battles"
          >
            <Ionicons name="flash" size={16} color="#BE185D" />
            <Text variant="label" style={{ color: '#BE185D' }}>
              Brain battles
            </Text>
          </Pressable>
          {owner ? (
            <Pressable
              onPress={() => router.push('/brain/content')}
              style={[styles.heroBtn, { backgroundColor: 'rgba(255,255,255,0.18)' }]}
              testID="brain-open-content"
            >
              <Ionicons name="create-outline" size={16} color="#fff" />
              <Text variant="label" style={{ color: '#fff' }}>
                Arena content
              </Text>
            </Pressable>
          ) : null}
        </View>
      </LinearGradient>
      <RewardsPolicyCard about="games" />

      <DailyCard />

      {ARENA_EXTRA_TILES.map((t) => (
        <Pressable key={t.id} onPress={() => router.push(t.href)}>
          <LinearGradient
            colors={t.colors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.extra}
          >
            <Text style={{ fontSize: 28 }}>{t.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong" style={{ color: '#fff' }}>
                {t.title}
              </Text>
              <Text variant="meta" style={{ color: 'rgba(255,255,255,0.9)' }}>
                {t.blurb}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#fff" />
          </LinearGradient>
        </Pressable>
      ))}

      {recs.length ? (
        <View style={{ gap: space.sm }}>
          <Text variant="heading">Suggested for you</Text>
          <Text variant="meta" tone="muted">
            Picked by simple rules from your practice (not AI): areas you haven’t tried, then the
            games you play most.
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: space.sm }}
          >
            {recs.map((g) => (
              <Pressable
                key={g.id}
                onPress={() => openBrainGame(g.id)}
                testID={`brain-rec-${g.id}`}
              >
                <LinearGradient
                  colors={g.colors}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.rec}
                >
                  <Block emoji={g.emoji} colors={g.colors} size={42} />
                  <Text variant="bodyStrong" style={{ color: '#fff' }} numberOfLines={2}>
                    {g.title}
                  </Text>
                  <Text variant="meta" style={{ color: 'rgba(255,255,255,0.85)' }}>
                    {BRAIN_CATEGORY_BY_ID[g.arena].short}
                  </Text>
                </LinearGradient>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        <Text variant="heading">Arenas</Text>
        <View style={styles.grid}>
          {BRAIN_CATEGORIES.map((cat) => {
            const n = brainGamesIn(cat.id).filter(
              (g) => !data || !arenaHiddenGames(data).has(g.id),
            ).length;
            const played = data?.categories[cat.id]?.played ?? 0;
            return (
              <Pressable
                key={cat.id}
                style={styles.cell}
                onPress={() => router.push({ pathname: '/brain', params: { category: cat.id } })}
                testID={`brain-cat-${cat.id}`}
              >
                <LinearGradient
                  colors={cat.colors as [string, string]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.catTile}
                >
                  <Text style={{ fontSize: 30 }}>{cat.emoji}</Text>
                  <Text variant="bodyStrong" style={{ color: '#fff' }} numberOfLines={2}>
                    {cat.short}
                  </Text>
                  <Text
                    variant="meta"
                    style={{ color: 'rgba(255,255,255,0.85)' }}
                    numberOfLines={1}
                  >
                    {cat.id === 'daily'
                      ? 'Today’s set'
                      : cat.id === 'battles'
                        ? 'Challenge people'
                        : n
                          ? `${n} game${n === 1 ? '' : 's'}${played ? ` · ${played} played` : ''}`
                          : 'Coming soon'}
                  </Text>
                </LinearGradient>
              </Pressable>
            );
          })}
        </View>
      </View>
      {!data ? null : data.recent.length ? (
        <View style={[styles.panel, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text variant="heading">Recent rounds</Text>
          {data.recent.slice(0, 6).map((r) => (
            <Pressable
              key={r.sessionId}
              onPress={() => openBrainGame(r.game)}
              style={styles.recent}
            >
              <Text style={{ fontSize: 20 }}>{BRAIN_GAME_BY_ID[r.game]?.emoji ?? '🧠'}</Text>
              <View style={{ flex: 1 }}>
                <Text variant="label" numberOfLines={1}>
                  {BRAIN_GAME_BY_ID[r.game]?.title ?? r.game}
                </Text>
                <Text variant="meta" tone="muted" numberOfLines={1}>
                  {r.summary}
                </Text>
              </View>
              {r.points ? (
                <Text variant="label" tone="accent">
                  +{r.points}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </>
  );
}

function HeroStat({ label, value }: { label: string; value: string | number }) {
  return (
    <View style={styles.heroStat}>
      <Text variant="heading" style={{ color: '#fff' }}>
        {value}
      </Text>
      <Text variant="meta" style={{ color: 'rgba(255,255,255,0.8)' }}>
        {label}
      </Text>
    </View>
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
  heroStats: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  heroStat: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.2)',
    borderRadius: radius.md,
    paddingVertical: space.sm,
  },
  extra: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderRadius: radius.lg,
    padding: space.lg,
  },
  heroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 8,
  },
  rec: { width: 150, height: 148, borderRadius: radius.lg, padding: space.md, gap: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  cell: { width: '48.5%' },
  catTile: { borderRadius: radius.lg, padding: space.md, height: 128, gap: 4 },
  panel: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    gap: space.sm,
  },
  recent: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 6 },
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
